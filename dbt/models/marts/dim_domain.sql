select
    domain,
    min(send_date)                    as first_send_date,
    max(send_date)                    as last_send_date,
    count(*)                          as total_sends,
    count(distinct campaign_name)     as campaigns_sent,
    count(distinct sender_address)    as sender_addresses,
    sum(sent)                         as total_sent
from {{ ref('stg_email_sends') }}
group by 1
