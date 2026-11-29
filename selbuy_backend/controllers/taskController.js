const supabase = require("../config/supabase");
const { protect } = require("../middleware/auth");

/* =====================================================
   TASK BOARD — controllers
   Prefix routes are mounted at /api/tasks (see server.js).
   ===================================================== */

const TASK_STATUSES = ["backlog", "todo", "in_progress", "review", "done"];
const TASK_PRIORITIES = ["low", "medium", "high", "critical"];
const MAX_LABELS = 20;
const MAX_LABEL_LENGTH = 40;
const MAX_TITLE_LENGTH = 300;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_ACTIVITIES_FETCH = 200;

const OPERATION_TASKS = [
  { title: "New Orders Processing", description: "Process newly placed marketplace orders, verify payment, and prepare fulfillment.", priority: "high", labels: ["Orders", "Operations"] },
  { title: "Product Listing Approval", description: "Review new seller listings for accuracy, policy compliance, and marketplace quality.", priority: "high", labels: ["Products", "Approval"] },
  { title: "Seller Verification", description: "Verify seller identity and business details before enabling marketplace selling.", priority: "high", labels: ["Sellers", "Verification"] },
  { title: "Order Packaging & Dispatch", description: "Coordinate confirmed orders through packaging, courier handoff, and tracking.", priority: "medium", labels: ["Fulfillment", "Dispatch"] },
  { title: "Delayed Orders Follow-up", description: "Identify delayed or stalled orders and follow up with sellers and buyers.", priority: "high", labels: ["Orders", "Delayed"] },
  { title: "Returns & Refund Requests", description: "Review returns and refund requests and coordinate fair resolution.", priority: "medium", labels: ["Returns", "Refund"] },
  { title: "Customer Complaints Resolution", description: "Investigate buyer and seller complaints and record a clear resolution.", priority: "medium", labels: ["Customer", "Support"] },
];

const OPERATION_TASK_TITLES = new Set(OPERATION_TASKS.map((task) => task.title));

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const jsonError = (res, status, message) =>
  res.status(status).json({ success: false, message });

const normalizeLabels = (raw) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const labels = [];
  for (const entry of raw) {
    const label = String(entry || "").trim().replace(/\s+/g, " ").slice(0, MAX_LABEL_LENGTH);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    labels.push(label);
    if (labels.length >= MAX_LABELS) break;
  }
  return labels;
};

function validateTaskPayload(body, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial || body.title !== undefined) {
    if (typeof body.title !== "string") errors.push("title must be a string");
    else {
      const title = body.title.trim();
      if (!title) errors.push("title is required");
      else if (title.length > MAX_TITLE_LENGTH) errors.push(`title must be at most ${MAX_TITLE_LENGTH} characters`);
      else data.title = title;
    }
  }

  if (!partial || body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") {
      errors.push("description must be a string");
    } else {
      const description = typeof body.description === "string" ? body.description.trim() : null;
      if (description !== null && description.length > MAX_DESCRIPTION_LENGTH) {
        errors.push(`description must be at most ${MAX_DESCRIPTION_LENGTH} characters`);
      } else {
        data.description = description;
      }
    }
  }

  if (!partial || body.status !== undefined) {
    if (body.status !== null && !TASK_STATUSES.includes(body.status)) errors.push("status must be one of backlog, todo, in_progress, review, done");
    else data.status = body.status === null ? "todo" : body.status;
  }

  if (!partial || body.priority !== undefined) {
    if (body.priority !== null && !TASK_PRIORITIES.includes(body.priority)) errors.push("priority must be one of low, medium, high, critical");
    else data.priority = body.priority === null ? "medium" : body.priority;
  }

  if (!partial || body.due_date !== undefined) {
    if (body.due_date === null || body.due_date === "") {
      data.due_date = null;
    } else {
      const parsed = new Date(body.due_date);
      if (Number.isNaN(parsed.getTime())) errors.push("due_date must be a valid date");
      else data.due_date = parsed.toISOString();
    }
  }

  if (!partial || body.assignee_id !== undefined) {
    if (body.assignee_id === null || body.assignee_id === "") {
      data.assignee_id = null;
    } else {
      if (!UUID_PATTERN.test(String(body.assignee_id))) {
        errors.push("assignee_id must be a valid user UUID");
      } else {
        data.assignee_id = body.assignee_id;
      }
    }
  }

  if (!partial || body.labels !== undefined) {
    if (!Array.isArray(body.labels)) errors.push("labels must be an array of strings");
    else data.labels = normalizeLabels(body.labels);
  }

  return { errors, data };
}

