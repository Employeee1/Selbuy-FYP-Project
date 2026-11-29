CREATE TABLE IF NOT EXISTS public.recommendation_item_mappings (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  model_item_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.recommendation_user_mappings (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  model_user_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  anonymous_id text,
  product_id uuid,
  event_type text NOT NULL,
  search_query text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.interactions
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS anonymous_id text,
  ADD COLUMN IF NOT EXISTS product_id uuid,
  ADD COLUMN IF NOT EXISTS event_type text,
  ADD COLUMN IF NOT EXISTS search_query text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS interactions_user_created_at_idx
  ON public.interactions (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS interactions_guest_created_at_idx
  ON public.interactions (anonymous_id, created_at DESC)
  WHERE anonymous_id IS NOT NULL;

ALTER TABLE public.recommendation_item_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_user_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interactions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.recommendation_item_mappings FROM anon, authenticated;
REVOKE ALL ON public.recommendation_user_mappings FROM anon, authenticated;
REVOKE ALL ON public.interactions FROM anon, authenticated;

GRANT ALL ON public.recommendation_item_mappings TO service_role;
GRANT ALL ON public.recommendation_user_mappings TO service_role;
GRANT ALL ON public.interactions TO service_role;
