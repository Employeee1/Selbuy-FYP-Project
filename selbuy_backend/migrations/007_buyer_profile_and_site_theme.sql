ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS payment_preferences jsonb NOT NULL
    DEFAULT '{"method":"cod","currency":"PKR"}'::jsonb;

INSERT INTO public.platform_settings (key, value)
VALUES ('site_theme', '"light"'::jsonb)
ON CONFLICT (key) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND to_regclass('public.user_activities') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'user_activities'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_activities;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
