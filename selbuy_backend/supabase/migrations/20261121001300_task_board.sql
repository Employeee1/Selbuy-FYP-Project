-- ============================================================
-- Premium Task Board — tasks + task_activities with RLS.
-- NOTE: Requires explicit approval before applying; see project
-- checklist. New additive-only migration; no existing rows or
-- objects are modified or deleted.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'todo'
    CHECK (status IN ('backlog', 'todo', 'in_progress', 'review', 'done')),
  priority text NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  due_date timestamptz,
  assignee_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  labels text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Task owners can view their tasks"
  ON public.tasks FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY "Task owners can insert tasks"
  ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "Task owners can update their tasks"
  ON public.tasks FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "Task owners can delete their tasks"
  ON public.tasks FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.task_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  action text NOT NULL
    CHECK (action IN ('created', 'updated', 'moved', 'assigned', 'deleted')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.task_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Task owners view activity"
  ON public.task_activities FOR SELECT TO authenticated
  USING (task_id IN (
    SELECT id FROM public.tasks WHERE user_id = auth.uid()
  ));
CREATE POLICY "Task owners insert activity"
  ON public.task_activities FOR INSERT TO authenticated
  WITH CHECK (task_id IN (
    SELECT id FROM public.tasks WHERE user_id = auth.uid()
  ));
