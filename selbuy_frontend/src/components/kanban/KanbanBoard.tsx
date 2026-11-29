import { motion } from "framer-motion";
import type {
  Assignee,
  Task,
  TaskStatus,
} from "../../lib/tasks";
import KanbanCard from "./KanbanCard";

/* -------------------- Column config -------------------- */

export type ColumnDef = {
  id: TaskStatus;
  title: string;
  dot: string;
  count?: number;
};

export const KANBAN_COLUMNS: ColumnDef[] = [
  { id: "backlog", title: "Backlog", dot: "bg-slate-500" },
  { id: "todo", title: "To Do", dot: "bg-blue-500" },
  { id: "in_progress", title: "In Progress", dot: "bg-amber-500" },
  { id: "review", title: "In Review", dot: "bg-violet-500" },
  { id: "done", title: "Done", dot: "bg-emerald-500" },
];

export const PRIORITY_META: Record<
  string,
  { label: string; color: string; dot: string; order: number }
> = {
  critical: { label: "Critical", color: "text-rose-600", dot: "bg-rose-500", order: 4 },
  high: { label: "High", color: "text-orange-600", dot: "bg-orange-500", order: 3 },
  medium: { label: "Medium", color: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500", order: 2 },
  low: { label: "Low", color: "text-cyan-600", dot: "bg-cyan-500", order: 1 },
};

export const STATUS_ORDER: Record<string, number> = {
  backlog: 0,
  todo: 1,
  in_progress: 2,
  review: 3,
  done: 4,
};

export function isOverdue(task: Task, now = new Date()): boolean {
  if (task.status === "done" || !task.due_date) return false;
  return new Date(task.due_date).getTime() < now.getTime();
}

export function getAssigneeName(task: Task, assignees: Assignee[]): string | null {
  if (!task.assignee_id) return null;
  return assignees.find((a) => a.id === task.assignee_id)?.name || null;
}

/* -------------------- Board -------------------- */

export type SortMode = "default" | "due_asc" | "due_desc" | "priority" | "title" | "updated";

function compareTasks(a: Task, b: Task, sortMode: SortMode): number {
  if (sortMode === "due_asc") {
    const aTime = a.due_date ? new Date(a.due_date).getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.due_date ? new Date(b.due_date).getTime() : Number.POSITIVE_INFINITY;
    return aTime - bTime || a.title.localeCompare(b.title);
  }
  if (sortMode === "due_desc") {
    const aTime = a.due_date ? new Date(a.due_date).getTime() : 0;
    const bTime = b.due_date ? new Date(b.due_date).getTime() : 0;
    return bTime - aTime || a.title.localeCompare(b.title);
  }
  if (sortMode === "priority") {
    return (PRIORITY_META[b.priority]?.order || 0) - (PRIORITY_META[a.priority]?.order || 0) || a.title.localeCompare(b.title);
  }
  if (sortMode === "title") return a.title.localeCompare(b.title);
  if (sortMode === "updated") {
    const aTime = new Date(a.updated_at || 0).getTime();
    const bTime = new Date(b.updated_at || 0).getTime();
    return bTime - aTime;
  }
  const priorityDelta = (PRIORITY_META[b.priority]?.order || 0) - (PRIORITY_META[a.priority]?.order || 0);
  if (priorityDelta) return priorityDelta;
  if (isOverdue(a) && !isOverdue(b)) return -1;
  if (isOverdue(b) && !isOverdue(a)) return 1;
  return a.title.localeCompare(b.title);
}

type KanbanBoardProps = {
  tasks: Task[];
  assignees: Assignee[];
  draggingTaskId: string | null;
  draggingColumnId: string | null;
  sortMode?: SortMode;
  onDragStart: (task: Task, columnId: string) => void;
  onDrop: (columnId: string) => void;
  onOpenTask: (task: Task) => void;
};

export default function KanbanBoard({
  tasks,
  assignees,
  draggingTaskId,
  draggingColumnId,
  sortMode = "default",
  onDragStart,
  onDrop,
  onOpenTask,
}: KanbanBoardProps) {
  const sortedColumnTasks = (columnId: TaskStatus) =>
    [...tasks.filter((t) => t.status === columnId)].sort((a, b) =>
      compareTasks(a, b, sortMode)
    );

  return (
    <motion.div
      className="flex w-full items-start gap-4 overflow-x-auto pb-4 [scrollbar-width:thin]"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      {KANBAN_COLUMNS.map((column) => {
        const columnTasks = sortedColumnTasks(column.id);
        const isDropTarget = draggingColumnId === column.id;
        return (
          <div
            key={column.id}
            className="kanban-column w-[290px] shrink-0 rounded-2xl sm:w-[310px]"
            onDragOver={(e) => {
              e.preventDefault();
              if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
            }}
            onDrop={(e) => {
              e.preventDefault();
              onDrop(column.id);
            }}
          >
            <KanbanColumnHeader column={column} count={columnTasks.length} isDropTarget={isDropTarget} />
            <div
              className={`flex min-h-[340px] flex-col gap-3 rounded-2xl border p-3 transition-all duration-200 ${
                isDropTarget
                  ? "border-indigo-400 bg-indigo-50/60 ring-4 ring-indigo-100 dark:border-indigo-400 dark:bg-indigo-950/30 dark:ring-indigo-950/50"
                  : "border-slate-200/80 bg-white/75 shadow-sm shadow-slate-200/40 dark:border-slate-800/80 dark:bg-slate-900/65 dark:shadow-black/10"
              }`}
            >
              {columnTasks.map((task) => (
                <KanbanCard
                  key={task.id}
                  task={task}
                  assignees={assignees}
                  isDragging={task.id === draggingTaskId}
                  onDragStart={() => onDragStart(task, column.id)}
                  onClick={() => onOpenTask(task)}
                />
              ))}
              {columnTasks.length === 0 && (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200/80 bg-slate-50/70 pb-4 pt-8 text-center text-xs text-slate-400 dark:border-slate-700/70 dark:bg-slate-950/30 dark:text-slate-500">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
                    <path d="M3 7v10h18V7M3 7l9 6 9-6" />
                  </svg>
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    Nothing here yet
                  </span>
                  <span>Drag a task here or create one</span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </motion.div>
  );
}

function KanbanColumnHeader({
  column,
  count,
  isDropTarget,
}: {
  column: ColumnDef;
  count: number;
  isDropTarget: boolean;
}) {
  return (
    <div className="mb-3 flex items-center justify-between rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5 shadow-sm dark:border-slate-800/80 dark:bg-slate-900/70">
      <div className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 rounded-full ${column.dot} ring-4 ring-slate-100 dark:ring-slate-800`} />
        <h3 className="text-sm font-semibold tracking-tight text-slate-800 dark:text-slate-100">
          {column.title}
        </h3>
      </div>
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${
          isDropTarget
            ? "bg-blue-100 text-blue-700 ring-2 ring-blue-200 dark:bg-blue-900/40 dark:text-blue-300"
            : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
        }`}
      >
        {count}
      </span>
    </div>
  );
}