async function assertAssigneeExists(assigneeId) {
  if (!assigneeId) return;
  const { data, error } = await supabase
    .from("users")
    .select("id")
    .eq("id", assigneeId)
    .maybeSingle();
  if (error || !data) throw new Error("Assignee not found");
}

const insertActivity = (taskId, actorId, action, detail) =>
  supabase
    .from("task_activities")
    .insert({
      task_id: taskId,
      actor_id: actorId || null,
      action,
      detail: detail === undefined ? null : String(detail).slice(0, 4000),
    })
    .then((result) => result)
    .catch((error) => console.warn("[taskController] activity insert failed:", error.message));

const shapeTask = (row) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  status: row.status,
  priority: row.priority,
  due_date: row.due_date,
  assignee_id: row.assignee_id,
  labels: row.labels || [],
  created_at: row.created_at,
  updated_at: row.updated_at,
  completed_at: row.completed_at,
});

async function listTasks(req, res) {
  try {
    const userId = req.user.id;
    if (["admin", "staff"].includes(String(req.user.role || "").toLowerCase())) {
      const { data: existing, error: existingError } = await supabase
        .from("tasks")
        .select("title")
        .eq("user_id", userId);
      if (existingError) return jsonError(res, 500, existingError.message);
      const existingTitles = new Set((existing || []).map((task) => task.title));
      const missing = OPERATION_TASKS.filter((task) => !existingTitles.has(task.title)).map((task) => ({
        ...task,
        status: "todo",
        user_id: userId,
      }));
      if (missing.length) {
        const { error: seedError } = await supabase.from("tasks").insert(missing);
        if (seedError) return jsonError(res, 500, seedError.message);
      }
    }
    let query = supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(200);

    const { status, priority, assignee_id: assigneeId, search } = req.query;
    if (status && TASK_STATUSES.includes(String(status))) query = query.eq("status", String(status));
    if (priority && TASK_PRIORITIES.includes(String(priority))) query = query.eq("priority", String(priority));
    if (UUID_PATTERN.test(String(assigneeId || ""))) query = query.eq("assignee_id", assigneeId);
    if (search && typeof search === "string" && search.trim()) {
      const safeQuery = search.trim().slice(0, 100).replace(/[%_\\]/g, "\\$&");
      query = query.ilike("title", `%${safeQuery}%`);
    }

    const { data, error } = await query;
    if (error) return jsonError(res, 500, error.message);
    res.status(200).json({ success: true, data: (data || []).map(shapeTask) });
  } catch (error) {
    console.error("[taskController] listTasks:", error.message);
    jsonError(res, 500, "Unable to load tasks");
  }
}

async function getTask(req, res) {
  try {
    if (!UUID_PATTERN.test(String(req.params.id))) return jsonError(res, 400, "Invalid task id");
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", req.params.id)
      .eq("user_id", req.user.id)
      .maybeSingle();
    if (error) return jsonError(res, 500, error.message);
    if (!data) return jsonError(res, 404, "Task not found");
    res.status(200).json({ success: true, data: shapeTask(data) });
  } catch (error) {
    console.error("[taskController] getTask:", error.message);
    jsonError(res, 500, "Unable to load task");
  }
}

async function createTask(req, res) {
  try {
    const userId = req.user.id;
    const { errors, data } = validateTaskPayload(req.body || {});
    if (errors.length) return jsonError(res, 400, errors.join(", "));
    if (!OPERATION_TASK_TITLES.has(data.title)) {
      return jsonError(res, 403, "Only the fixed Selbuy operations tasks can be created");
    }
    if (data.status === "done") data.completed_at = new Date().toISOString();

    if (data.assignee_id) await assertAssigneeExists(data.assignee_id);

    const { data: task, error: insertError } = await supabase
      .from("tasks")
      .insert({ ...data, user_id: userId })
      .select("*")
      .single();
    if (insertError) return jsonError(res, 500, insertError.message);

    const title = req.body?.title || task.title;
    await insertActivity(task.id, userId, "created", `Task created: ${title}`);

    return res.status(201).json({ success: true, data: shapeTask(task) });
  } catch (error) {
    console.error("[taskController] createTask:", error.message);
    jsonError(res, 500, "Unable to create task");
  }
}

