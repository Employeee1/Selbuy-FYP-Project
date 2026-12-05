-- 017: COD orders are marked paid when delivered
--  * Cash on delivery is collected when the order is handed over, so when every
--    item of an order is Delivered, its COD payment becomes 'paid'
--    (payment_records.status and orders.payment_status).
--  * Bank transfer payments are NOT touched; they still need manual confirmation.
--  * Backfills COD orders that were already Delivered before this migration.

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
  -- 017: cash on delivery is collected at delivery, so once the whole order is
  -- Delivered its COD payment is marked paid (payment record + order).
  IF aggregate_status = 'Delivered' AND (
       EXISTS (SELECT 1 FROM payment_records WHERE order_id=p_order_id AND payment_method='cod')
       OR EXISTS (SELECT 1 FROM orders WHERE id=p_order_id AND lower(coalesce(payment_method,''))='cod')
     ) THEN
    UPDATE payment_records SET status='paid', updated_at=now()
      WHERE order_id=p_order_id AND payment_method='cod' AND status='pending';
    UPDATE orders SET payment_status='Paid', updated_at=now()
      WHERE id=p_order_id AND lower(coalesce(payment_status,'pending'))='pending';
  END IF;
  INSERT INTO order_timeline(order_id,status,note) VALUES(p_order_id,aggregate_status,
    CASE WHEN p_status='rejected' THEN 'Seller rejected order: '||left(btrim(p_rejection_reason),1000) ELSE 'Seller updated fulfillment status' END);
  RETURN p_order_id;
END $function$;

REVOKE ALL ON FUNCTION public.update_seller_order_status(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_seller_order_status(uuid, uuid, text, text) TO service_role;

-- Backfill: COD orders already delivered
UPDATE public.payment_records pr
SET status = 'paid', updated_at = now()
FROM public.orders o
WHERE pr.order_id = o.id
  AND o.status = 'Delivered'
  AND pr.payment_method = 'cod'
  AND pr.status = 'pending';

UPDATE public.orders o
SET payment_status = 'Paid', updated_at = now()
WHERE o.status = 'Delivered'
  AND lower(coalesce(o.payment_status, 'pending')) = 'pending'
  AND (
    lower(coalesce(o.payment_method, '')) = 'cod'
    OR EXISTS (SELECT 1 FROM public.payment_records pr WHERE pr.order_id = o.id AND pr.payment_method = 'cod')
  );
