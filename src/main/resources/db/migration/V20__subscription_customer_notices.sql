CREATE TABLE subscription_customer_notices (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts(id),
    stripe_subscription_id text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('CANCELLATION', 'PAYMENT_PROBLEM', 'ENDED_UNPAID')),
    created_at timestamptz NOT NULL,
    FOREIGN KEY (account_id, stripe_subscription_id)
        REFERENCES subscription_agreements(account_id, stripe_subscription_id)
);
