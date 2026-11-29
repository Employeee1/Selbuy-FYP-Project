import { API_BASE } from "./api";

export type TaskPriority = "low" | "medium" | "high" | "critical";
export type TaskStatus = "backlog" | "todo" | "in_progress" | "review" | "done";

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  assignee_id: string | null;
  labels: string[];
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface Assignee {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface TaskActivity {
  id: string;
  task_id: string;
  actor_id: string | null;
  action: "created" | "updated" | "moved" | "assigned" | "deleted";
  detail: string | null;
  created_at: string;
}

export interface TaskFilters {
  status?: TaskStatus | "";
  priority?: TaskPriority | "";
  assignee_id?: string;
  search?: string;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${url}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
      ...(options.headers as Record<string, string>),
    },
  });
  const data: any = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message || `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data;
}

export async function fetchTasks(filters: TaskFilters = {}): Promise<Task[]> {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.assignee_id) params.set("assignee_id", filters.assignee_id);
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  const query = params.toString();
  const result = await request<{ success: boolean; data: Task[] }>(`/tasks${query ? `?${query}` : ""}`);
  return result?.data || [];
}

export async function fetchTask(id: string): Promise<Task> {
  const result = await request<{ success: boolean; data: Task }>(`/tasks/${id}`);
  return result.data;
}

export async function createTask(payload: Partial<Task>): Promise<Task> {
  const result = await request<{ success: boolean; data: Task }>("/tasks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return result.data;
}

export async function updateTask(id: string, patch: Partial<Task>): Promise<Task> {
  const result = await request<{ success: boolean; data: Task }>(`/tasks/${id}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
  return result.data;
}

export async function deleteTask(id: string): Promise<void> {
  await request(`/tasks/${id}`, { method: "DELETE" });
}

export async function fetchTaskActivities(taskId?: string): Promise<TaskActivity[]> {
  const params = taskId ? `?task_id=${encodeURIComponent(taskId)}` : "";
  const result = await request<{ success: boolean; data: TaskActivity[] }>(`/tasks/activities${params}`);
  return result?.data || [];
}

export async function fetchAssignees(): Promise<Assignee[]> {
  const result = await request<{ success: boolean; data: Assignee[] }>("/tasks/assignees");
  return result?.data || [];
}
