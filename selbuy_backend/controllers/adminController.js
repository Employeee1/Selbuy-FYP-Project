const supabase = require("../config/supabase");

const PRODUCT_SEARCH_COLUMNS = ["title", "category", "status"];
const ORDER_SEARCH_COLUMNS = ["status", "customer_name", "customer_email"];
const BID_SEARCH_COLUMNS = ["product_name", "bidder_name", "bidder_email", "status"];
const PAYMENT_SEARCH_COLUMNS = ["payment_method", "status", "reference"];

function escapeSearch(value) {
  return String(value || "").trim().slice(0, 100).replace(/[%_,()]/g, "");
}

async function listRows(table, select, query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 50));
  const start = (page - 1) * pageSize;
  let request = supabase.from(table).select(select, { count: "exact" }).order("created_at", { ascending: false }).range(start, start + pageSize - 1);
  if (query.status) {
    request = ["orders", "payment_records"].includes(table)
      ? request.ilike("status", query.status)
      : request.eq("status", query.status);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(query.dateFrom || ""))) {
    request = request.gte("created_at", `${query.dateFrom}T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(query.dateTo || ""))) {
    const endExclusive = new Date(`${query.dateTo}T00:00:00.000Z`);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    request = request.lt("created_at", endExclusive.toISOString());
  }
  const search = escapeSearch(query.search);
  const columns = table === "products"
    ? PRODUCT_SEARCH_COLUMNS
    : table === "orders"
      ? ORDER_SEARCH_COLUMNS
      : table === "bids"
        ? BID_SEARCH_COLUMNS
        : table === "payment_records"
          ? PAYMENT_SEARCH_COLUMNS
        : [];
  if (search && columns.length) {
    request = request.or(columns.map((column) => `${column}.ilike.%${search}%`).join(","));
  }
  const { data, error, count } = await request;
  if (error) throw error;
  return {
    data: data || [],
    pagination: { page, pageSize, total: count || 0 },
  };
}

async function collectRows(table, columns) {
  const batchSize = 1000;
  const rows = [];
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order("created_at", { ascending: true })
      .range(offset, offset + batchSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < batchSize) return rows;
  }
}

async function collectOptionalRows(table, columns) {
  try {
    return { rows: await collectRows(table, columns), available: true };
  } catch (error) {
    if (!["PGRST205", "42P01"].includes(error?.code)) throw error;
    console.warn(`[Admin] ${table} table is unavailable; apply migration 004.`);
    return { rows: [], available: false };
  }
}

function countBy(rows, key) {
  return rows.reduce((counts, row) => {
    const value = String(row[key] || "").trim();
    if (value) counts[value] = (counts[value] || 0) + 1;
    return counts;
  }, {});
}

function getMonthlyTrends({ users, products, orders }) {
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setHours(0, 0, 0, 0);
    date.setMonth(date.getMonth() - (5 - index));
    return {
      month: date.toISOString().slice(0, 7),
      users: 0,
      products: 0,
      orders: 0,
    };
  });
  const byMonth = new Map(months.map((entry) => [entry.month, entry]));
  for (const [key, rows] of Object.entries({ users, products, orders })) {
    for (const row of rows) {
      const month = byMonth.get(String(row.created_at || "").slice(0, 7));
      if (month) month[key] += 1;
    }
  }
  return months;
}

async function getMarketplaceAnalytics() {
  const [users, products, orders, bidResult] = await Promise.all([
    collectRows("users", "role, status, created_at"),
    collectRows("products", "status, created_at"),
    collectRows("orders", "status, total_amount, created_at"),
    collectOptionalRows("bids", "status, created_at"),
  ]);
  const bids = bidResult.rows;
  const userRoles = countBy(users, "role");
  const userStatuses = countBy(users, "status");
  const productStatuses = countBy(products, "status");
  const orderStatuses = countBy(
    orders.map((order) => ({ ...order, status: String(order.status || "").toLowerCase() })),
    "status"
  );
  const bidStatuses = countBy(bids, "status");
  const revenueStatuses = new Set(["confirmed", "processing", "shipped", "delivered"]);
  const grossRevenue = orders.reduce(
    (sum, order) => sum + (revenueStatuses.has(String(order.status || "").toLowerCase()) ? Number(order.total_amount || 0) : 0),
    0
  );

  return {
    users: users.length,
    buyers: userRoles.buyer || 0,
    sellers: userRoles.seller || 0,
    administrators: userRoles.admin || 0,
    userRoles,
    userStatuses,
    products: products.length,
    pendingProducts: productStatuses.pending || 0,
    productStatuses,
    orders: orders.length,
    pendingOrders: orderStatuses.pending || 0,
    orderStatuses,
    bids: bids.length,
    biddingAvailable: bidResult.available,
    bidStatuses,
    grossRevenue,
    monthlyTrends: getMonthlyTrends({ users, products, orders }),
  };
}

exports.dashboard = async (_req, res) => {
  try {
    return res.json({ success: true, data: await getMarketplaceAnalytics() });
  } catch (error) {
    console.error("Admin dashboard query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load dashboard data" });
  }
};

exports.products = async (req, res) => {
  try {
    const result = await listRows("products", "*", req.query);
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error("Admin products query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load listings" });
  }
};

exports.updateProductStatus = async (req, res) => {
  const allowed = ["pending", "active", "rejected", "removed", "inactive"];
  const status = req.body?.status;
  if (!allowed.includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid listing status" });
  }
  // FR-5: a rejection must carry a reason, which is stored and sent to the seller
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().replace(/\s+/g, " ") : "";
  if (status === "rejected" && (reason.length < 3 || reason.length > 1000)) {
    return res.status(400).json({ success: false, message: "Enter a rejection reason (3-1000 characters)" });
  }
  try {
    const { data, error } = await supabase
      .from("products")
      .update({
        status,
        rejection_reason: status === "rejected" ? reason : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", req.params.id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Listing not found" });

    // Tell the seller what happened to the listing (best effort: never blocks the admin action)
    const sellerMessages = {
      rejected: ["Listing rejected", `Your listing "${data.title}" was rejected. Reason: ${reason}`],
      active: ["Listing approved", `Your listing "${data.title}" is now live on Selbuy.`],
      removed: ["Listing removed", `Your listing "${data.title}" was removed by an administrator.`],
    };
    if (data.seller_id && sellerMessages[status]) {
      const [title, message] = sellerMessages[status];
      const { error: notifyError } = await supabase.from("notifications").insert({
        user_id: data.seller_id,
        title,
        message: message.slice(0, 2000),
        notification_type: `listing_${status}`,
      });
      if (notifyError) console.warn("Listing status notification failed:", notifyError.message);
    }
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Admin listing update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update listing" });
  }
};

exports.updateProduct = async (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : undefined;
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : undefined;
  const category = typeof req.body?.category === "string" ? req.body.category.trim() : undefined;
  const price = req.body?.price === undefined ? undefined : Number(req.body.price);
  const updates = {};

  if (title !== undefined) {
    if (!title || title.length > 200) {
      return res.status(400).json({ success: false, message: "Title must be between 1 and 200 characters" });
    }
    updates.title = title;
  }
  if (description !== undefined) {
    if (description.length > 10000) {
      return res.status(400).json({ success: false, message: "Description is too long" });
    }
    updates.description = description;
  }
  if (category !== undefined) {
    if (!category || category.length > 100) {
      return res.status(400).json({ success: false, message: "Category must be between 1 and 100 characters" });
    }
    updates.category = category;
  }
  if (price !== undefined) {
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ success: false, message: "Price must be a positive number" });
    }
    updates.price = price;
  }
  if (!Object.keys(updates).length) {
    return res.status(400).json({ success: false, message: "Provide at least one listing field to update" });
  }
  updates.updated_at = new Date().toISOString();

  try {
    const { data, error } = await supabase
      .from("products")
      .update(updates)
      .eq("id", req.params.id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Listing not found" });
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Admin listing edit failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update listing" });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("products")
      .update({ status: "removed", updated_at: new Date().toISOString() })
      .eq("id", req.params.id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Listing not found" });
    return res.json({ success: true });
  } catch (error) {
    console.error("Admin listing removal failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to remove listing" });
  }
};

exports.categories = async (req, res) => {
  try {
    const counts = new Map();
    const batchSize = 1000;
    for (let offset = 0; ; offset += batchSize) {
      const { data, error } = await supabase
        .from("products")
        .select("category")
        .range(offset, offset + batchSize - 1);
      if (error) throw error;
      for (const row of data || []) {
        const name = String(row.category || "Other").trim() || "Other";
        counts.set(name, (counts.get(name) || 0) + 1);
      }
      if (!data || data.length < batchSize) break;
    }
    let categories = [...counts].map(([name, productCount]) => ({ name, productCount })).sort((a, b) => a.name.localeCompare(b.name));
    if (req.query.search) {
      const search = String(req.query.search).trim().toLowerCase();
      categories = categories.filter((category) => category.name.toLowerCase().includes(search));
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const start = (page - 1) * pageSize;
    const total = categories.length;
    return res.json({
      success: true,
      data: categories.slice(start, start + pageSize),
      pagination: { page, pageSize, total },
    });
  } catch (error) {
    console.error("Admin categories query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load categories" });
  }
};

exports.orders = async (req, res) => {
  try {
    const result = await listRows("orders", "*, items:order_items(*)", req.query);
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error("Admin orders query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load orders" });
  }
};

exports.updateOrderStatus = async (req, res) => {
  const allowed = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"];
  const transitions = {
    pending: ["confirmed", "cancelled"],
    confirmed: ["processing", "cancelled"],
    processing: ["shipped", "cancelled"],
    shipped: ["delivered", "returned"],
    delivered: ["returned"],
    cancelled: [],
    returned: [],
  };
  const status = req.body?.status;
  if (!allowed.includes(status)) {
    return res.status(400).json({ success: false, message: "Invalid order status" });
  }
  const statusLabels = {
    pending: "Pending",
    confirmed: "Confirmed",
    processing: "Processing",
    shipped: "Shipped",
    delivered: "Delivered",
    cancelled: "Cancelled",
    returned: "Returned",
  };
  try {
    const { data: current, error: currentError } = await supabase
      .from("orders")
      .select("id, status")
      .eq("id", req.params.id)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!current) return res.status(404).json({ success: false, message: "Order not found" });
    const currentStatus = String(current.status || "").toLowerCase();
    if (!transitions[currentStatus]?.includes(status)) {
      return res.status(409).json({ success: false, message: `Order cannot move from ${current.status} to ${status}` });
    }

    if (status === "cancelled") {
      const { error: cancelError } = await supabase.rpc("cancel_marketplace_order", {
        p_order_id: current.id,
        p_actor_id: req.user.id,
      });
      if (cancelError && !["PGRST202", "42883"].includes(cancelError.code)) throw cancelError;
      if (cancelError) {
        const { error: updateError } = await supabase
          .from("orders")
          .update({ status: statusLabels[status], payment_status: "Cancelled", updated_at: new Date().toISOString() })
          .eq("id", current.id)
          .eq("status", current.status);
        if (updateError) throw updateError;
        const { error: timelineError } = await supabase.from("order_timeline").insert({
          order_id: current.id,
          status: statusLabels[status],
          note: "Order cancelled by administrator",
        });
        if (timelineError) throw timelineError;
      }
    } else {
      const { error } = await supabase
        .from("orders")
        .update({ status: statusLabels[status], updated_at: new Date().toISOString() })
        .eq("id", current.id)
        .eq("status", current.status);
      if (error) throw error;
      const { error: timelineError } = await supabase.from("order_timeline").insert({
        order_id: current.id,
        status: statusLabels[status],
        note: "Order status updated by administrator",
      });
      if (timelineError) throw timelineError;
    }
    const { data, error: fetchError } = await supabase.from("orders").select("*").eq("id", current.id).single();
    if (fetchError) throw fetchError;
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Admin order update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update order" });
  }
};

exports.bids = async (_req, res) => {
  try {
    const result = await listRows("bids", "*, bid_history(*)", _req.query);
    return res.json({ success: true, ...result });
  } catch (error) {
    if (["PGRST205", "42P01"].includes(error?.code)) {
      return res.status(503).json({
        success: false,
        message: "Bidding is not installed yet. Apply backend/migrations/004_marketplace_checkout_and_seller_types.sql.",
      });
    }
    console.error("Admin bids query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load bids" });
  }
};

exports.updateBidStatus = async (req, res) => {
  const transitions = {
    "New Bids": ["Reviewing", "Rejected"],
    Reviewing: ["Rejected"],
    Accepted: [],
    Rejected: [],
    Expired: [],
  };
  const status = req.body?.status;
  if (!["Reviewing", "Rejected"].includes(status)) {
    return res.status(400).json({ success: false, message: "Admins may review or reject bids; auction closure selects winners" });
  }
  try {
    const { data: current, error: fetchError } = await supabase
      .from("bids")
      .select("id, status, auction_end")
      .eq("id", req.params.id)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!current) return res.status(404).json({ success: false, message: "Bid not found" });
    if (!transitions[current.status]?.includes(status)) {
      return res.status(409).json({ success: false, message: `Cannot move bid from ${current.status} to ${status}` });
    }
    if (current.auction_end && new Date(current.auction_end).getTime() <= Date.now()) {
      return res.status(409).json({ success: false, message: "This auction has ended; its winner is determined by auction closure" });
    }
    const { data, error } = await supabase
      .from("bids")
      .update({ status })
      .eq("id", current.id)
      .eq("status", current.status)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ success: false, message: "Bid status changed; refresh and try again" });
    return res.json({ success: true, data });
  } catch (error) {
    if (["PGRST205", "42P01"].includes(error?.code)) {
      return res.status(503).json({
        success: false,
        message: "Bidding is not installed yet. Apply backend/migrations/004_marketplace_checkout_and_seller_types.sql.",
      });
    }
    console.error("Admin bid update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update bid" });
  }
};

exports.payments = async (req, res) => {
  try {
    const result = await listRows(
      "payment_records",
      "id, order_id, user_id, payment_method, amount, status, reference, created_at, updated_at",
      req.query
    );
    const orderIds = [...new Set(result.data.map((payment) => payment.order_id).filter(Boolean))];
    const userIds = [...new Set(result.data.map((payment) => payment.user_id).filter(Boolean))];
    const [{ data: orders, error: orderError }, { data: users, error: userError }] = await Promise.all([
      orderIds.length
        ? supabase.from("orders").select("id, status, customer_name, customer_email").in("id", orderIds)
        : Promise.resolve({ data: [], error: null }),
      userIds.length
        ? supabase.from("users").select("id, name, email").in("id", userIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (orderError) throw orderError;
    if (userError) throw userError;
    const orderById = new Map((orders || []).map((order) => [order.id, order]));
    const userById = new Map((users || []).map((user) => [user.id, user]));
    result.data = result.data.map((payment) => {
      const order = orderById.get(payment.order_id);
      const buyer = userById.get(payment.user_id);
      return {
        ...payment,
        buyer_name: buyer?.name || order?.customer_name || "",
        buyer_email: buyer?.email || order?.customer_email || "",
        order_status: order?.status || "",
      };
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    if (["PGRST205", "42P01"].includes(error?.code)) {
      try {
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
        const start = (page - 1) * pageSize;
        let query = supabase
          .from("orders")
          .select("id, buyer_id, customer_name, customer_email, total_amount, payment_status, status, notes, created_at, updated_at", { count: "exact" })
          .order("created_at", { ascending: false })
          .range(start, start + pageSize - 1);
        if (req.query.status) query = query.ilike("payment_status", String(req.query.status));
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.dateFrom || ""))) {
          query = query.gte("created_at", `${req.query.dateFrom}T00:00:00.000Z`);
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.dateTo || ""))) {
          const endExclusive = new Date(`${req.query.dateTo}T00:00:00.000Z`);
          endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
          query = query.lt("created_at", endExclusive.toISOString());
        }
        const search = escapeSearch(req.query.search);
        if (search) query = query.or(`customer_name.ilike.%${search}%,customer_email.ilike.%${search}%`);
        const { data, error: fallbackError, count } = await query;
        if (fallbackError) throw fallbackError;
        const rows = (data || []).map((order) => ({
          id: order.id,
          order_id: order.id,
          user_id: order.buyer_id,
          buyer_name: order.customer_name || "",
          buyer_email: order.customer_email || "",
          payment_method: String(order.notes || "").match(/Payment method: ([^.]+)/i)?.[1] || "Recorded on order",
          amount: order.total_amount,
          status: order.payment_status || "Pending",
          order_status: order.status,
          reference: "",
          created_at: order.created_at,
          updated_at: order.updated_at,
        }));
        return res.json({
          success: true,
          data: rows,
          pagination: { page, pageSize, total: count || 0 },
        });
      } catch (fallbackError) {
        console.error("Admin payment fallback query failed:", fallbackError.message);
        return res.status(500).json({ success: false, message: "Unable to load payment records" });
      }
    }
    console.error("Admin payments query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load payment records" });
  }
};

exports.analytics = async (_req, res) => {
  try {
    return res.json({ success: true, data: await getMarketplaceAnalytics() });
  } catch (error) {
    console.error("Admin analytics query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load analytics" });
  }
};

exports.reports = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const start = (page - 1) * pageSize;
    let query = supabase.from("user_activities").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(start, start + pageSize - 1);
    const validDate = (value) => {
      const date = String(value || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
      const parsed = new Date(`${date}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
    };
    if (req.query.dateFrom && !validDate(req.query.dateFrom)) {
      return res.status(400).json({ success: false, message: "dateFrom must use YYYY-MM-DD format" });
    }
    if (req.query.dateTo && !validDate(req.query.dateTo)) {
      return res.status(400).json({ success: false, message: "dateTo must use YYYY-MM-DD format" });
    }
    if (validDate(req.query.dateFrom)) query = query.gte("created_at", `${req.query.dateFrom}T00:00:00.000Z`);
    if (validDate(req.query.dateTo)) {
      const endExclusive = new Date(`${req.query.dateTo}T00:00:00.000Z`);
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
      query = query.lt("created_at", endExclusive.toISOString());
    }
    if (validDate(req.query.dateFrom) && validDate(req.query.dateTo) && req.query.dateFrom > req.query.dateTo) {
      return res.status(400).json({ success: false, message: "dateFrom cannot be later than dateTo" });
    }
    if (req.query.activityType) {
      const activityType = escapeSearch(req.query.activityType);
      if (activityType) query = query.eq("activity_type", activityType);
    }
    const search = escapeSearch(req.query.search);
    if (search) {
      query = query.or([
        `activity_type.ilike.%${search}%`,
        `query.ilike.%${search}%`,
        `category.ilike.%${search}%`,
      ].join(","));
    }
    const { data, error, count } = await query;
    if (error) throw error;
    return res.json({ success: true, data: data || [], pagination: { page, pageSize, total: count || 0 } });
  } catch (error) {
    console.error("Admin report query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load activity reports" });
  }
};

