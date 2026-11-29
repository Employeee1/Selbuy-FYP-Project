import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router";
import { motion } from "framer-motion";
import KanbanBoard from "../components/kanban/KanbanBoard";
import TaskDetailModal from "../components/kanban/TaskDetailModal";
import TaskFormModal from "../components/kanban/TaskFormModal";
import { PRIORITY_META, type SortMode } from "../components/kanban/KanbanBoard";
import type { Task, TaskFilters } from "../lib/tasks";
import { useTasks } from "../components/kanban/useTasks";
import type { TaskFormSaveData } from "../components/kanban/TaskFormModal";

export default function KanbanBoardPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | Task["status"]>("");
  const [priorityFilter, setPriorityFilter] = useState<"" | keyof typeof PRIORITY_META>("");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("");
  const [sortMode, setSortMode] = useState<SortMode>("default");

  const [formOpen, setFormOpen] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [editingInDetail, setEditingInDetail] = useState(false);
  const [editingSaving, setEditingSaving] = useState(false);
  const [editingError, setEditingError] = useState("");
  const [notice, setNotice] = useState("");

  const filters = useMemo<TaskFilters>(
    () => ({ status: (statusFilter || undefined) as TaskFilters["status"], priority: (priorityFilter || undefined) as TaskFilters["priority"], assignee_id: assigneeFilter || undefined, search }),
    [statusFilter, priorityFilter, assigneeFilter, search]
  );

  const { tasks, assignees, loading, error, moveTask, updateTask, createTask, deleteTask, getTaskActivities } =
    useTasks(filters);

  const visibleTasks = useMemo(() => {
    if (sortMode === "updated") {
      return [...tasks].sort((a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime());
    }
    return [...tasks];
  }, [tasks, sortMode]);

  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [draggingColumnId, setDraggingColumnId] = useState<string | null>(null);

  const onDragStart = useCallback((task: Task, columnId: string) => {
    setDraggingTaskId(task.id);
    setDraggingColumnId(columnId);
  }, []);

  const onDrop = useCallback((columnId: string) => {
    setDraggingColumnId(null);
    if (draggingTaskId) {
      moveTask(draggingTaskId, columnId as Task["status"]);
    }
    setDraggingTaskId(null);
  }, [draggingTaskId, moveTask]);

  const closeForm = () => setFormOpen(false);

  const saveCreate = async (data: TaskFormSaveData) => {
    setFormSaving(true);
    setFormError("");
    setNotice("");
    const result = await createTask(data);
    setFormSaving(false);
    if (result.ok) { setNotice("Task created."); closeForm(); }
    else setFormError(result.message || "Unable to create the task");
  };

  const openDetail = useCallback((task: Task) => { setDetailTask(task); setEditingInDetail(false); void getTaskActivities(task.id); }, [getTaskActivities]);

  const saveEdit = async (data: TaskFormSaveData) => {
    if (!detailTask) return;
    setEditingSaving(true);
    setEditingError("");
    const result = await updateTask(detailTask.id, data);
    setEditingSaving(false);
    if (result.ok) {
      const updated = await tasks.find((t) => t.id === detailTask.id);
      if (updated) setDetailTask(updated);
    } else {
      setEditingError(result.message || "Unable to save the changes");
    }
  };

  const handleDelete = async (task: Task) => {
    const result = await deleteTask(task.id);
    if (result.ok) {
      setDetailTask(null);
      setNotice("Task deleted.");
    } else {
      setNotice(result.message || "Unable to delete the task");
    }
  };

  return (
    <div className="relative min-h-screen bg-white dark:bg-gray-950 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900 text-slate-800 dark:text-slate-100">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute hidden dark:block -left-40 -top-40 h-[420px] w-[420px] rounded-full bg-indigo-200/15 blur-[120px] dark:bg-indigo-700/15" />
        <div className="absolute hidden dark:block -right-40 top-1/3 h-[420px] w-[420px] rounded-full bg-violet-200/10 blur-[120px] dark:bg-violet-700/10" />
      </div>

      <motion.div
        className="relative mx-auto max-w-[1500px] px-4 py-8 sm:px-6 lg:px-8"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* ---------- Page header ---------- */}
        <div className="mb-6 flex flex-col gap-5 rounded-3xl border border-white/80 bg-white/75 p-5 shadow-lg shadow-slate-200/40 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-900/70 dark:shadow-black/10 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-center gap-3">
            <Link to="/admin/dashboard" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-lg text-slate-500 transition hover:border-indigo-200 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300" aria-label="Back to admin dashboard">&larr;</Link>
            <div>
              <span className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" /> Order Fulfillment & Operations
              </span>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                Operations Task Board
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Admin and operations staff workspace for marketplace fulfillment and customer resolution.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-300">
            Fixed operations workflow
          </span>
        </div>

        {/* ---------- Notices ---------- */}
        <motion.div className="mb-4 flex flex-col gap-2" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.35, ease: "easeOut" }}>
          {notice && <p className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-700 shadow-sm backdrop-blur-sm dark:border-emerald-800/40 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</p>}
          {error && <p className="rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm text-rose-700 shadow-sm backdrop-blur-sm dark:border-rose-800/40 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
        </motion.div>

        {/* ---------- Toolbar ---------- */}
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-white/80 bg-white/75 p-3 shadow-sm shadow-slate-200/40 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-900/70 dark:shadow-black/10">
          <div className="relative min-w-[220px] flex-1">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2.5 pl-10 pr-4 text-sm text-slate-700 placeholder:text-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-900 dark:focus:ring-indigo-950"
            />
            <svg className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3m2.1-5.1a5.1 5.1 0 11-10.2 0 5.1 5.1 0 0110.2 0z"/></svg>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter((e.target.value as Task["status"]) || "")}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-700 outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-900 dark:focus:ring-indigo-950"
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="backlog">Backlog</option>
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="review">In Review</option>
            <option value="done">Done</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter((e.target.value as keyof typeof PRIORITY_META) || "")}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-700 outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-900 dark:focus:ring-indigo-950"
            aria-label="Filter by priority"
          >
            <option value="">All priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-700 outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-900 dark:focus:ring-indigo-950"
            aria-label="Filter by assignee"
          >
            <option value="">All assignees</option>
            {assignees.map((a) => (
              <option key={a.id} value={a.id}>{a.name || a.email}</option>
            ))}
          </select>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-700 outline-none transition hover:border-slate-300 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-900 dark:focus:ring-indigo-950"
            aria-label="Sort tasks"
          >
            <option value="default">Default order</option>
            <option value="due_asc">Due date (soon first)</option>
            <option value="due_desc">Due date (latest first)</option>
            <option value="priority">Priority (highest first)</option>
            <option value="title">Title A–Z</option>
            <option value="updated">Recently updated</option>
          </select>
          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            {visibleTasks.length} {visibleTasks.length === 1 ? "task" : "tasks"}
          </span>
        </div>

        {/* ---------- Board ---------- */}
        {loading && !tasks.length ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-slate-200 border-t-indigo-600 dark:border-slate-700 dark:border-t-indigo-400" />
          </div>
        ) : (
          <KanbanBoard
            tasks={visibleTasks}
            assignees={assignees}
            draggingTaskId={draggingTaskId}
            draggingColumnId={draggingColumnId}
            sortMode={sortMode}
            onDragStart={onDragStart}
            onDrop={onDrop}
            onOpenTask={openDetail}
          />
        )}

        {/* ---------- Create/Edit modal ---------- */}
        {formOpen && <TaskFormModal title="Create Task" assignees={assignees} isSaving={formSaving} error={formError} onSave={saveCreate} onClose={closeForm} />}

        {/* ---------- Detail modal ---------- */}
        {detailTask && (
          <TaskDetailModal
            task={detailTask}
            assignees={assignees}
            fixedMode
            onClose={() => setDetailTask(null)}
            onUpdate={(task, patch) => { updateTask(task.id, patch); }}
            onRemove={handleDelete}
            editing={editingInDetail}
            onEditToggle={() => setEditingInDetail((v) => !v)}
            onSaveEdit={saveEdit}
            editingSaving={editingSaving}
            editingError={editingError}
          />
        )}
      </motion.div>
    </div>
  );
}
