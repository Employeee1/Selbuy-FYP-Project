import { useCallback, useEffect, useRef, useState } from "react";
import {
  createTask as apiCreateTask,
  deleteTask as apiDeleteTask,
  fetchAssignees,
  fetchTasks,
  fetchTaskActivities,
  updateTask as apiUpdateTask,
  type Assignee,
  type Task,
  type TaskActivity,
  type TaskFilters,
  type TaskPriority,
  type TaskStatus,
} from "../../lib/tasks";

const EMPTY_TASKS: Task[] = [];

export function useTasks(filters: TaskFilters = {}) {
  const [tasks, setTasks] = useState<Task[]>(EMPTY_TASKS);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activities, setActivities] = useState<Record<string, TaskActivity[]>>({});
  const loadingRef = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [list, people] = await Promise.all([fetchTasks(filters), fetchAssignees()]);
      setTasks(list);
      setAssignees(people);
    } catch (err) {
      setError((err as Error)?.message || "Unable to load tasks");
      setTasks(EMPTY_TASKS);
    } finally {
      setLoading(false);
    }
  }, [filters.status, filters.priority, filters.assignee_id, filters.search]);

  useEffect(() => { void load(); }, [load]);

  const optimistic = useCallback((id: string, patch: Partial<Task>) => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, ...patch } : task))
    );
  }, []);

  const optimisticMove = useCallback((task: Task, status: TaskStatus, priority?: TaskPriority) => {
    const patch: Partial<Task> = { status, updated_at: new Date().toISOString() };
    if (priority) patch.priority = priority;
    optimistic(task.id, patch);
    setActivities((prev) => ({
      ...prev,
      [task.id]: [
        {
          id: `optimistic-${task.id}`,
          task_id: task.id,
          actor_id: null,
          action: "moved",
          detail: `${status}${priority ? ` · ${priority}` : ""}`,
          created_at: new Date().toISOString(),
        },
        ...(prev[task.id] || []),
      ],
    }));
    return patch;
  }, [optimistic]);

  const moveTask = useCallback(
    async (id: string, status: TaskStatus, priority?: TaskPriority) => {
      const task = tasks.find((t) => t.id === id);
      if (!task) return;
      optimisticMove(task, status, priority);
      try {
        await apiUpdateTask(id, { status, ...(priority ? { priority } : {}) });
      } catch {
        setError("Unable to move the task. Please try again.");
        load();
      }
    },
    [tasks, optimisticMove, load]
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Task>) => {
      const previous = tasks.find((t) => t.id === id);
      if (previous) optimistic(id, { ...patch, updated_at: new Date().toISOString() });
      try {
        await apiUpdateTask(id, patch);
        if (previous) {
          setActivities((prev) => {
            const existing = prev[id] || [];
            if (previous.title !== patch.title) {
              existing.unshift({
                id: `optimistic-title-${id}`,
                task_id: id,
                actor_id: null,
                action: "updated",
                detail: `title: ${previous.title} → ${patch.title}`,
                created_at: new Date().toISOString(),
              });
            }
            return { ...prev, [id]: existing };
          });
        }
        return { ok: true };
      } catch {
        if (previous) load();
        return { ok: false, message: "Unable to save the changes. Please try again." };
      }
    },
    [tasks, optimistic, load]
  );

  const createTask = useCallback(
    async (payload: Partial<Task>) => {
      try {
        await apiCreateTask(payload);
        await load();
        return { ok: true };
      } catch (err) {
        return { ok: false, message: (err as Error)?.message || "Unable to create the task" };
      }
    },
    [load]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      try {
        await apiDeleteTask(id);
        setActivities((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        return { ok: true };
      } catch {
        return { ok: false, message: "Unable to delete the task. Please try again." };
      }
    },
    []
  );

  const getTaskActivities = useCallback(async (id: string) => {
    if (loadingRef.current.has(id)) return;
    loadingRef.current.add(id);
    try {
      setActivities((prev) => {
        if (prev[id]) return prev;
        return { ...prev, [id]: [] };
      });
      const list = await fetchTaskActivities(id);
      setActivities((prev) => ({ ...prev, [id]: list }));
      return list;
    } finally {
      loadingRef.current.delete(id);
    }
  }, []);

  return {
    tasks,
    assignees,
    loading,
    error,
    activities,
    getTaskActivities,
    load,
    moveTask,
    updateTask,
    createTask,
    deleteTask,
  };
}