exports.notifications = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const start = (page - 1) * pageSize;
    let query = supabase.from("admin_notifications").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(start, start + pageSize - 1);
    if (req.query.search) {
      const search = String(req.query.search).trim().replace(/[,%()]/g, "");
      if (search) query = query.ilike("title", `%${search}%`);
    }
    const { data, error, count } = await query;
    if (error) throw error;
    return res.json({ success: true, data: data || [], pagination: { page, pageSize, total: count || 0 } });
  } catch (error) {
    console.error("Admin notifications query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load notifications" });
  }
};

exports.createNotification = async (req, res) => {
  const title = String(req.body?.title || "").trim();
  const message = String(req.body?.message || "").trim();
  if (!title || title.length > 160 || !message || message.length > 2000) {
    return res.status(400).json({ success: false, message: "A title (max 160 characters) and message (max 2000 characters) are required" });
  }
  try {
    const { data, error } = await supabase.from("admin_notifications").insert({
      title,
      message,
      created_by: req.user.id,
    }).select("*").single();
    if (error) throw error;
    return res.status(201).json({ success: true, data });
  } catch (error) {
    console.error("Admin notification creation failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to create notification" });
  }
};

exports.deleteNotification = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("admin_notifications")
      .delete()
      .eq("id", req.params.id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Notification not found" });
    return res.json({ success: true });
  } catch (error) {
    console.error("Admin notification deletion failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to delete notification" });
  }
};

