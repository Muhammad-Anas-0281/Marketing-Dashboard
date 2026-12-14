{{ config(schema='staging', materialized='view') }}
-- FUTURE (REVENUE_ENABLED=true): latest version of every revenue date.
with latest as (
    select data_date, max(load_id) as load_id
    from {{ source('raw', 'date_versions') }}
    where kind = 'revenue'
    group by 1
)
select r.campaign_name, r.revenue_date, r.revenue, r.orders, r.cost, r.currency
from {{ source('raw', 'revenue') }} r
join latest l on l.data_date = r.revenue_date and l.load_id = r.load_id