async function updateTask(req, res) {
  try {
    const userId = req.user.id;
    const id = String(req.params.id);
    if (!UUID_PATTERN.test(id)) return jsonError(res, 400, "Invalid task id");

    const { errors, data } = validateTaskPayload(req.body || {}, { partial: true });
    if (errors.length) return jsonError(res, 400, errors.join(", "));

    const { data: existing, error: fetchError } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (fetchError) return jsonError(res, 500, fetchError.message);
    if (!existing) return jsonError(res, 404, "Task not found");

    if (data.status === "done" && !existing.completed_at && !Object.prototype.hasOwnProperty.call(data, "completed_at")) {
      data.completed_at = new Date().toISOString();
    }

    if (data.assignee_id) await assertAssigneeExists(data.assignee_id);

    const changed = [];
    for (const key of Object.keys(data)) {
      if (key === "user_id" || key === "id" || key === "created_at") continue;
      const before = existing[key];
      const after = data[key];
      const same = Array.isArray(before) || Array.isArray(after)
        ? JSON.stringify([...(before || [])].sort()) === JSON.stringify([...(after || [])].sort())
        : String(before ?? "") === String(after ?? "");
      if (!same) {
        changed.push(`${key}: ${String(before || "none")} → ${String(after || "none")}`);
      }
    }

    const statusChanged = Object.prototype.hasOwnProperty.call(data, "status") && String(data.status) !== String(existing.status);
    data.updated_at = new Date().toISOString();

    const { data: task, error: updateError } = await supabase
      .from("tasks")
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .single();
    if (updateError) return jsonError(res, 500, updateError.message);

    if (changed.length) {
      await insertActivity(
        id,
        userId,
        statusChanged ? "moved" : "updated",
        `${existing.title} — ${changed.join("; ")}`
      );
    }

    res.status(200).json({ success: true, data: shapeTask(task) });
  } catch (error) {
    console.error("[taskController] updateTask:", error.message);
    jsonError(res, 500, "Unable to update task");
  }
}

async function deleteTask(req, res) {
  try {
    const userId = req.user.id;
    const id = String(req.params.id);
    if (!UUID_PATTERN.test(id)) return jsonError(res, 400, "Invalid task id");

    const { data: existing, error: fetchError } = await supabase
      .from("tasks")
      .select("id, title")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (fetchError) return jsonError(res, 500, fetchError.message);
    if (!existing) return jsonError(res, 404, "Task not found");
    if (OPERATION_TASK_TITLES.has(existing.title)) {
      return jsonError(res, 403, "Fixed operations tasks cannot be deleted");
    }

    await insertActivity(id, userId, "deleted", `Task deleted: ${existing.title}`);
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) return jsonError(res, 500, error.message);

    res.status(200).json({ success: true, message: "Task deleted" });
  } catch (error) {
    console.error("[taskController] deleteTask:", error.message);
    jsonError(res, 500, "Unable to delete task");
  }
}

async function getTaskActivities(req, res) {
  try {
    const userId = req.user.id;
    const taskId = String(req.query.task_id || "");

    let query = supabase
      .from("task_activities")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(MAX_ACTIVITIES_FETCH);

    if (taskId) {
      if (!UUID_PATTERN.test(taskId)) return jsonError(res, 400, "Invalid task id");
      const { data: task, error: taskError } = await supabase
        .from("tasks")
        .select("id")
        .eq("id", taskId)
        .eq("user_id", userId)
        .maybeSingle();
      if (taskError) return jsonError(res, 500, taskError.message);
      if (!task) return jsonError(res, 404, "Task not found");
      query = query.eq("task_id", taskId);
    } else {
      const { data: taskIds, error: idsError } = await supabase
        .from("tasks")
        .select("id")
        .eq("user_id", userId)
        .limit(500);
      if (idsError) return jsonError(res, 500, idsError.message);
      const ids = (taskIds || []).map((t) => t.id);
      if (!ids.length) return res.status(200).json({ success: true, data: [] });
      query = query.in("task_id", ids);
    }

    const { data, error } = await query;
    if (error) return jsonError(res, 500, error.message);
    res.status(200).json({ success: true, data: data || [] });
  } catch (error) {
    console.error("[taskController] getTaskActivities:", error.message);
    jsonError(res, 500, "Unable to load task activity");
  }
}

async function getAssignees(req, res) {
  try {
    const { data, error } = await supabase
      .from("users")
      .select("id, name, email, role")
      .order("name", { ascending: true });
    if (error) return jsonError(res, 500, error.message);
    res.status(200).json({ success: true, data: data || [] });
  } catch (error) {
    console.error("[taskController] getAssignees:", error.message);
    jsonError(res, 500, "Unable to load assignees");
  }
}

module.exports = {
  listTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  getTaskActivities,
  getAssignees,
};
