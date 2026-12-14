{{ config(indexes=[
    {'columns': ['send_date']}, {'columns': ['campaign_name']}, {'columns': ['domain']}]) }}

-- One row per send (current numbers). The single dataset behind the Campaign view,
-- the Domain view, Overview and Timing: every rate is a SUM()/SUM() metric in Superset.
select
    s.send_key,
    s.load_id,
    s.row_num,
    s.send_date,
    s.client,
    s.campaign_name,
    s.domain,
    s.segment,
    s.sender,
    s.sender_address,
    s.subject_line,
    s.send_time,
    s.send_hour,
    lpad(s.send_hour::text, 2, '0')                    as hour_label,
    d.day_of_week || ' ' || d.day_name                 as weekday_label,
    d.day_name,
    d.day_of_week,
    d.is_weekend,
    d.week_start,
    d.month_start,
    s.sent,
    s.delivered,
    s.opens,
    s.clicks,
    s.unsubs,
    s.bounces,
    s.abuses,
    s.loaded_at
from {{ ref('stg_email_sends') }} s
join {{ ref('dim_date') }} d on d.date = s.send_date
