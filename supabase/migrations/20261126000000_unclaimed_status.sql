-- Kept in its own migration: a new enum value can't be used in the transaction that adds it.
-- "unclaimed": the order was ready but the student never picked it up / received it.
alter type public.order_status add value if not exists 'unclaimed';
