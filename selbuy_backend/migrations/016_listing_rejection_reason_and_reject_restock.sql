-- 016: FR-5 and FR-11 fixes
--  * FR-5  : admins reject a listing WITH a reason (stored on the product, shown to the seller)
--  * FR-11 : when a seller rejects an order, the reserved stock goes back to the product
--            (same rule cancel_marketplace_order already applies for buyer cancellations)

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS rejection_reason text;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_rejection_reason_length;
ALTER TABLE public.products ADD CONSTRAINT products_rejection_reason_length
  CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 1000);

CREATE OR REPLACE FUNCTION public.update_seller_order_status(p_order_id uuid, p_seller_id uuid, p_status text, p_rejection_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  aggregate_status text;
  rejected_item record;
BEGIN
  IF p_status NOT IN ('processing','shipped','delivered','rejected') THEN
    RAISE EXCEPTION 'Invalid seller order status';
  END IF;
  IF p_status='rejected' AND nullif(btrim(p_rejection_reason),'') IS NULL THEN
    RAISE EXCEPTION 'A rejection reason is required';
  END IF;
  PERFORM 1 FROM orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM order_items WHERE order_id=p_order_id AND seller_id=p_seller_id) THEN
    RAISE EXCEPTION 'Order not found for this seller';
  END IF;
  IF p_status='rejected' THEN
    IF EXISTS (SELECT 1 FROM order_items WHERE order_id=p_order_id AND seller_id=p_seller_id AND seller_order_status<>'pending') THEN
      RAISE EXCEPTION 'Only pending items can be rejected';
    END IF;
    -- FR-11: rejecting restores the stock that was taken when the order was placed
    FOR rejected_item IN
      SELECT product_id, quantity FROM order_items
      WHERE order_id=p_order_id AND seller_id=p_seller_id AND product_id IS NOT NULL
    LOOP
      UPDATE products
      SET stock = stock + rejected_item.quantity,
          status = CASE WHEN status = 'inactive' AND stock = 0 AND NOT is_auction THEN 'active' ELSE status END,
          updated_at = now()
      WHERE id = rejected_item.product_id;
    END LOOP;
    UPDATE order_items SET seller_order_status='rejected', rejection_reason=left(btrim(p_rejection_reason),1000)
      WHERE order_id=p_order_id AND seller_id=p_seller_id;
  ELSE
    IF EXISTS (SELECT 1 FROM order_items WHERE order_id=p_order_id AND seller_id=p_seller_id AND seller_order_status NOT IN (CASE p_status WHEN 'processing' THEN 'pending' WHEN 'shipped' THEN 'processing' WHEN 'delivered' THEN 'shipped' END)) THEN
      RAISE EXCEPTION 'Seller order status transition is not allowed';
    END IF;
    UPDATE order_items SET seller_order_status=p_status WHERE order_id=p_order_id AND seller_id=p_seller_id;
  END IF;
  SELECT CASE
    WHEN bool_and(seller_order_status='delivered') THEN 'Delivered'
    WHEN bool_and(seller_order_status IN ('cancelled','rejected')) THEN 'Cancelled'
    WHEN bool_and(seller_order_status IN ('shipped','delivered')) THEN 'Shipped'
    WHEN bool_or(seller_order_status<>'pending') THEN 'Processing'
    ELSE 'Pending' END INTO aggregate_status FROM order_items WHERE order_id=p_order_id;
  UPDATE orders SET status=aggregate_status, updated_at=now() WHERE id=p_order_id;
  INSERT INTO order_timeline(order_id,status,note) VALUES(p_order_id,aggregate_status,
    CASE WHEN p_status='rejected' THEN 'Seller rejected order: '||left(btrim(p_rejection_reason),1000) ELSE 'Seller updated fulfillment status' END);
  RETURN p_order_id;
END $function$;
