CREATE OR REPLACE FUNCTION public.place_marketplace_buy_now_order(
  p_user_id uuid,
  p_user_name text,
  p_user_email text,
  p_shipping_address text,
  p_shipping_phone text,
  p_shipping_city text,
  p_payment_method text,
  p_product_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  listing record;
  order_id uuid;
  payment_status text;
  cart_quantity integer;
BEGIN
  IF p_payment_method NOT IN ('cod', 'bank_transfer') THEN
    RAISE EXCEPTION 'Unsupported payment method';
  END IF;

  SELECT qty INTO cart_quantity
  FROM public.cart
  WHERE user_id = p_user_id AND product_id = p_product_id
  FOR UPDATE;

  SELECT id, title, price, images, seller_id, status, is_auction, stock
  INTO listing
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND
     OR listing.status <> 'active'
     OR listing.is_auction
     OR listing.stock < 1
     OR listing.price IS NULL
     OR listing.price <= 0 THEN
    RAISE EXCEPTION 'This product is unavailable or out of stock';
  END IF;

  INSERT INTO public.orders (
    buyer_id, customer_name, customer_email, customer_phone, total_amount,
    status, payment_status, shipping_address, shipping_city, payment_method
  )
  VALUES (
    p_user_id, COALESCE(NULLIF(p_user_name, ''), 'Buyer'), NULLIF(p_user_email, ''),
    p_shipping_phone, listing.price, 'Pending', 'Pending', p_shipping_address,
    NULLIF(p_shipping_city, ''), p_payment_method
  )
  RETURNING id INTO order_id;

  INSERT INTO public.order_items (
    order_id, product_id, seller_id, seller_order_status,
    quantity, price, product_name, product_image
  )
  VALUES (
    order_id, listing.id, listing.seller_id, 'pending', 1,
    listing.price, listing.title, COALESCE(listing.images ->> 0, '')
  );

  UPDATE public.products
  SET stock = stock - 1,
      status = CASE WHEN stock - 1 = 0 AND NOT is_auction THEN 'inactive' ELSE status END,
      updated_at = now()
  WHERE id = listing.id;

  IF cart_quantity IS NOT NULL THEN
    IF cart_quantity <= 1 THEN
      DELETE FROM public.cart WHERE user_id = p_user_id AND product_id = p_product_id;
    ELSE
      UPDATE public.cart
      SET qty = qty - 1
      WHERE user_id = p_user_id AND product_id = p_product_id;
    END IF;
  END IF;

  payment_status := CASE
    WHEN p_payment_method = 'cod' THEN 'pending'
    ELSE 'awaiting_manual_confirmation'
  END;
  INSERT INTO public.payment_records (
    order_id, user_id, payment_method, amount, status
  )
  VALUES (order_id, p_user_id, p_payment_method, listing.price, payment_status);

  RETURN order_id;
END
$$;

REVOKE ALL ON FUNCTION public.place_marketplace_buy_now_order(uuid, text, text, text, text, text, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_marketplace_buy_now_order(uuid, text, text, text, text, text, text, uuid)
  TO service_role;

NOTIFY pgrst, 'reload schema';
