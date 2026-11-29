const jwt = require("jsonwebtoken");
const { WebSocketServer, WebSocket } = require("ws");
const supabase = require("../config/supabase");

const CLIENTS = new Set();
const TABLES = ["bids", "orders", "order_items", "notifications", "products", "admin_notifications", "users", "user_activities"];

function userCanReceive(user, table, row) {
  if (user.role === "admin") return true;
  if (table === "products") return row.status === "active" || row.seller_id === user.id;
  if (table === "orders") return row.buyer_id === user.id || row.user_id === user.id;
  if (table === "bids") return row.bidder_id === user.id || row.seller_id === user.id;
  if (table === "user_activities") return row.user_id === user.id;
  if (table === "notifications") return row.user_id === user.id;
  if (table === "order_items") return row.seller_id === user.id;
  return false;
}

function emitDatabaseChange(table, payload) {
  const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
  if (!row) return;
  const data = table === "users"
    ? {
        id: row.id,
        role: row.role,
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }
    : row;
  for (const client of CLIENTS) {
    if (client.readyState !== WebSocket.OPEN || !userCanReceive(client.user, table, row)) continue;
    client.send(JSON.stringify({ type: table, event: payload.eventType, data }));
  }
}

function authenticate(token) {
  if (!token || typeof token !== "string") throw new Error("Authentication token required");
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  return supabase
    .from("users")
    .select("id, role, status")
    .eq("id", decoded.id)
    .single()
    .then(({ data, error }) => {
      if (
        error ||
        !data ||
        !["admin", "buyer", "seller"].includes(String(data.role || "").toLowerCase()) ||
        ["blocked", "inactive", "suspended"].includes(String(data.status || "").toLowerCase())
      ) {
        throw new Error("Account is not authorized");
      }
      return { ...data, role: String(data.role).toLowerCase() };
    });
}

function attachRealtime(server) {
  const allowedOrigins = new Set(
    (process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  );
  const websocketServer = new WebSocketServer({ noServer: true, maxPayload: 2048 });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url, "http://localhost");
    const origin = request.headers.origin;
    if (url.pathname !== "/ws" || (origin && !allowedOrigins.has(origin))) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
    websocketServer.handleUpgrade(request, socket, head, (client) => {
      websocketServer.emit("connection", client, request);
    });
  });

  websocketServer.on("connection", (client) => {
    const authTimer = setTimeout(() => client.close(4401, "Authentication timeout"), 5000);
    client.on("message", async (raw) => {
      try {
        const message = JSON.parse(raw.toString());
        if (client.user) return;
        if (message.type !== "auth") throw new Error("Authenticate before subscribing");
        client.user = await authenticate(message.token);
        clearTimeout(authTimer);
        CLIENTS.add(client);
        client.send(JSON.stringify({ type: "connected" }));
      } catch (error) {
        client.close(4401, error.message.slice(0, 100));
      }
    });
    client.on("close", () => {
      clearTimeout(authTimer);
      CLIENTS.delete(client);
    });
    client.on("error", (error) => {
      console.error("WebSocket client error:", error.message);
      CLIENTS.delete(client);
    });
  });

  for (const table of TABLES) {
    supabase
      .channel(`marketplace-${table}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, (payload) => emitDatabaseChange(table, payload))
      .subscribe((status, error) => {
        if (status === "SUBSCRIBED") console.info(`Realtime enabled for ${table}`);
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error(`Realtime subscription failed for ${table}:`, error?.message || status);
        }
      });
  }

  return websocketServer;
}

module.exports = { attachRealtime };
