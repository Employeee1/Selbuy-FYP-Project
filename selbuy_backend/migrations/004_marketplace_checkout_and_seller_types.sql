ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS seller_type text;

COMMENT ON COLUMN public.users.seller_type IS
  'Seller subtype; legacy seller accounts remain unclassified until an administrator verifies the correct type.';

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

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS stock integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS auction_end timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'products_stock_nonnegative'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_stock_nonnegative CHECK (stock >= 0);
  END IF;
END
$$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'cod',
  ADD COLUMN IF NOT EXISTS shipping_city text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS buyer_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_email text,
  ADD COLUMN IF NOT EXISTS customer_phone text;

ALTER TABLE public.interactions
  ADD COLUMN IF NOT EXISTS search_query text,
  ADD COLUMN IF NOT EXISTS event_id uuid;

ALTER TABLE public.user_activities
  ADD COLUMN IF NOT EXISTS event_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS interactions_event_id_key
  ON public.interactions (event_id)
  WHERE event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS user_activities_event_id_key
  ON public.user_activities (event_id)
  WHERE event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.payment_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  payment_method text NOT NULL CHECK (payment_method IN ('cod', 'bank_transfer')),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN ('pending', 'awaiting_manual_confirmation', 'paid', 'failed', 'refunded', 'cancelled')),
  reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS seller_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS seller_order_status text NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS public.bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_name text NOT NULL,
  product_image text NOT NULL DEFAULT '',
  asking_price numeric(12, 2) NOT NULL CHECK (asking_price > 0),
  bid_amount numeric(12, 2) NOT NULL CHECK (bid_amount > 0),
  highest_bid numeric(12, 2) NOT NULL CHECK (highest_bid > 0),
  bidder_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  bidder_name text NOT NULL,
  bidder_email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'New Bids'
    CHECK (status IN ('New Bids', 'Reviewing', 'Accepted', 'Rejected', 'Expired')),
  auction_end timestamptz NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bid_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bid_id uuid NOT NULL REFERENCES public.bids(id) ON DELETE CASCADE,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  bidder_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  bidder_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bids
  ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'order_items_seller_order_status_check'
      AND conrelid = 'public.order_items'::regclass
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_seller_order_status_check
      CHECK (seller_order_status IN ('pending', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'));
  END IF;
END
$$;

UPDATE public.order_items AS item
SET seller_id = product.seller_id,
    seller_order_status = CASE
      WHEN lower(order_row.status) = 'processing' THEN 'processing'
      WHEN lower(order_row.status) = 'shipped' THEN 'shipped'
      WHEN lower(order_row.status) = 'delivered' THEN 'delivered'
      WHEN lower(order_row.status) = 'cancelled' THEN 'cancelled'
      WHEN lower(order_row.status) = 'returned' THEN 'returned'
      ELSE 'pending'
    END
FROM public.products AS product
JOIN public.orders AS order_row ON true
WHERE product.id = item.product_id
  AND order_row.id = item.order_id
  AND item.seller_id IS NULL;

CREATE INDEX IF NOT EXISTS payment_records_order_id_idx
  ON public.payment_records (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS order_timeline_order_id_created_at_idx
  ON public.order_timeline (order_id, created_at ASC);
CREATE INDEX IF NOT EXISTS order_items_seller_order_id_idx
  ON public.order_items (seller_id, order_id);
CREATE INDEX IF NOT EXISTS bids_product_status_amount_idx
  ON public.bids (product_id, status, bid_amount DESC);
CREATE INDEX IF NOT EXISTS bids_seller_created_at_idx
  ON public.bids (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bids_bidder_created_at_idx
  ON public.bids (bidder_id, created_at DESC);

ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bid_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_records FROM anon, authenticated;
REVOKE ALL ON public.bids, public.bid_history FROM anon, authenticated;
REVOKE ALL ON public.platform_settings, public.admin_notifications FROM anon, authenticated;
GRANT ALL ON public.payment_records TO service_role;
GRANT ALL ON public.bids, public.bid_history TO service_role;
GRANT ALL ON public.platform_settings, public.admin_notifications TO service_role;

CREATE OR REPLACE FUNCTION public.record_order_status_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.order_timeline (order_id, status, note)
  VALUES (NEW.id, NEW.status, 'Order placed');
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS orders_record_status_history ON public.orders;
CREATE TRIGGER orders_record_status_history
  AFTER INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.record_order_status_history();

CREATE OR REPLACE FUNCTION public.place_marketplace_order(
  p_user_id uuid,
  p_user_name text,
  p_user_email text,
  p_shipping_address text,
  p_shipping_phone text,
  p_shipping_city text,
  p_payment_method text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cart_item record;
  order_id uuid;
  order_total numeric(12, 2) := 0;
  item_count integer := 0;
  payment_status text;
BEGIN
  IF p_payment_method NOT IN ('cod', 'bank_transfer') THEN
    RAISE EXCEPTION 'Unsupported payment method';
  END IF;

  FOR cart_item IN
    SELECT c.id AS cart_id, c.product_id, c.qty,
           p.title, p.price, p.images, p.status, p.is_auction, p.stock
    FROM public.cart AS c
    JOIN public.products AS p ON p.id = c.product_id
    WHERE c.user_id = p_user_id
    ORDER BY p.id
    FOR UPDATE OF c, p
  LOOP
    IF cart_item.status <> 'active'
       OR cart_item.is_auction
       OR cart_item.qty < 1
       OR cart_item.qty > 99
       OR cart_item.stock < cart_item.qty
       OR cart_item.price IS NULL
       OR cart_item.price <= 0 THEN
      RAISE EXCEPTION 'One or more cart items are unavailable or exceed stock';
    END IF;

    order_total := order_total + cart_item.price * cart_item.qty;
    item_count := item_count + 1;
  END LOOP;

  IF item_count = 0 OR order_total <= 0 THEN
    RAISE EXCEPTION 'Your cart is empty';
  END IF;

  INSERT INTO public.orders (
    buyer_id, customer_name, customer_email, customer_phone, total_amount,
    status, payment_status, shipping_address, shipping_city, payment_method
  )
  VALUES (
    p_user_id, COALESCE(NULLIF(p_user_name, ''), 'Buyer'), NULLIF(p_user_email, ''),
    p_shipping_phone, order_total, 'Pending', 'Pending', p_shipping_address,
    NULLIF(p_shipping_city, ''), p_payment_method
  )
  RETURNING id INTO order_id;

  FOR cart_item IN
    SELECT c.product_id, c.qty, p.title, p.price, p.images
    FROM public.cart AS c
    JOIN public.products AS p ON p.id = c.product_id
    WHERE c.user_id = p_user_id
    ORDER BY p.id
  LOOP
    INSERT INTO public.order_items (
      order_id, product_id, seller_id, seller_order_status,
      quantity, price, product_name, product_image
    )
    VALUES (
      order_id,
      cart_item.product_id,
      (SELECT seller_id FROM public.products WHERE id = cart_item.product_id),
      'pending',
      cart_item.qty,
      cart_item.price,
      cart_item.title,
      COALESCE(cart_item.images ->> 0, '')
    );

    UPDATE public.products
    SET stock = stock - cart_item.qty,
        status = CASE WHEN stock - cart_item.qty = 0 AND NOT is_auction THEN 'inactive' ELSE status END,
        updated_at = now()
    WHERE id = cart_item.product_id;
  END LOOP;

  payment_status := CASE
    WHEN p_payment_method = 'cod' THEN 'pending'
    ELSE 'awaiting_manual_confirmation'
  END;
  INSERT INTO public.payment_records (
    order_id, user_id, payment_method, amount, status
  )
  VALUES (order_id, p_user_id, p_payment_method, order_total, payment_status);

  DELETE FROM public.cart WHERE user_id = p_user_id;
  RETURN order_id;
END
$$;

REVOKE ALL ON FUNCTION public.place_marketplace_order(uuid, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_marketplace_order(uuid, text, text, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.place_marketplace_bid(
  p_product_id uuid,
  p_bidder_id uuid,
  p_bidder_name text,
  p_bidder_email text,
  p_bid_amount numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  listing record;
  seller_type_value text;
  current_highest numeric(12, 2);
  bid_id uuid;
BEGIN
  SELECT id, title, price, images, seller_id, is_auction, status, condition, auction_end
  INTO listing
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND
     OR listing.status <> 'active'
     OR listing.is_auction IS DISTINCT FROM true
     OR lower(COALESCE(listing.condition, '')) NOT IN ('used', 'pre-owned', 'preowned')
     OR listing.auction_end IS NULL
     OR listing.auction_end <= now() THEN
    RAISE EXCEPTION 'This auction is unavailable or has ended';
  END IF;

  SELECT seller_type INTO seller_type_value
  FROM public.users
  WHERE id = listing.seller_id
    AND role = 'seller';

  IF seller_type_value IS DISTINCT FROM 'individual' THEN
    RAISE EXCEPTION 'Only individual sellers may run used-product auctions';
  END IF;
  IF listing.seller_id = p_bidder_id THEN
    RAISE EXCEPTION 'You cannot bid on your own listing';
  END IF;
  IF p_bid_amount IS NULL OR p_bid_amount <= listing.price THEN
    RAISE EXCEPTION 'Your bid must exceed the starting price';
  END IF;

  SELECT MAX(bid_amount) INTO current_highest
  FROM public.bids
  WHERE product_id = p_product_id
    AND status IN ('New Bids', 'Reviewing', 'Accepted');
  current_highest := COALESCE(current_highest, listing.price);
  IF p_bid_amount <= current_highest THEN
    RAISE EXCEPTION 'Your bid must exceed the current highest bid of %', current_highest;
  END IF;

  INSERT INTO public.bids (
    seller_id, product_id, product_name, product_image, asking_price,
    bid_amount, highest_bid, bidder_id, bidder_name, bidder_email,
    status, auction_end
  )
  VALUES (
    listing.seller_id, listing.id, listing.title, COALESCE(listing.images ->> 0, ''),
    listing.price, p_bid_amount, p_bid_amount, p_bidder_id,
    p_bidder_name, p_bidder_email, 'New Bids', listing.auction_end
  )
  RETURNING id INTO bid_id;

  INSERT INTO public.bid_history (bid_id, amount, bidder_id, bidder_name)
  VALUES (bid_id, p_bid_amount, p_bidder_id, p_bidder_name);

  RETURN bid_id;
END
$$;

REVOKE ALL ON FUNCTION public.place_marketplace_bid(uuid, uuid, text, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_marketplace_bid(uuid, uuid, text, text, numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.close_expired_marketplace_auctions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  expired_listing record;
  winning_bid_id uuid;
  closed_count integer := 0;
BEGIN
  FOR expired_listing IN
    SELECT id
    FROM public.products
    WHERE is_auction = true
      AND status = 'active'
      AND auction_end IS NOT NULL
      AND auction_end <= now()
    ORDER BY auction_end
    LIMIT 200
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT id INTO winning_bid_id
    FROM public.bids
    WHERE product_id = expired_listing.id
      AND status IN ('New Bids', 'Reviewing', 'Accepted')
    ORDER BY bid_amount DESC, created_at ASC
    LIMIT 1
    FOR UPDATE;

    UPDATE public.bids
    SET status = 'Expired', updated_at = now()
    WHERE product_id = expired_listing.id
      AND status IN ('New Bids', 'Reviewing', 'Accepted');

    IF winning_bid_id IS NOT NULL THEN
      UPDATE public.bids
      SET status = 'Accepted', updated_at = now()
      WHERE id = winning_bid_id;
    END IF;

    UPDATE public.products
    SET status = 'inactive', updated_at = now()
    WHERE id = expired_listing.id;

    closed_count := closed_count + 1;
    winning_bid_id := NULL;
  END LOOP;

  RETURN closed_count;
END
$$;

REVOKE ALL ON FUNCTION public.close_expired_marketplace_auctions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_expired_marketplace_auctions() TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_marketplace_order(
  p_order_id uuid,
  p_actor_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  order_row record;
  actor_role text;
  order_item record;
BEGIN
  SELECT id, buyer_id, status
  INTO order_row
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  SELECT role INTO actor_role
  FROM public.users
  WHERE id = p_actor_id;
  IF p_actor_id IS DISTINCT FROM order_row.buyer_id AND actor_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'You cannot cancel this order';
  END IF;
  IF lower(order_row.status) NOT IN ('pending', 'confirmed', 'processing') THEN
    RAISE EXCEPTION 'This order can no longer be cancelled';
  END IF;

  FOR order_item IN
    SELECT product_id, quantity
    FROM public.order_items
    WHERE order_id = order_row.id
  LOOP
    UPDATE public.products
    SET stock = stock + order_item.quantity,
        status = CASE
          WHEN status = 'inactive' AND stock = 0 AND NOT is_auction THEN 'active'
          ELSE status
        END,
        updated_at = now()
    WHERE id = order_item.product_id;
  END LOOP;

  UPDATE public.orders
  SET status = 'Cancelled', payment_status = 'Cancelled', updated_at = now()
  WHERE id = order_row.id;
  UPDATE public.payment_records
  SET status = 'cancelled', updated_at = now()
  WHERE order_id = order_row.id
    AND status IN ('pending', 'awaiting_manual_confirmation');
  INSERT INTO public.order_timeline (order_id, status, note)
  VALUES (order_row.id, 'Cancelled', 'Order cancelled');

  RETURN order_row.id;
END
$$;

REVOKE ALL ON FUNCTION public.cancel_marketplace_order(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_marketplace_order(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.update_seller_order_status(
  p_order_id uuid,
  p_seller_id uuid,
  p_status text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_status text;
  aggregate_status text;
  seller_item_count integer;
BEGIN
  IF p_status NOT IN ('processing', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Invalid seller order status';
  END IF;

  PERFORM 1
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  SELECT count(*) INTO seller_item_count
  FROM public.order_items
  WHERE order_id = p_order_id
    AND seller_id = p_seller_id;
  IF seller_item_count = 0 THEN
    RAISE EXCEPTION 'Order not found for this seller';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_items
    WHERE order_id = p_order_id
      AND seller_id = p_seller_id
      AND seller_order_status NOT IN (
        CASE p_status
          WHEN 'processing' THEN 'pending'
          WHEN 'shipped' THEN 'processing'
          WHEN 'delivered' THEN 'shipped'
        END
      )
  ) THEN
    RAISE EXCEPTION 'Seller order status transition is not allowed';
  END IF;

  UPDATE public.order_items
  SET seller_order_status = p_status
  WHERE order_id = p_order_id
    AND seller_id = p_seller_id;

  SELECT CASE
    WHEN bool_and(seller_order_status = 'delivered') THEN 'Delivered'
    WHEN bool_and(seller_order_status IN ('shipped', 'delivered')) THEN 'Shipped'
    WHEN bool_or(seller_order_status <> 'pending') THEN 'Processing'
    ELSE 'Pending'
  END INTO aggregate_status
  FROM public.order_items
  WHERE order_id = p_order_id;

  SELECT status INTO current_status
  FROM public.orders
  WHERE id = p_order_id;
  IF lower(current_status) IN ('cancelled', 'returned', 'delivered') THEN
    RAISE EXCEPTION 'This order can no longer be updated';
  END IF;
  IF lower(current_status) = 'shipped' AND lower(aggregate_status) IN ('pending', 'processing') THEN
    aggregate_status := current_status;
  END IF;
  IF current_status IS DISTINCT FROM aggregate_status THEN
    UPDATE public.orders
    SET status = aggregate_status, updated_at = now()
    WHERE id = p_order_id;
  ELSE
    UPDATE public.orders
    SET updated_at = now()
    WHERE id = p_order_id;
  END IF;
  INSERT INTO public.order_timeline (order_id, status, note)
  VALUES (p_order_id, aggregate_status, 'Seller updated fulfillment status');

  RETURN p_order_id;
END
$$;

REVOKE ALL ON FUNCTION public.update_seller_order_status(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_seller_order_status(uuid, uuid, text) TO service_role;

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

  FOR guest_item IN
    SELECT id, product_id, qty
    FROM public.guest_cart
    WHERE guest_id = p_guest_id
    ORDER BY id
    FOR UPDATE
  LOOP
    SELECT id, qty
    INTO existing_item
    FROM public.cart
    WHERE user_id = p_user_id
      AND product_id = guest_item.product_id
    ORDER BY id
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.cart
      SET qty = qty + guest_item.qty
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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'bids'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bids;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
