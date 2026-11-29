CREATE TABLE IF NOT EXISTS public.rbac_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  label text NOT NULL,
  route text,
  sidebar_group text,
  icon text,
  sort_order integer NOT NULL DEFAULT 100,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rbac_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  label text NOT NULL,
  sort_order integer NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role text NOT NULL,
  page_id uuid NOT NULL REFERENCES public.rbac_pages(id) ON DELETE CASCADE,
  action_id uuid NOT NULL REFERENCES public.rbac_actions(id) ON DELETE CASCADE,
  allowed boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role, page_id, action_id)
);

CREATE TABLE IF NOT EXISTS public.user_permissions (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES public.rbac_pages(id) ON DELETE CASCADE,
  action_id uuid NOT NULL REFERENCES public.rbac_actions(id) ON DELETE CASCADE,
  allowed boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, page_id, action_id)
);

INSERT INTO public.rbac_actions (key, label, sort_order) VALUES
  ('view','View',10),
  ('add','Create',20),
  ('edit','Edit',30),
  ('delete','Delete',40),
  ('manage','Manage',50)
ON CONFLICT (key) DO UPDATE SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order;

INSERT INTO public.rbac_pages (key,label,route,sidebar_group,sort_order) VALUES
  ('dashboard','Dashboard','/Dashboard','Main',10),
  ('board','Task Board','/board','Operations',15),
  ('users','User Management','/admin/users-managements','Administration',20),
  ('products','Products','/seller/products','Commerce',30),
  ('orders','Orders','/seller/orders','Commerce',40),
  ('bidding','Bidding','/seller/bidding','Commerce',50),
  ('analytics','Analytics','/seller/analytics','Reports',60),
  ('earnings','Earnings','/seller/earnings','Reports',70),
  ('payments','Payments','/admin/payments','Finance',80),
  ('wallet','Wallet','/buyer/wallet','Buyer',90),
  ('marketplace','Marketplace','/buyer/browse','Buyer',100),
  ('wishlist','Wishlist','/buyer/wishlist','Buyer',110),
  ('profile','Profile','/profile','Account',120),
  ('reports','Reports','/admin/reports','Administration',130),
  ('settings','Settings','/seller/settings','Account',140),
  ('site_settings','Site Settings','/admin/settings','Administration',150),
  ('notifications','Notifications','/admin/notifications','Administration',160)
ON CONFLICT (key) DO UPDATE SET
  label=EXCLUDED.label, route=EXCLUDED.route, sidebar_group=EXCLUDED.sidebar_group, sort_order=EXCLUDED.sort_order, active=true, updated_at=now();

INSERT INTO public.role_permissions (role,page_id,action_id,allowed)
SELECT role, page.id, action.id,
CASE
  WHEN role='admin' THEN true
  WHEN role='staff' AND page.key IN ('dashboard','board','users','products','orders','bidding','payments','analytics','reports','notifications','site_settings') AND action.key='view' THEN true
  WHEN role='staff' AND page.key='board' AND action.key IN ('edit','manage') THEN true
  WHEN role='seller' AND page.key IN ('dashboard','products','orders','bidding','analytics','earnings','profile','settings') AND action.key IN ('view','edit') THEN true
  WHEN role='seller' AND page.key='products' AND action.key IN ('add','delete') THEN true
  WHEN role='seller' AND page.key='earnings' AND action.key='view' THEN true
  WHEN role='individual_seller' AND page.key IN ('dashboard','products','orders','bidding','analytics','earnings','profile','settings') AND action.key IN ('view','edit') THEN true
  WHEN role='individual_seller' AND page.key='products' AND action.key='add' THEN true
  WHEN role='individual_seller' AND page.key='products' AND action.key='delete' THEN true
  WHEN role='business_seller' AND page.key IN ('dashboard','products','orders','bidding','analytics','earnings','profile','settings') AND action.key IN ('view','edit') THEN true
  WHEN role='business_seller' AND page.key='products' AND action.key='add' THEN true
  WHEN role='business_seller' AND page.key='products' AND action.key='delete' THEN true
  WHEN role='buyer' AND page.key IN ('dashboard','marketplace','wishlist','orders','bidding','wallet','profile','settings') AND action.key='view' THEN true
  WHEN role='buyer' AND page.key='profile' AND action.key='edit' THEN true
  WHEN role='buyer' AND page.key='bidding' AND action.key='add' THEN true
  WHEN role='buyer' AND page.key='marketplace' AND action.key='add' THEN true
  WHEN role='buyer' AND page.key='wishlist' AND action.key='add' THEN true
  WHEN role='buyer' AND page.key='orders' AND action.key='add' THEN true
  ELSE false
END
FROM (SELECT unnest(ARRAY['admin','staff','seller','buyer','individual_seller','business_seller']) AS role) roles
CROSS JOIN public.rbac_pages page
CROSS JOIN public.rbac_actions action
ON CONFLICT (role,page_id,action_id) DO UPDATE SET allowed=EXCLUDED.allowed, updated_at=now();

ALTER TABLE public.rbac_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rbac_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rbac_pages, public.rbac_actions, public.role_permissions, public.user_permissions FROM anon, authenticated;
GRANT ALL ON public.rbac_pages, public.rbac_actions, public.role_permissions, public.user_permissions TO service_role;
