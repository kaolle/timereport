ALTER TABLE issued_invoices ADD COLUMN invoice_kind text NOT NULL DEFAULT 'TIME'
    CHECK (invoice_kind IN ('TIME', 'AMOUNT'));
ALTER TABLE issued_invoices DROP CONSTRAINT issued_invoices_customer_period_unique;
CREATE UNIQUE INDEX issued_invoices_time_customer_period_unique
    ON issued_invoices(account_id, customer_id, period_month) WHERE invoice_kind = 'TIME';
ALTER TABLE issued_invoices ADD COLUMN request_id uuid;
CREATE UNIQUE INDEX issued_invoices_request_unique ON issued_invoices(account_id, request_id) WHERE request_id IS NOT NULL;
