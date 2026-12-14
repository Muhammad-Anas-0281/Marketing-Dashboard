-- FUTURE (REVENUE_ENABLED=true): email results and revenue per campaign and day.
with s as (
    select campaign_name, send_date as date,
           sum(sent) sent, sum(delivered) delivered, sum(opens) opens, sum(clicks) clicks,
           sum(unsubs) unsubs, sum(bounces) bounces, sum(abuses) abuses
    from {{ ref('fct_email_sends') }}
    group by 1, 2
),
r as (
    select campaign_name, revenue_date as date,
           sum(revenue) revenue, sum(orders) orders, sum(cost) cost
    from {{ ref('stg_revenue') }}
    group by 1, 2
)
select
    coalesce(s.campaign_name, r.campaign_name) as campaign_name,
    coalesce(s.date, r.date)                   as date,
    coalesce(s.sent, 0) sent, coalesce(s.delivered, 0) delivered,
    coalesce(s.opens, 0) opens, coalesce(s.clicks, 0) clicks,
    coalesce(s.unsubs, 0) unsubs, coalesce(s.bounces, 0) bounces, coalesce(s.abuses, 0) abuses,
    coalesce(r.revenue, 0) revenue, coalesce(r.orders, 0) orders, r.cost
from s
full outer join r on r.campaign_name = s.campaign_name and r.date = s.date
where coalesce(s.campaign_name, r.campaign_name) in (select campaign_name from {{ ref('dim_campaign') }})
