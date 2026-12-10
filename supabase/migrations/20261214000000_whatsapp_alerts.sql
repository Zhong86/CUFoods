-- Order alerts move from web push to WhatsApp (sent by the app through our WA harness).
-- The database keeps calling the app on every order change (private.notify_order_change,
-- unchanged); the app's endpoint is now /api/notify, and browsers no longer subscribe.

-- the call goes to the new endpoint (when a URL was set up)
update private.push_webhook
set url = regexp_replace(url, '/api/push/?$', '/api/notify');

drop function public.save_push_subscription(text, text, text);
drop function public.forget_push_subscription(text);
drop table public.push_subscriptions;