exports.settings = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const start = (page - 1) * pageSize;
    let query = supabase.from("platform_settings").select("key, value, updated_at", { count: "exact" }).order("key").range(start, start + pageSize - 1);
    if (req.query.search) {
      const search = String(req.query.search).trim().replace(/[,%()]/g, "");
      if (search) query = query.ilike("key", `%${search}%`);
    }
    const { data, error, count } = await query;
    if (error) throw error;
    return res.json({ success: true, data: data || [], pagination: { page, pageSize, total: count || 0 } });
  } catch (error) {
    console.error("Admin settings query failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load settings" });
  }
};

exports.deleteSetting = async (req, res) => {
  const key = String(req.params.key || "");
  if (!/^[a-z][a-z0-9_.-]{1,63}$/.test(key)) {
    return res.status(400).json({ success: false, message: "Invalid setting key" });
  }
  try {
    const { data, error } = await supabase
      .from("platform_settings")
      .delete()
      .eq("key", key)
      .select("key")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Setting not found" });
    return res.json({ success: true });
  } catch (error) {
    console.error("Admin setting deletion failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to delete setting" });
  }
};

exports.updateSetting = async (req, res) => {
  const key = String(req.params.key || "");
  if (!/^[a-z][a-z0-9_.-]{1,63}$/.test(key) || !Object.prototype.hasOwnProperty.call(req.body || {}, "value")) {
    return res.status(400).json({ success: false, message: "A valid setting key and value are required" });
  }
  if (key === "site_theme" && !["light", "dark"].includes(req.body.value)) {
    return res.status(400).json({ success: false, message: "Site theme must be light or dark" });
  }
  try {
    const { data, error } = await supabase.from("platform_settings").upsert({
      key,
      value: req.body.value,
      updated_by: req.user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "key" }).select("key, value, updated_at").single();
    if (error) throw error;
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Admin setting update failed:", error.message);
    return res.status(500).json({ success: false, message: "Unable to update setting" });
  }
};
