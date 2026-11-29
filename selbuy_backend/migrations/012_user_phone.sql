ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone text;

COMMENT ON COLUMN public.users.phone IS 'User profile phone number in E.164 or local display format';
