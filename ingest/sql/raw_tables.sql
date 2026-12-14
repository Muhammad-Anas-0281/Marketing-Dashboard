-- Created/updated by the pipeline on every run (idempotent).

-- One row per send, per version of its date. A date gets a new version only when an
-- upload changes that date's rows; dbt reads the latest version of every date.
CREATE TABLE IF NOT EXISTS raw.email_sends (
  load_id        bigint      NOT NULL,          -- ops.ingestion_log.id of the upload
  row_num        integer     NOT NULL,          -- row position in the uploaded file
  send_date      date        NOT NULL,
  client         text,
  campaign_name  text        NOT NULL,
  domain         text,
  segment        text,
  send_time      time,
  sender         text,
  subject_line   text,
  sent           integer,
  opens          integer,
  clicks         integer,
  unsubs         integer,
  bounces        integer,
  abuses         integer,
  hour           integer,                        -- the sheet's own Hour column
  source_file    text        NOT NULL,
  loaded_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (load_id, row_num)
);
CREATE INDEX IF NOT EXISTS ix_es_date_load ON raw.email_sends (send_date, load_id);

-- Future: revenue per campaign and day (same versioning as sends).
CREATE TABLE IF NOT EXISTS raw.revenue (
  load_id        bigint        NOT NULL,
  row_num        integer       NOT NULL,
  campaign_name  text          NOT NULL,
  revenue_date   date          NOT NULL,
  revenue        numeric(14,2),
  orders         integer,
  cost           numeric(14,2),
  currency       text          DEFAULT 'INR',
  source_file    text          NOT NULL,
  loaded_at      timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (load_id, row_num)
);
CREATE INDEX IF NOT EXISTS ix_rev_date_load ON raw.revenue (revenue_date, load_id);

-- Version register: which upload last changed each date, with a content fingerprint.
CREATE TABLE IF NOT EXISTS raw.date_versions (
  kind          text        NOT NULL,           -- sends | revenue
  data_date     date        NOT NULL,
  load_id       bigint      NOT NULL,
  content_hash  text        NOT NULL,
  row_count     integer     NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, data_date, load_id)
);

-- One row per file processed.
CREATE TABLE IF NOT EXISTS ops.ingestion_log (
  id             bigserial PRIMARY KEY,
  file_name      text        NOT NULL,
  file_hash      text        NOT NULL,
  file_type      text        NOT NULL,          -- sends | revenue
  status         text        NOT NULL,          -- running | success | partial | failed | skipped
  error          text,
  started_at     timestamptz NOT NULL DEFAULT now(),
  finished_at    timestamptz
);
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS rows_total     integer;  -- non-blank rows in the file
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS rows_valid     integer;  -- rows that passed validation
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS rows_rejected  integer;  -- rows with errors (see errors file)
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS rows_skipped   integer;  -- rows without numbers yet
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS rows_stored    integer;  -- rows written (changed dates only)
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS dates_in_file  integer;
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS dates_changed  integer;
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS min_date       date;
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS max_date       date;
ALTER TABLE ops.ingestion_log ADD COLUMN IF NOT EXISTS errors_file    text;
CREATE UNIQUE INDEX IF NOT EXISTS ux_log_hash_ok
  ON ops.ingestion_log (file_hash) WHERE status IN ('success','partial');
