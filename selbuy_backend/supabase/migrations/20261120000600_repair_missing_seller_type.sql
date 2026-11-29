-- Repair for Supabase projects where the seller subtype column is still absent.
-- Safe to run after migration 004 as well: both operations are idempotent.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS seller_type text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_seller_type_check'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_seller_type_check
      CHECK (seller_type IS NULL OR seller_type IN ('individual', 'business'));
  END IF;
END
$$;

COMMENT ON COLUMN public.users.seller_type IS
  'Seller subtype; legacy seller accounts remain unclassified until verified.';
