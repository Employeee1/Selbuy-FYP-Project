import { useEffect, useMemo, useState } from "react";
import { Spinner } from "../common/LoadingState";
import type { Assignee, Task } from "../../lib/tasks";
import TaskFormModal from "./TaskFormModal";
import { formatTaskTime } from "./utils";
import { getAssigneeName, isOverdue, PRIORITY_META } from "./KanbanBoard";

type TaskDetailModalProps = {
  task: Task;
  assignees: Assignee[];
  onClose: () => void;
  onUpdate: (task: Task, patch: Partial<Task>) => void;
  onRemove: (task: Task) => void;
  editing: boolean;
  onEditToggle: () => void;
  onSaveEdit: (task: Task, data: {
    title?: string;
    description?: string | null;
    status?: Task["status"];
    priority?: Task["priority"];
    due_date?: string | null;
    assignee_id?: string | null;
    labels?: string[];
  }) => void;
  editingSaving?: boolean;
  editingError?: string;
  fixedMode?: boolean;
};

export default function TaskDetailModal({
  task,
  assignees,
  onClose,
  onUpdate,
  onRemove,
  editing,
  onEditToggle,
  onSaveEdit,
  editingSaving,
  editingError,
  fixedMode = false,
}: TaskDetailModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [activities, setActivities] = useState<Array<{ id: string; detail: string | null; created_at: string }>>([]);
  const [activitiesLoaded, setActivitiesLoaded] = useState(false);
  const [activitiesError, setActivitiesError] = useState("");

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const overdue = isOverdue(task);
  const assigneeName = getAssigneeName(task, assignees);
  const meta = PRIORITY_META[task.priority];

  const loadActivities = useMemo(() => async () => {
    if (activitiesLoaded) return;
    try {
      const { fetchTaskActivities } = await import("../../lib/tasks");
      const list = await fetchTaskActivities(task.id);
      setActivities(
        (list || []).map((entry) => ({
          id: entry.id,
          detail: entry.detail,
          created_at: entry.created_at,
        }))
      );
    } catch {
      setActivitiesError("Could not load activity history");
    } finally {
      setActivitiesLoaded(true);
    }
  }, [task.id, activitiesLoaded]);

  useEffect(() => { void loadActivities(); }, [loadActivities]);

  const statusLabel = (status: string) => {
    const labels: Record<string, string> = {
      backlog: "Backlog",
      todo: "To Do",
      in_progress: "In Progress",
      review: "In Review",
      done: "Done",
    };
    return labels[status] || status;
  };

  const statusColor = (status: string) => {
    const map: Record<string, string> = {
      backlog: "bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300",
      todo: "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300",
      in_progress: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300",
      review: "bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-violet-300",
      done: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    };
    return map[status] || "bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm dark:bg-slate-950/60" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5 dark:border-slate-800/60">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold tracking-tight text-slate-900 dark:text-white">{task.title}</h2>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusColor(task.status)}`}>
                {statusLabel(task.status)}
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta?.color}`}>
                {meta?.label || task.priority}
              </span>
              {overdue && (
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
                  Overdue
                </span>
              )}
            </div>
          </div>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 dark:text-slate-500 dark:hover:bg-slate-800">
            ✕
          </button>
        </div>

        {/* Body (scrollable) */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {editing && !fixedMode ? (
            <TaskFormModal
              title="Edit Task"
              initial={task}
              assignees={assignees}
              isSaving={Boolean(editingSaving)}
              error={editingError || ""}
              onSave={(data) => onSaveEdit(task, data)}
              onClose={onEditToggle}
            />
          ) : (
            <div className="space-y-5">
              <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{task.description}</p>

              <div className="grid gap-4 sm:grid-cols-2">
                <InfoRow label="Due Date">
                  <span className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                    {task.due_date ? new Date(task.due_date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "No due date"}
                    {overdue && <span className="ml-1 rounded-full bg-rose-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">OVERDUE</span>}
                  </span>
                </InfoRow>
                <InfoRow label="Assignee">
                  <span className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    {assigneeName ? (
                      <>
                        <span className="h-5 w-5 rounded-full bg-violet-100 text-[9px] font-semibold text-violet-600 dark:bg-violet-900/40 dark:text-violet-300" />
                        {assigneeName}
                      </>
                    ) : (
                      "Unassigned"
                    )}
                  </span>
                </InfoRow>
                <InfoRow label="Labels">
                  <span className="flex flex-wrap gap-1.5 text-sm">
                    {task.labels?.length ? task.labels.map((l) => (
                      <span key={l} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{l}</span>
                    )) : <span className="text-slate-400 dark:text-gray-500">None</span>}
                  </span>
                </InfoRow>
                <InfoRow label="Created">{formatTaskTime(task.created_at)}</InfoRow>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => onUpdate(task, { status: task.status === "done" ? "todo" : "done" })}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${task.status === "done" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200" : "bg-slate-50 text-slate-600 hover:bg-slate-100 dark:hover:bg-gray-800 dark:bg-slate-900 dark:text-slate-300"}`}
                >
                  {task.status === "done" ? "Mark incomplete" : "Mark done"}
                </button>
                {!fixedMode && (
                  <>
                    <button onClick={onEditToggle} className="rounded-xl border border-slate-200 bg-white dark:bg-gray-900 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                      Edit
                    </button>
                    <button
                      onClick={() => {
                        if (!confirmDelete) { setConfirmDelete(true); return; }
                        onRemove(task);
                      }}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${confirmDelete ? "bg-rose-600 text-white hover:bg-rose-700" : "bg-rose-50 text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-500/10 dark:bg-rose-950/40 dark:text-rose-300"}`}
                    >
                      {confirmDelete ? "Confirm delete" : "Delete"}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Activity timeline */}
        <div className="border-t border-slate-100 px-6 py-5 dark:border-slate-800/60">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-gray-500">Activity</h3>
          {activitiesError && <p className="text-xs text-rose-600 dark:text-rose-400">{activitiesError}</p>}
          <div className="space-y-3">
            {activities.map((entry, index) => (
              <div key={entry.id || index} className="flex gap-3 text-sm">
                <span className="mt-1 inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600" />
                <div>
                  <p className="text-slate-600 dark:text-slate-300">{entry.detail || "Updated task"}</p>
                  <p className="text-xs text-slate-400 dark:text-gray-500">{formatTaskTime(entry.created_at)}</p>
                </div>
              </div>
            ))}
            {!activitiesLoaded && <p className="flex items-center gap-2 text-xs text-slate-400 dark:text-gray-500"><Spinner size="sm" /> Loading activity…</p>}
            {activitiesLoaded && activities.length === 0 && <p className="text-xs text-slate-400 dark:text-gray-500">No activity yet</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-gray-500">{label}</span>
      {children}
    </div>
  );
}
