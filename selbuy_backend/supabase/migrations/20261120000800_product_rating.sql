-- The catalog API selects rating, but ratings are optional until a review system exists.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS rating numeric(3, 2);

COMMENT ON COLUMN public.products.rating IS
  'Optional product rating; left null until verified reviews are supported.';
