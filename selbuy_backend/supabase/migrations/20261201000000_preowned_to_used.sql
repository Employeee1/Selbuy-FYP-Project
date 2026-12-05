-- Merge "Pre-owned" condition into "Used"
UPDATE public.products
SET condition = 'Used'
WHERE lower(trim(condition)) IN ('pre-owned', 'preowned');
