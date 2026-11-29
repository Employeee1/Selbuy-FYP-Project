ALTER TABLE public.user_activities
  ADD COLUMN IF NOT EXISTS event_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS user_activities_event_id_key
  ON public.user_activities (event_id)
  WHERE event_id IS NOT NULL;

ALTER TABLE public.interactions
  ADD COLUMN IF NOT EXISTS event_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS interactions_event_id_key
  ON public.interactions (event_id)
  WHERE event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  product_image text,
  asking_price numeric(12, 2) NOT NULL CHECK (asking_price > 0),
  bid_amount numeric(12, 2) NOT NULL CHECK (bid_amount > asking_price),
  highest_bid numeric(12, 2) NOT NULL CHECK (highest_bid >= bid_amount),
  bidder_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  bidder_name text,
  bidder_email text,
  status text NOT NULL DEFAULT 'New Bids'
    CHECK (status IN ('New Bids', 'Reviewing', 'Accepted', 'Rejected', 'Expired')),
  auction_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bid_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bid_id uuid NOT NULL REFERENCES public.bids(id) ON DELETE CASCADE,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  bidder_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  bidder_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bids_product_created_at_idx
  ON public.bids (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bids_bidder_created_at_idx
  ON public.bids (bidder_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bid_history_bid_created_at_idx
  ON public.bid_history (bid_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.merge_guest_cart_into_user(
  p_guest_id uuid,
  p_user_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  guest_item record;
  existing_item record;
  merged_count integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guest_id::text, 0));
  PERFORM 1 FROM public.guests WHERE id = p_guest_id FOR UPDATE;

  FOR guest_item IN
    SELECT id, product_id, qty
    FROM public.guest_cart
    WHERE guest_id = p_guest_id
    FOR UPDATE
  LOOP
    SELECT id, qty
    INTO existing_item
    FROM public.cart
    WHERE user_id = p_user_id AND product_id = guest_item.product_id
    ORDER BY created_at
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.cart
      SET qty = existing_item.qty + guest_item.qty
      WHERE id = existing_item.id;
    ELSE
      INSERT INTO public.cart (user_id, product_id, qty)
      VALUES (p_user_id, guest_item.product_id, guest_item.qty);
    END IF;

    DELETE FROM public.guest_cart WHERE id = guest_item.id;
    merged_count := merged_count + 1;
  END LOOP;

  RETURN merged_count;
END
$$;

REVOKE ALL ON FUNCTION public.merge_guest_cart_into_user(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_guest_cart_into_user(uuid, uuid) TO service_role;

ALTER TABLE public.bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bid_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bids, public.bid_history FROM anon, authenticated;
GRANT ALL ON public.bids, public.bid_history TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'bids'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bids;
  END IF;
END
$$;
