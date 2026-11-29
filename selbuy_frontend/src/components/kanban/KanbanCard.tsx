import type { Assignee, Task } from "../../lib/tasks";
import { motion } from "framer-motion";
import type { PanInfo } from "framer-motion";
import { getAssigneeName, isOverdue, PRIORITY_META } from "./KanbanBoard";

type KanbanCardProps = {
  task: Task;
  assignees: Assignee[];
  isDragging: boolean;
  onDragStart: (event: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => void;
  onClick: () => void;
};

export default function KanbanCard({
  task,
  assignees,
  isDragging,
  onDragStart,
  onClick,
}: KanbanCardProps) {
  const meta = PRIORITY_META[task.priority];
  const overdue = isOverdue(task);

  return (
    <motion.div
      draggable
      tabIndex={0}
      role="button"
      layout="position"
      whileHover={{ y: -2, boxShadow: "0 14px 30px -12px rgba(79,70,229,0.34)" }}
      whileTap={{ scale: 0.99 }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 22 }}
      onDragStart={onDragStart}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      aria-label={`Open task: ${task.title}`}
      className={`group cursor-grab rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm transition-all duration-200 hover:border-indigo-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100 active:cursor-grabbing dark:border-slate-700/70 dark:bg-slate-900/90 dark:hover:border-indigo-800 dark:focus-visible:ring-indigo-950 ${
        isDragging ? "opacity-60 shadow-lg" : ""
      }`}
    >
      <div className="mb-3 flex items-start gap-2.5">
        <span
          className={`mt-1 inline-flex h-2 w-2 shrink-0 rounded-full ring-4 ring-slate-50 dark:ring-slate-800 ${meta?.dot} ${
            meta ? "" : "hidden"
          }`}
          title={meta?.label}
        />
        <h4 className="line-clamp-2 flex-1 text-sm font-semibold leading-5 text-slate-800 dark:text-slate-100">
          {task.title}
        </h4>
      </div>

      {overdue && (
        <div className="mb-2 flex items-center gap-1.5 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
          Overdue
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-1.5">
        {task.labels?.slice(0, 3).map((label) => (
          <span
            key={label}
            className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            {label}
          </span>
        ))}
        {task.labels?.length > 3 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            +{task.labels.length - 3}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span
          className={`rounded-full px-2 py-0.5 font-semibold uppercase tracking-wide ${
            PRIORITY_META[task.priority]
              ? {
                  critical: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300",
                  high: "bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-300",
                  medium: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300",
                  low: "bg-cyan-50 text-cyan-600 dark:bg-cyan-950/40 dark:text-cyan-300",
                }[task.priority]
              : "bg-slate-100 dark:bg-gray-800 text-slate-500 dark:text-gray-400"
          }`}
        >
          {PRIORITY_META[task.priority]?.label || task.priority}
        </span>
        {task.due_date && (
          <span className={`flex items-center gap-1 ${overdue ? "text-rose-600 dark:text-rose-400" : ""}`}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            {new Date(task.due_date).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "2-digit",
            })}
          </span>
        )}
        {getAssigneeName(task, assignees) && (
          <span className="ml-auto flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
            {getAssigneeName(task, assignees)}
          </span>
        )}
        {task.description && task.description.trim() && (
          <span className="flex items-center gap-1">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3 7v10h18V7M3 7l9 6 9-6" />
            </svg>
          </span>
        )}
      </div>
    </motion.div>
  );
}
