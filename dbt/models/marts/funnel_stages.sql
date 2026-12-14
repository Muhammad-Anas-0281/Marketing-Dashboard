-- Long format for the funnel chart, with the same filter columns as fct_email_sends.
select
    f.send_date, f.client, f.campaign_name, f.domain, f.segment, f.sender, f.subject_line,
    v.stage_order, v.stage, v.value
from {{ ref('fct_email_sends') }} f
cross join lateral (values
    (1, '1 Sent', f.sent),
    (2, '2 Delivered', f.delivered),
    (3, '3 Opened', f.opens),
    (4, '4 Clicked', f.clicks)
) as v(stage_order, stage, value)
