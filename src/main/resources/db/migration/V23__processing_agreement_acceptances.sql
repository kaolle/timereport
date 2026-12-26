CREATE TABLE processing_agreement_acceptances (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts (id),
    version varchar(40) NOT NULL,
    digest varchar(64) NOT NULL,
    terms_text text NOT NULL,
    company_name varchar(200) NOT NULL,
    organization_number varchar(40) NOT NULL,
    representative_name varchar(150) NOT NULL,
    account_email text NOT NULL,
    accepted_at timestamptz NOT NULL,
    UNIQUE (account_id, version, digest)
);
