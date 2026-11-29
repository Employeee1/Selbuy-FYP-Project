-- Persistent, recipient-scoped marketplace notifications and seller rejection support.
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
  notification_type text NOT NULL,
  related_order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
  ON public.notifications (user_id, is_read) WHERE NOT is_read;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notifications_read_own ON public.notifications;
CREATE POLICY notifications_read_own ON public.notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid());
REVOKE ALL ON public.notifications FROM anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS rejection_reason text;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_seller_order_status_check;
ALTER TABLE public.order_items ADD CONSTRAINT order_items_seller_order_status_check
  CHECK (seller_order_status IN ('pending', 'processing', 'shipped', 'delivered', 'cancelled', 'rejected', 'returned'));

CREATE OR REPLACE FUNCTION public.notify_marketplace_order_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  buyer_name text;
  seller_id uuid;
  recipient_id uuid;
  new_status text;
BEGIN
  IF TG_TABLE_NAME = 'orders' AND TG_OP = 'INSERT' THEN
    SELECT name INTO buyer_name FROM users WHERE id = NEW.buyer_id;
    IF NEW.buyer_id IS NOT NULL THEN
      INSERT INTO notifications(user_id,title,message,notification_type,related_order_id)
      VALUES (NEW.buyer_id,'Order placed','Your order has been received and is awaiting seller confirmation.','order_placed',NEW.id);
    END IF;
    INSERT INTO notifications(user_id,title,message,notification_type,related_order_id)
      SELECT id,'New marketplace order',format('Order %s was placed by %s.', left(NEW.id::text,8), coalesce(buyer_name,'a buyer')),'new_order',NEW.id
      FROM users WHERE lower(role)='admin' AND status='active';
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'orders' AND TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.buyer_id IS NOT NULL THEN
      INSERT INTO notifications(user_id,title,message,notification_type,related_order_id)
      VALUES (NEW.buyer_id,'Order status updated',format('Your order is now %s.', NEW.status),'order_status',NEW.id);
    END IF;
    INSERT INTO notifications(user_id,title,message,notification_type,related_order_id)
      SELECT id,'Order status changed',format('Order %s is now %s.',left(NEW.id::text,8),NEW.status),'order_status',NEW.id
      FROM users WHERE lower(role)='admin' AND status='active';
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'order_items' AND TG_OP = 'INSERT' THEN
    SELECT name INTO buyer_name FROM users WHERE id=(SELECT buyer_id FROM orders WHERE id=NEW.order_id);
    -- Use the item snapshot when available; resolve from the listing for
    -- legacy orders whose order_items.seller_id was not populated.
    SELECT coalesce(NEW.seller_id, product.seller_id) INTO seller_id
      FROM products AS product WHERE product.id=NEW.product_id;
    IF seller_id IS NOT NULL THEN
      INSERT INTO notifications(user_id,title,message,notification_type,related_order_id)
      VALUES (seller_id,'Your product was sold',format('%s purchased %s (quantity %s).',coalesce(buyer_name,'A buyer'),coalesce(NEW.product_name,'your product'),NEW.quantity),'seller_new_order',NEW.order_id);
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'order_items' AND TG_OP = 'UPDATE' AND NEW.seller_order_status IS DISTINCT FROM OLD.seller_order_status THEN
    SELECT buyer_id INTO recipient_id FROM orders WHERE id=NEW.order_id;
    new_status := NEW.seller_order_status;
    IF recipient_id IS NOT NULL THEN
      INSERT INTO notifications(user_id,title,message,notification_type,related_order_id)
      VALUES (recipient_id,'Seller updated your order',format('%s is now %s.%s',coalesce(NEW.product_name,'Your item'),new_status,CASE WHEN new_status='rejected' THEN ' Reason: '||coalesce(NEW.rejection_reason,'Not provided') ELSE '' END),'order_item_status',NEW.order_id);
    END IF;
    INSERT INTO notifications(user_id,title,message,notification_type,related_order_id)
      SELECT id,'Seller order update',format('Order %s item changed to %s.',left(NEW.order_id::text,8),new_status),'seller_order_status',NEW.order_id
      FROM users WHERE lower(role)='admin' AND status='active';
    RETURN NEW;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS notifications_order_created ON public.orders;
CREATE TRIGGER notifications_order_created AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_order_change();
DROP TRIGGER IF EXISTS notifications_order_status ON public.orders;
CREATE TRIGGER notifications_order_status AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_order_change();
DROP TRIGGER IF EXISTS notifications_seller_order_created ON public.order_items;
CREATE TRIGGER notifications_seller_order_created AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_order_change();
DROP TRIGGER IF EXISTS notifications_seller_order_status ON public.order_items;
CREATE TRIGGER notifications_seller_order_status AFTER UPDATE OF seller_order_status ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_order_change();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='notifications') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='order_items') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_items;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.update_seller_order_status(
  p_order_id uuid,
  p_seller_id uuid,
  p_status text,
  p_rejection_reason text DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE aggregate_status text;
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
END $$;
REVOKE ALL ON FUNCTION public.update_seller_order_status(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_seller_order_status(uuid,uuid,text,text) TO service_role;
