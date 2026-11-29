-- Hybrid recommendation engine: indexes for item-based collaborative filtering
-- and trending lookups. Additive and safe to run more than once.

CREATE INDEX IF NOT EXISTS interactions_product_created_at_idx
  ON public.interactions (product_id, created_at DESC)
  WHERE product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS interactions_created_at_idx
  ON public.interactions (created_at DESC);

CREATE INDEX IF NOT EXISTS user_activities_product_created_at_idx
  ON public.user_activities (product_id, created_at DESC)
  WHERE product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS user_activities_created_at_idx
  ON public.user_activities (created_at DESC);

CREATE INDEX IF NOT EXISTS products_active_views_idx
  ON public.products (views DESC, created_at DESC)
  WHERE status = 'active' AND stock > 0;

CREATE INDEX IF NOT EXISTS products_active_category_idx
  ON public.products (category)
  WHERE status = 'active' AND stock > 0;

CREATE INDEX IF NOT EXISTS order_items_product_idx
  ON public.order_items (product_id);

-- Signed-in users' events must survive guest cleanup: older rows were saved with
-- both user_id and guest_id, and deleting the guest row cascaded them away.
UPDATE public.user_activities
SET guest_id = NULL
WHERE user_id IS NOT NULL AND guest_id IS NOT NULL;
