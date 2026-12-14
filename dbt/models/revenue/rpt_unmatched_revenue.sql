-- FUTURE (REVENUE_ENABLED=true): revenue rows whose campaign name matches no email campaign.
select r.*
from {{ ref('stg_revenue') }} r
left join {{ ref('dim_campaign') }} c using (campaign_name)
where c.campaign_name is null
