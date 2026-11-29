-- 015: password reset + one category list for sellers and the store
-- Safe to run more than once.

-- 1) Password reset (forgot password link). Only a SHA-256 hash of the token is stored.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS password_reset_token_hash text,
  ADD COLUMN IF NOT EXISTS password_reset_expires timestamptz;

-- 2) The seller form used different category names than the store menu
--    (e.g. "Electronics" vs "Electronics & Home Appliances"), so category filters found nothing.
--    Move existing listings to the store's category names.
UPDATE public.products SET category = CASE lower(trim(category))
    WHEN 'electronics'   THEN 'Electronics & Home Appliances'
    WHEN 'fashion'       THEN 'Fashion & Beauty'
    WHEN 'beauty'        THEN 'Fashion & Beauty'
    WHEN 'home & living' THEN 'Furniture & Home Decor'
    WHEN 'sports'        THEN 'Books, Sports & Hobbies'
    WHEN 'books'         THEN 'Books, Sports & Hobbies'
    WHEN 'toys'          THEN 'Kids'
    WHEN 'property'      THEN 'Property For Sale'
    WHEN 'vehicles'      THEN 'Vehicles'
    ELSE category
  END
WHERE lower(trim(category)) IN ('electronics','fashion','beauty','home & living','sports','books','toys','property','vehicles');

-- Listings still on "Other" (or anything unknown) keep their value; sellers are asked to pick a
-- real category the next time they edit them.

-- 3) Data sanity: prices and stock can never be negative.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_price_positive') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_price_positive CHECK (price > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_stock_non_negative') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_stock_non_negative CHECK (stock IS NULL OR stock >= 0) NOT VALID;
  END IF;
END $$;
