CREATE TABLE subprocessor_publications (
    publication_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    version varchar(40) NOT NULL UNIQUE,
    terms_text text NOT NULL,
    published_by uuid,
    published_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO subprocessor_publications (version, terms_text) VALUES ('2026-12-26', $list$Google Cloud EMEA Limited | Applikationsdrift och loggning | Primär drift i Frankfurt, Tyskland
Databricks, Inc. (Neon) | PostgreSQL-databas och lagring | Primär databasregion i Frankfurt, Tyskland
Sendinblue SAS (Brevo) | Fakturamejl och bilagor | Lagring i Frankrike, Tyskland och Belgien

Leverantörerna kan anlita egna underbiträden. Support och annan behandling kan ske utanför EU/EES.
Information om leverantörer, behandlingsplatser och skydd vid överföring finns i följande underlag.

Google Cloud
https://cloud.google.com/terms/data-processing-addendum
https://cloud.google.com/terms/subprocessors

Neon
https://neon.com/platform-terms
https://www.databricks.com/legal/databricks-subprocessors

Brevo
https://help.brevo.com/hc/en-us/articles/360001005510-Data-storage-location
https://help.brevo.com/hc/en-us/articles/15403782599570-Where-can-I-find-the-Data-Processing-Agreement-DPA

Kontakta info@potatisblomman.se för uppgifter om underbiträden, kontaktvägar och överföringsskydd.$list$);

ALTER TABLE processing_agreement_acceptances
    ADD COLUMN subprocessor_version varchar(40) REFERENCES subprocessor_publications (version);
