with bounds as (
    select least(min(send_date), current_date) as d0 from {{ ref('stg_email_sends') }}
)
select
    d::date                                   as date,
    date_trunc('week', d)::date               as week_start,
    date_trunc('month', d)::date              as month_start,
    extract(quarter from d)::int              as quarter,
    extract(year from d)::int                 as year,
    to_char(d, 'Dy')                          as day_name,
    extract(isodow from d)::int               as day_of_week,
    extract(isodow from d) in (6, 7)          as is_weekend
from bounds, generate_series(bounds.d0, current_date + 30, interval '1 day') as d
