-- Data quality: for every date, how many times an upload changed it and when.
select
    data_date,
    count(*)                                                  as versions,
    min(created_at)                                           as first_loaded_at,
    max(created_at)                                           as last_changed_at,
    (array_agg(load_id order by load_id desc))[1]             as current_load_id,
    (array_agg(row_count order by load_id desc))[1]           as current_rows
from {{ source('raw', 'date_versions') }}
where kind = 'sends'
group by 1
