import { useEffect, useState } from "react";
import type { Assignee, Task, TaskPriority, TaskStatus } from "../../lib/tasks";
import { KANBAN_COLUMNS, PRIORITY_META } from "./KanbanBoard";

type TaskFormValues = {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string;
  assignee_id: string;
  labels: string;
};

export interface TaskFormSaveData {
  id?: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  assignee_id: string | null;
  labels: string[];
}

type TaskFormModalProps = {
  title: string;
  initial?: Task;
  assignees: Assignee[];
  isSaving: boolean;
  error: string;
  onSave: (data: TaskFormSaveData) => void;
  onClose: () => void;
};

const EMPTY: TaskFormValues = {
  title: "",
  description: "",
  status: "todo",
  priority: "medium",
  due_date: "",
  assignee_id: "",
  labels: "",
};

export default function TaskFormModal({
  title,
  initial,
  assignees,
  isSaving,
  error,
  onSave,
  onClose,
}: TaskFormModalProps) {
  const [values, setValues] = useState<TaskFormValues>(() =>
    initial
      ? {
          title: initial.title,
          description: initial.description || "",
          status: initial.status,
          priority: initial.priority,
          due_date: initial.due_date ? new Date(initial.due_date).toISOString().slice(0, 16) : "",
          assignee_id: initial.assignee_id || "",
          labels: (initial.labels || []).join(", "),
        }
      : EMPTY
  );
  const [validationError, setValidationError] = useState("");

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const update = (key: keyof TaskFormValues, value: string) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const parseLabels = (raw: string) =>
    [...new Set(
      raw
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
    )].slice(0, 20);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const titleValue = values.title.trim();
    if (!titleValue) {
      setValidationError("Title is required");
      return;
    }
    onSave({
      ...(initial ? { id: initial.id } : {}),
      title: titleValue,
      description: values.description.trim(),
      status: values.status,
      priority: values.priority,
      due_date: values.due_date ? new Date(values.due_date).toISOString() : null,
      assignee_id: values.assignee_id || null,
      labels: parseLabels(values.labels),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm dark:bg-slate-950/60"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-5 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h2>

        <div className="space-y-4">
          <div>
            <label htmlFor="task-title" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Title *
            </label>
            <input
              id="task-title"
              value={values.title}
              onChange={(e) => update("title", e.target.value)}
              autoFocus
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            {validationError && <p className="mt-1 text-xs font-medium text-rose-600">{validationError}</p>}
          </div>

          <div>
            <label htmlFor="task-description" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Description
            </label>
            <textarea
              id="task-description"
              rows={3}
              value={values.description}
              onChange={(e) => update("description", e.target.value)}
              placeholder="Add details..."
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Status
              </label>
              <select
                value={values.status}
                onChange={(e) => update("status", e.target.value as TaskStatus)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {KANBAN_COLUMNS.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Priority
              </label>
              <select
                value={values.priority}
                onChange={(e) => update("priority", e.target.value as TaskPriority)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {(["low", "medium", "high", "critical"] as TaskPriority[]).map((p) => (
                  <option key={p} value={p}>{PRIORITY_META[p].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Due Date
              </label>
              <input
                type="datetime-local"
                value={values.due_date}
                onChange={(e) => update("due_date", e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Assignee
              </label>
              <select
                value={values.assignee_id}
                onChange={(e) => update("assignee_id", e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">Unassigned</option>
                {assignees.map((person) => (
                  <option key={person.id} value={person.id}>{person.name || person.email}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="task-labels" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Labels (comma separated)
            </label>
            <input
              id="task-labels"
              value={values.labels}
              onChange={(e) => update("labels", e.target.value)}
              placeholder="urgent, review, marketing"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-70"
          >
            {isSaving ? "Saving…" : title === "Edit Task" ? "Save Changes" : "Create Task"}
          </button>
        </div>
      </form>
    </div>
  );
}
