-- Preserve guest view history when it is merged into a signed-in buyer account.
ALTER TABLE public.guest_views
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE public.guest_views
  ALTER COLUMN guest_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS guest_views_user_created_at_idx
  ON public.guest_views (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;
