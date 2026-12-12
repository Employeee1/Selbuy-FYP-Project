-- 019: more conditions for individual sellers
--  * Individual sellers can now grade a used item as "like-new" (almost new),
--    "used" or "fair" (well used). Business sellers still list "new" only.
--  * The bid function only accepted 'used' listings; it now accepts all three
--    used grades. Otherwise unchanged from 004.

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
     OR lower(COALESCE(listing.condition, '')) NOT IN ('like-new', 'used', 'fair')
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
