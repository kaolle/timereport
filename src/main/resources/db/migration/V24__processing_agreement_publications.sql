CREATE TABLE processing_agreement_publications (
    publication_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    version varchar(40) NOT NULL UNIQUE,
    digest varchar(64) NOT NULL,
    terms_text text NOT NULL,
    published_by uuid NOT NULL,
    published_at timestamptz NOT NULL DEFAULT now()
);
