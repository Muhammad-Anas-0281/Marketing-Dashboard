select
    campaign_name,
    string_agg(distinct client, ', ' order by client)  as clients,
    min(send_date)                                      as first_send_date,
    max(send_date)                                      as last_send_date,
    count(*)                                            as total_sends,
    count(distinct domain)                              as domains_used,
    sum(sent)                                           as total_sent
from {{ ref('stg_email_sends') }}
group by 1
