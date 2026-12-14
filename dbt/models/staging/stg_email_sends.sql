-- The current state of every send: for each date, only the rows of the most recent
-- upload that changed that date. Re-uploads therefore replace numbers, never add up.
with latest as (
    select data_date, max(load_id) as load_id
    from {{ source('raw', 'date_versions') }}
    where kind = 'sends'
    group by 1
)
select
    s.load_id,
    s.row_num,
    s.send_date,
    coalesce(s.client, 'Unknown')                          as client,
    s.campaign_name,
    coalesce(s.domain, 'Unknown')                          as domain,
    coalesce(s.segment, 'Unknown')                         as segment,
    s.send_time,
    coalesce(extract(hour from s.send_time)::int, s.hour)  as send_hour,
    coalesce(s.sender, 'Unknown')                          as sender,
    coalesce(substring(s.sender from '<([^>]+)>'), s.sender, 'Unknown') as sender_address,
    coalesce(s.subject_line, '(no subject)')               as subject_line,
    s.sent,
    greatest(s.sent - s.bounces, 0)                        as delivered,
    s.opens,
    s.clicks,
    s.unsubs,
    s.bounces,
    s.abuses,
    md5(concat_ws('|', s.send_date, s.client, s.campaign_name, s.domain, s.segment,
                  s.sender, s.subject_line, s.send_time))  as send_key,
    s.source_file,
    s.loaded_at
from {{ source('raw', 'email_sends') }} s
join latest l
  on l.data_date = s.send_date
 and l.load_id = s.load_id
