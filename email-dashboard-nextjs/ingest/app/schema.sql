-- Applied by the ingest service at every start (idempotent).

-- One row per upload attempt: the permanent record of what was uploaded and what happened.
CREATE TABLE IF NOT EXISTS ops.uploads (
    id             bigserial PRIMARY KEY,
    file_name      text        NOT NULL,          -- name as uploaded
    stored_path    text,                          -- archived copy (relative to UPLOAD_DIR)
    file_hash      text        NOT NULL,          -- sha256 of the file
    file_size      bigint,
    tab_name       text,                          -- Excel tab that was read
    status         text        NOT NULL CHECK (status IN ('processing','success','partial','skipped','failed')),
    message        text,
    rows_total     int, rows_valid int, rows_rejected int, rows_skipped int, rows_stored int,
    dates_in_file  int, dates_changed int, min_date date, max_date date,
    duplicate_of   bigint REFERENCES ops.uploads (id),
    uploaded_by    text,
    started_at     timestamptz NOT NULL DEFAULT now(),
    finished_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uploads_loaded_hash ON ops.uploads (file_hash) WHERE status IN ('success','partial');

-- Every version of every send row. A date gets a new version when an upload changes it.
CREATE TABLE IF NOT EXISTS raw.email_sends (
    upload_id     bigint   NOT NULL REFERENCES ops.uploads (id),
    row_num       int      NOT NULL,              -- row number in the sheet
    send_date     date     NOT NULL,
    client        text,
    campaign_name text     NOT NULL,
    domain        text,
    segment       text,
    send_time     time,
    sender        text,
    subject_line  text,
    sent          integer  NOT NULL CHECK (sent >= 0),
    opens         integer  NOT NULL DEFAULT 0 CHECK (opens >= 0),
    clicks        integer  NOT NULL DEFAULT 0 CHECK (clicks >= 0),
    unsubs        integer  NOT NULL DEFAULT 0 CHECK (unsubs >= 0),
    bounces       integer  NOT NULL DEFAULT 0 CHECK (bounces >= 0),
    abuses        integer  NOT NULL DEFAULT 0 CHECK (abuses >= 0),
    hour          smallint,
    PRIMARY KEY (upload_id, row_num)
);
CREATE INDEX IF NOT EXISTS email_sends_date_upload ON raw.email_sends (send_date, upload_id);

-- Which upload last changed each date, with a fingerprint of that date's rows.
CREATE TABLE IF NOT EXISTS raw.date_versions (
    data_date    date        NOT NULL,
    upload_id    bigint      NOT NULL REFERENCES ops.uploads (id),
    content_hash text        NOT NULL,
    row_count    int         NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (data_date, upload_id)
);

-- Rows that could not be loaded, with the reason and the values as they were in the sheet.
CREATE TABLE IF NOT EXISTS ops.rejected_rows (
    upload_id bigint NOT NULL REFERENCES ops.uploads (id) ON DELETE CASCADE,
    row_num   int    NOT NULL,
    error     text   NOT NULL,
    data      jsonb  NOT NULL,
    PRIMARY KEY (upload_id, row_num)
);

-- The current state of every send: for each date, only the rows of the latest upload that
-- changed it. Re-uploads therefore replace numbers and never add up.
CREATE OR REPLACE VIEW marts.email_sends AS
WITH latest AS (
    SELECT data_date, max(upload_id) AS upload_id FROM raw.date_versions GROUP BY data_date
)
SELECT
    s.upload_id,
    s.row_num,
    s.send_date,
    coalesce(s.client, 'Unknown')                          AS client,
    s.campaign_name,
    coalesce(s.domain, 'Unknown')                          AS domain,
    coalesce(s.segment, 'Unknown')                         AS segment,
    -- The sheet stores 0:00:00 in Time (and 0 in Hour) for rows whose time was not filled in, so an
    -- exact 0:00:00 counts as "no time". Real times keep their value (e.g. 00:20 is still hour 0).
    -- Only this view interprets it; raw.email_sends keeps the sheet's values.
    nullif(s.send_time, time '00:00:00')                   AS send_time,
    CASE WHEN s.send_time = time '00:00:00' AND coalesce(s.hour, 0) = 0 THEN NULL
         ELSE coalesce(extract(hour FROM nullif(s.send_time, time '00:00:00'))::int, s.hour)
    END                                                    AS send_hour,
    extract(isodow FROM s.send_date)::int                  AS weekday,   -- 1 = Monday
    coalesce(s.sender, 'Unknown')                          AS sender,
    coalesce(s.subject_line, '(no subject)')               AS subject_line,
    s.sent,
    greatest(s.sent - s.bounces, 0)                        AS delivered,
    s.opens, s.clicks, s.unsubs, s.bounces, s.abuses
FROM raw.email_sends s
JOIN latest l ON l.data_date = s.send_date AND l.upload_id = s.upload_id;

-- For every date: how many uploads changed it, when, and which upload is current.
CREATE OR REPLACE VIEW marts.date_status AS
SELECT
    data_date,
    count(*)                                         AS versions,
    min(created_at)                                  AS first_loaded_at,
    max(created_at)                                  AS last_changed_at,
    (array_agg(upload_id ORDER BY upload_id DESC))[1] AS current_upload_id,
    (array_agg(row_count ORDER BY upload_id DESC))[1] AS current_rows
FROM raw.date_versions
GROUP BY data_date;

GRANT SELECT ON ALL TABLES IN SCHEMA ops, marts TO web_ro;
