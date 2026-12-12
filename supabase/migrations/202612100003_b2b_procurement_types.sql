-- Expand public.b2b_requests.request_type to support B2B Bulk Drafts, Recurring Supply Schedules, and Inventory Planning
ALTER TABLE public.b2b_requests
  DROP CONSTRAINT IF EXISTS b2b_requests_request_type_check;

ALTER TABLE public.b2b_requests
  ADD CONSTRAINT b2b_requests_request_type_check
  CHECK (request_type IN (
    'rfq',
    'sample',
    'private_label',
    'custom_manufacturing',
    'partner_intro',
    'export_partnership',
    'bulk_draft',
    'recurring_schedule',
    'inventory_plan'
  ));

NOTIFY pgrst, 'reload schema';
