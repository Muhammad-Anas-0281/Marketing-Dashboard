#!/usr/bin/env python3
"""Create or update everything the platform needs inside Superset, through its REST API.

  * the "Analytics" database connection (read-only user)
  * datasets + saved metrics (every rate is SUM()/SUM(), on Sent, as in the sheet)
  * all charts and the dashboard "Email Campaign Analytics" with the tabs
    Overview · Campaigns · Domains · Timing · Data quality, plus native filters
  * the role "Email Analytics Viewer" (give viewers: Gamma + this role)
  * alerts and scheduled reports - only when SMTP_HOST is set in .env

Run from the repository root after the first successful data load (stdlib only):
    set -a; source .env; set +a; python3 superset/bootstrap_superset.py
It is safe to run again at any time: existing objects are updated, not duplicated.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.cookiejar import CookieJar

BASE = os.getenv("SUPERSET_URL", "http://localhost:8088").rstrip("/")
DB_LABEL = "Analytics"
DASH_SLUG, DASH_TITLE = "email-analytics", "Email Campaign Analytics"
VIEWER_ROLE = "Email Analytics Viewer"
TZ = os.getenv("REPORT_TIMEZONE", "Asia/Kolkata")
THRESH = {"bounce": float(os.getenv("ALERT_BOUNCE_RATE", "0.02")),
          "abuse": float(os.getenv("ALERT_ABUSE_RATE", "0.001")),
          "unsub": float(os.getenv("ALERT_UNSUB_RATE", "0.005"))}


def rate(num, den="sent"):
    return f"SUM({num})::numeric / NULLIF(SUM({den}), 0)"


# name, SQL expression, d3 format, label shown in charts
METRICS = [
    ("sends", "COUNT(*)", ",d", "Sends"),
    ("campaigns", "COUNT(DISTINCT campaign_name)", ",d", "Campaigns"),
    ("domains", "COUNT(DISTINCT domain)", ",d", "Domains"),
    ("total_sent", "SUM(sent)", ",d", "Sent"),
    ("total_delivered", "SUM(delivered)", ",d", "Delivered"),
    ("total_opens", "SUM(opens)", ",d", "Opens"),
    ("total_clicks", "SUM(clicks)", ",d", "Clicks"),
    ("total_unsubs", "SUM(unsubs)", ",d", "Unsubs"),
    ("total_bounces", "SUM(bounces)", ",d", "Bounces"),
    ("total_abuses", "SUM(abuses)", ",d", "Abuses"),
    ("open_rate", rate("opens"), ".2%", "Open %"),
    ("click_rate", rate("clicks"), ".2%", "Click %"),
    ("ctor", rate("clicks", "opens"), ".2%", "Click-to-open %"),
    ("unsub_rate", rate("unsubs"), ".3%", "Unsub %"),
    ("bounce_rate", rate("bounces"), ".2%", "Bounce %"),
    ("abuse_rate", rate("abuses"), ".3%", "Abuse %"),
    ("delivery_rate", rate("delivered"), ".2%", "Delivery %"),
]
REVENUE_METRICS = [  # future, on marts.fct_campaign_daily
    ("total_sent", "SUM(sent)", ",d", "Sent"), ("total_clicks", "SUM(clicks)", ",d", "Clicks"),
    ("total_revenue", "SUM(revenue)", ",.0f", "Revenue"), ("total_orders", "SUM(orders)", ",d", "Orders"),
    ("revenue_per_click", "SUM(revenue) / NULLIF(SUM(clicks), 0)", ",.2f", "Revenue / click"),
    ("revenue_per_email", "SUM(revenue) / NULLIF(SUM(delivered), 0)", ",.3f", "Revenue / email"),
    ("rpm", "1000 * SUM(revenue) / NULLIF(SUM(delivered), 0)", ",.2f", "Revenue / 1,000 emails"),
    ("conversion_rate", "SUM(orders)::numeric / NULLIF(SUM(clicks), 0)", ".2%", "Conversion %"),
    ("aov", "SUM(revenue) / NULLIF(SUM(orders), 0)", ",.2f", "Avg order value"),
    ("roi", "(SUM(revenue) - SUM(cost)) / NULLIF(SUM(cost), 0)", ".1%", "ROI"),
]


COLUMN_LABELS = {
    "send_date": "Date", "client": "Client", "campaign_name": "Campaign", "domain": "Domain",
    "segment": "Segment", "sender": "Sender", "sender_address": "Sender address", "subject_line": "Subject line",
    "send_time": "Time", "send_hour": "Hour", "hour_label": "Hour", "weekday_label": "Weekday",
    "day_name": "Day", "week_start": "Week", "month_start": "Month", "is_weekend": "Weekend",
    "sent": "Sent", "delivered": "Delivered", "opens": "Opens", "clicks": "Clicks", "unsubs": "Unsubs",
    "bounces": "Bounces", "abuses": "Abuses", "stage": "Stage", "value": "Emails",
    # ops.ingestion_log / rpt_date_versions
    "id": "Upload #", "started_at": "Started", "finished_at": "Finished", "file_name": "File",
    "status": "Status", "rows_total": "Rows in file", "rows_valid": "Valid rows", "rows_rejected": "Rejected rows",
    "rows_skipped": "Unfinished rows", "rows_stored": "Rows stored", "dates_in_file": "Dates in file",
    "dates_changed": "Dates changed", "min_date": "First date", "max_date": "Last date",
    "errors_file": "Errors file", "error": "Error", "data_date": "Date", "versions": "Times changed",
    "current_rows": "Rows", "last_changed_at": "Last changed", "first_loaded_at": "First loaded",
    "current_load_id": "Upload #", "clients": "Clients", "total_sends": "Sends", "total_sent": "Sent",
}


# ----------------------------------------------------------------------------- API
class Superset:
    def __init__(self):
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
        self.h = {}

    def call(self, method, path, body=None, ok=(200, 201)):
        req = urllib.request.Request(BASE + path, method=method, headers=dict(self.h),
                                     data=json.dumps(body).encode() if body is not None else None)
        if body is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with self.opener.open(req, timeout=120) as r:
                return json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:800]
            raise RuntimeError(f"{method} {path} -> {e.code}: {msg}") from e

    def login(self):
        tok = self.call("POST", "/api/v1/security/login", {
            "username": os.environ["SUPERSET_ADMIN_USER"], "password": os.environ["SUPERSET_ADMIN_PASSWORD"],
            "provider": "db", "refresh": True})["access_token"]
        self.h["Authorization"] = f"Bearer {tok}"
        self.h["X-CSRFToken"] = self.call("GET", "/api/v1/security/csrf_token/")["result"]
        self.h["Referer"] = BASE

    def find(self, resource, col, value, opr="eq"):
        q = urllib.parse.quote(json.dumps({"filters": [{"col": col, "opr": opr, "value": value}],
                                           "page_size": 100}))
        res = self.call("GET", f"/api/v1/{resource}/?q={q}")["result"]
        return res


# ------------------------------------------------------------------ data objects
def ensure_database(api):
    found = api.find("database", "database_name", DB_LABEL)
    if found:
        return found[0]["id"]
    uri = (f"postgresql+psycopg2://superset_ro:{urllib.parse.quote(os.environ['SUPERSET_RO_PASSWORD'], safe='')}"
           f"@db:5432/{os.environ.get('DB_NAME', 'analytics')}")
    db_id = api.call("POST", "/api/v1/database/", {
        "database_name": DB_LABEL, "sqlalchemy_uri": uri, "expose_in_sqllab": True,
        "allow_dml": False, "allow_run_async": False})["id"]
    print("database connection created")
    return db_id


def ensure_dataset(api, db_id, schema, table, metrics=(), dttm=None, required=True):
    found = [d for d in api.find("dataset", "table_name", table) if d.get("schema") == schema]
    if found:
        ds_id = found[0]["id"]
        api.call("PUT", f"/api/v1/dataset/{ds_id}/refresh")          # pick up new columns
    else:
        try:
            ds_id = api.call("POST", "/api/v1/dataset/", {"database": db_id, "schema": schema,
                                                          "table_name": table})["id"]
        except RuntimeError as e:
            if required:
                raise RuntimeError(f"{e}\nHint: run the pipeline once (make run) before this script.") from e
            return None
        print(f"dataset created: {schema}.{table}")
    cur = api.call("GET", f"/api/v1/dataset/{ds_id}")["result"]
    col_names = {c["column_name"] for c in cur["columns"]}
    existing = {m["metric_name"]: m for m in cur["metrics"]}
    out = []
    for name, expr, fmt, label in metrics:
        m = {"metric_name": name, "expression": expr, "d3format": fmt, "verbose_name": label}
        if name in existing:
            m["id"] = existing[name]["id"]
        out.append(m)
    names = {m["metric_name"] for m in out}
    # keep metrics added by hand in the UI, except ones named like a column (they break ORDER BY)
    out += [{k: v for k, v in m.items() if k in ("id", "metric_name", "expression", "d3format", "verbose_name")}
            for n, m in existing.items() if n not in names and n not in col_names]
    body = {"metrics": out, "columns": [
        {"id": c["id"], "column_name": c["column_name"], "type": c.get("type"),
         "is_dttm": c["column_name"] == dttm or bool(c.get("is_dttm")),
         "verbose_name": COLUMN_LABELS.get(c["column_name"], c.get("verbose_name"))}
        for c in cur["columns"]]}
    if dttm:
        body["main_dttm_col"] = dttm
    api.call("PUT", f"/api/v1/dataset/{ds_id}", body)
    return ds_id


# ----------------------------------------------------------------------- charts
TIME_FILTER = {"clause": "WHERE", "subject": "send_date", "operator": "TEMPORAL_RANGE",
               "comparator": "No filter", "expressionType": "SIMPLE"}


def big(metric, fmt="SMART_NUMBER", subheader=""):
    return {"viz_type": "big_number_total", "metric": metric, "adhoc_filters": [dict(TIME_FILTER)],
            "y_axis_format": fmt, "header_font_size": 0.4, "subheader_font_size": 0.15,
            "subheader": subheader}


def table(groupby, metrics, sort="total_sent", limit=1000, having=None):
    filters = [dict(TIME_FILTER)]
    if having:
        filters.append({"clause": "HAVING", "expressionType": "SQL", "sqlExpression": having})
    return {"viz_type": "table", "query_mode": "aggregate", "groupby": groupby, "metrics": metrics,
            "all_columns": [], "percent_metrics": [], "adhoc_filters": filters, "order_by_cols": [],
            "row_limit": limit, "server_page_length": 25, "order_desc": True, "timeseries_limit_metric": sort,
            "table_timestamp_format": "smart_date", "include_search": True, "show_cell_bars": True,
            "color_pn": True, "allow_rearrange_columns": True, "conditional_formatting": []}


def raw_table(columns, order_col, limit=100):
    return {"viz_type": "table", "query_mode": "raw", "all_columns": columns, "groupby": [], "metrics": [],
            "order_by_cols": [json.dumps([order_col, False])], "row_limit": limit, "server_page_length": 25,
            "adhoc_filters": [], "include_search": True, "table_timestamp_format": "%Y-%m-%d %H:%M"}


def timeseries(viz, metrics, fmt, groupby=(), grain="P1D"):
    return {"viz_type": viz, "x_axis": "send_date", "time_grain_sqla": grain, "metrics": metrics,
            "groupby": list(groupby), "adhoc_filters": [dict(TIME_FILTER)], "row_limit": 10000,
            "series_limit": 10 if groupby else 0, "series_limit_metric": "total_sent", "order_desc": True,
            "truncate_metric": True, "show_legend": True, "legendType": "scroll", "legendOrientation": "top",
            "rich_tooltip": True, "x_axis_time_format": "smart_date", "tooltipTimeFormat": "smart_date",
            "y_axis_format": fmt, "markerEnabled": True, "zoomable": True, "comparison_type": "values",
            "annotation_layers": []}


def bars(column, metric, fmt="SMART_NUMBER", limit=20, horizontal=False, by_x=False):
    return {"viz_type": "echarts_timeseries_bar", "x_axis": column, "metrics": [metric], "groupby": [],
            "adhoc_filters": [dict(TIME_FILTER)], "row_limit": limit,
            "x_axis_sort": column if by_x else metric, "x_axis_sort_asc": by_x,
            "orientation": "horizontal" if horizontal else "vertical", "y_axis_format": fmt,
            "show_value": True, "show_legend": False, "rich_tooltip": True}


def heatmap(metric):
    return {"viz_type": "heatmap_v2", "x_axis": "hour_label", "groupby": "weekday_label", "metric": metric,
            "adhoc_filters": [dict(TIME_FILTER), {"clause": "WHERE", "expressionType": "SQL",
                                                  "sqlExpression": "hour_label IS NOT NULL"}],
            "row_limit": 10000, "normalize_across": "heatmap", "legend_type": "continuous",
            "linear_color_scheme": "blue_white_yellow", "xscale_interval": -1, "yscale_interval": -1,
            "left_margin": "auto", "bottom_margin": "auto", "value_bounds": [None, None],
            "y_axis_format": ".2%", "show_legend": True, "show_percentage": False, "show_values": True,
            "sort_x_axis": "alpha_asc", "sort_y_axis": "alpha_asc"}


def funnel():
    return {"viz_type": "funnel", "groupby": ["stage"], "adhoc_filters": [dict(TIME_FILTER)],
            "metric": {"expressionType": "SQL", "sqlExpression": "SUM(value)", "label": "Emails"},
            "row_limit": 10, "sort_by_metric": True, "percent_calculation_type": "first_step",
            "show_labels": True, "show_legend": False, "label_type": "key_value_percent",
            "number_format": "SMART_NUMBER"}


SHEET_RATES = ["open_rate", "click_rate", "unsub_rate", "bounce_rate", "abuse_rate"]
OVER_THRESHOLD = (f"SUM(bounces)::numeric / NULLIF(SUM(sent),0) > {THRESH['bounce']} OR "
                  f"SUM(abuses)::numeric / NULLIF(SUM(sent),0) > {THRESH['abuse']} OR "
                  f"SUM(unsubs)::numeric / NULLIF(SUM(sent),0) > {THRESH['unsub']}")
HOURS_SINCE = {"expressionType": "SQL", "label": "Hours since last successful upload",
               "sqlExpression": "ROUND(EXTRACT(EPOCH FROM (now() - MAX(finished_at) "
                                "FILTER (WHERE status IN ('success','partial'))))/3600)"}


def chart_specs(ds):
    """key -> (title, dataset id, params). Keys are used by the layout below."""
    f, fn, log, ver = ds["fct"], ds["funnel"], ds["log"], ds["versions"]
    return {
        # Overview
        "ov_sends": ("Sends", f, big("sends", subheader="individual sends")),
        "ov_sent": ("Emails sent", f, big("total_sent")),
        "ov_open": ("Open %", f, big("open_rate", ".2%", "opens / sent")),
        "ov_click": ("Click %", f, big("click_rate", ".2%", "clicks / sent")),
        "ov_bounce": ("Bounce %", f, big("bounce_rate", ".2%", "bounces / sent")),
        "ov_abuse": ("Abuse %", f, big("abuse_rate", ".3%", "abuses / sent")),
        "ov_volume": ("Emails sent per day", f, timeseries("echarts_timeseries_bar", ["total_sent"], "SMART_NUMBER")),
        "ov_rates": ("Open % and Click % per day", f, timeseries("echarts_timeseries_line",
                                                                 ["open_rate", "click_rate"], ".2%")),
        "ov_funnel": ("Funnel: sent → delivered → opened → clicked", fn, funnel()),
        "ov_client": ("Emails sent by client", f, bars("client", "total_sent")),
        # Campaign-specific view
        "c_table": ("Campaign performance", f, table(
            ["campaign_name"], ["sends", "domains", "total_sent", "total_delivered", "total_opens", "open_rate",
                                "total_clicks", "click_rate", "ctor", "total_unsubs", "unsub_rate",
                                "total_bounces", "bounce_rate", "total_abuses", "abuse_rate"])),
        "c_trend": ("Click % per day by campaign (top 10 by volume)", f,
                    timeseries("echarts_timeseries_line", ["click_rate"], ".2%", groupby=["campaign_name"])),
        "c_open_trend": ("Open % per day by campaign (top 10 by volume)", f,
                         timeseries("echarts_timeseries_line", ["open_rate"], ".2%", groupby=["campaign_name"])),
        "c_domain": ("Campaign × domain", f, table(["campaign_name", "domain"],
                                                   ["sends", "total_sent"] + SHEET_RATES)),
        "c_segment": ("Campaign × segment", f, table(["campaign_name", "segment"],
                                                     ["sends", "total_sent", "open_rate", "click_rate", "unsub_rate"])),
        "c_subject": ("Subject lines by campaign", f, table(["campaign_name", "subject_line"],
                                                            ["sends", "total_sent", "open_rate", "click_rate", "ctor",
                                                             "unsub_rate"])),
        # Domain-specific view
        "d_table": ("Domain performance", f, table(
            ["domain"], ["sends", "campaigns", "total_sent", "total_delivered", "delivery_rate", "total_opens",
                         "open_rate", "total_clicks", "click_rate", "total_unsubs", "unsub_rate", "total_bounces",
                         "bounce_rate", "total_abuses", "abuse_rate"])),
        "d_alert": (f"Domains over a threshold (bounce > {THRESH['bounce']:.1%}, abuse > {THRESH['abuse']:.2%}, "
                    f"unsub > {THRESH['unsub']:.1%})", f,
                    table(["domain"], ["total_sent", "bounce_rate", "abuse_rate", "unsub_rate"],
                          having=OVER_THRESHOLD)),
        "d_health": ("Bounce %, Abuse % and Unsub % per day", f, timeseries(
            "echarts_timeseries_line", ["bounce_rate", "abuse_rate", "unsub_rate"], ".2%")),
        "d_open_trend": ("Open % per day by domain (top 10 by volume)", f,
                         timeseries("echarts_timeseries_line", ["open_rate"], ".2%", groupby=["domain"])),
        "d_volume": ("Emails sent by domain", f, bars("domain", "total_sent", horizontal=True, limit=25)),
        "d_campaign": ("Domain × campaign", f, table(["domain", "campaign_name"],
                                                     ["sends", "total_sent"] + SHEET_RATES)),
        "d_sender": ("Domain × sender", f, table(["domain", "sender"],
                                                 ["sends", "total_sent", "open_rate", "click_rate", "bounce_rate"])),
        # Timing
        "t_click": ("Click % by weekday and hour", f, heatmap("click_rate")),
        "t_open": ("Open % by weekday and hour", f, heatmap("open_rate")),
        "t_volume": ("Emails sent by hour of day", f, bars("hour_label", "total_sent", limit=24, by_x=True)),
        # Data quality (not affected by the dashboard filters)
        "q_hours": ("Hours since last successful upload", log, {
            "viz_type": "big_number_total", "metric": HOURS_SINCE, "adhoc_filters": [],
            "y_axis_format": ",d", "header_font_size": 0.4, "subheader_font_size": 0.15,
            "subheader": "alert if above 26"}),
        "q_uploads": ("Recent uploads", log, raw_table(
            ["id", "started_at", "file_name", "status", "rows_total", "rows_valid", "rows_rejected",
             "rows_skipped", "dates_in_file", "dates_changed", "min_date", "max_date", "errors_file", "error"],
            "id", 50)),
        "q_versions": ("Last change per date", ver, raw_table(
            ["data_date", "versions", "current_rows", "last_changed_at", "current_load_id"], "data_date", 400)),
    }


def md(text):
    return ("MARKDOWN", text)


LAYOUT = [  # tab title -> rows of (chart key, width, height); width units: 12 per row
    ("Overview", [
        [("ov_sends", 2, 24), ("ov_sent", 2, 24), ("ov_open", 2, 24), ("ov_click", 2, 24),
         ("ov_bounce", 2, 24), ("ov_abuse", 2, 24)],
        [("ov_volume", 6, 50), ("ov_rates", 6, 50)],
        [("ov_funnel", 6, 50), ("ov_client", 6, 50)],
    ]),
    ("Campaigns", [
        [md("### Campaign view\nEvery campaign with its numbers. Rates are calculated on **Sent**, like the "
            "sheet. Use the *Campaign* filter (left) or click a row to focus on one campaign: all charts "
            "below then show its domains, segments and subject lines. Opens are indicative (mail privacy "
            "features open emails automatically); clicks are the stronger signal.")],
        [("c_table", 12, 60)],
        [("c_trend", 6, 50), ("c_open_trend", 6, 50)],
        [("c_domain", 12, 50)],
        [("c_segment", 6, 50), ("c_subject", 6, 50)],
    ]),
    ("Domains", [
        [md("### Domain view\nEvery sending domain with its deliverability and engagement. Use the *Domain* "
            "filter or click a row to focus on one domain: the charts show the campaigns and senders sent "
            "through it. The threshold table lists domains that need attention.")],
        [("d_table", 12, 60)],
        [("d_alert", 6, 50), ("d_health", 6, 50)],
        [("d_open_trend", 6, 50), ("d_volume", 6, 50)],
        [("d_campaign", 6, 50), ("d_sender", 6, 50)],
    ]),
    ("Timing", [
        [("t_click", 6, 60), ("t_open", 6, 60)],
        [("t_volume", 12, 45)],
    ]),
    ("Data quality", [
        [md("### Data quality\nEvery upload of the sheet is listed here. **skipped** = identical to an "
            "earlier upload, **partial** = some rows were rejected (see `data/rejected/<file>.errors.csv`, "
            "fix them in the sheet and upload again). *Last change per date* shows which upload last "
            "changed each day's numbers. These charts ignore the dashboard filters.")],
        [("q_hours", 3, 30), ("q_uploads", 9, 60)],
        [("q_versions", 12, 50)],
    ]),
]
QUALITY_KEYS = ("q_hours", "q_uploads", "q_versions")


def ensure_charts(api, ds, dash_id):
    ids = {}
    for key, (title, ds_id, params) in chart_specs(ds).items():
        params = {**params, "datasource": f"{ds_id}__table"}
        body = {"slice_name": title, "viz_type": params["viz_type"], "datasource_id": ds_id,
                "datasource_type": "table", "params": json.dumps(params), "dashboards": [dash_id],
                "cache_timeout": None}
        found = [c for c in api.find("chart", "slice_name", title) if c["slice_name"] == title]
        if found:
            ids[key] = found[0]["id"]
            api.call("PUT", f"/api/v1/chart/{ids[key]}", body)
        else:
            ids[key] = api.call("POST", "/api/v1/chart/", body)["id"]
    print(f"charts ready: {len(ids)}")
    return ids


def position(ids, titles):
    tabs_id = "TABS-main"
    pos = {"DASHBOARD_VERSION_KEY": "v2",
           "ROOT_ID": {"type": "ROOT", "id": "ROOT_ID", "children": [tabs_id]},
           "HEADER_ID": {"id": "HEADER_ID", "type": "HEADER", "meta": {"text": DASH_TITLE}},
           tabs_id: {"type": "TABS", "id": tabs_id, "children": [], "parents": ["ROOT_ID"], "meta": {}}}
    tab_of = {}
    for ti, (tab_title, rows) in enumerate(LAYOUT):
        tid = f"TAB-{ti}"
        pos[tabs_id]["children"].append(tid)
        pos[tid] = {"type": "TAB", "id": tid, "children": [], "parents": ["ROOT_ID", tabs_id],
                    "meta": {"text": tab_title, "defaultText": "Tab title", "placeholder": "Tab title"}}
        for ri, row in enumerate(rows):
            rid = f"ROW-{ti}-{ri}"
            parents = ["ROOT_ID", tabs_id, tid, rid]
            pos[tid]["children"].append(rid)
            pos[rid] = {"type": "ROW", "id": rid, "children": [], "parents": parents[:-1],
                        "meta": {"background": "BACKGROUND_TRANSPARENT"}}
            for ci, item in enumerate(row):
                if item[0] == "MARKDOWN":
                    mid = f"MARKDOWN-{ti}-{ri}-{ci}"
                    pos[rid]["children"].append(mid)
                    pos[mid] = {"type": "MARKDOWN", "id": mid, "children": [], "parents": parents,
                                "meta": {"width": 12, "height": 18, "code": item[1]}}
                    continue
                key, width, height = item
                cid = f"CHART-{key}"
                tab_of[ids[key]] = tid
                pos[rid]["children"].append(cid)
                pos[cid] = {"type": "CHART", "id": cid, "children": [], "parents": parents,
                            "meta": {"chartId": ids[key], "width": width, "height": height,
                                     "sliceName": titles[key]}}
    return pos, tab_of


def native_filters(ds, ids):
    quality = [ids[k] for k in QUALITY_KEYS]
    in_scope = [i for k, i in ids.items() if k not in QUALITY_KEYS]
    scope = {"rootPath": ["ROOT_ID"], "excluded": quality}

    def flt(fid, name, column=None):
        base = {"id": f"NATIVE_FILTER-{fid}", "name": name, "type": "NATIVE_FILTER", "description": "",
                "scope": scope, "chartsInScope": in_scope, "tabsInScope": [], "cascadeParentIds": [],
                "defaultDataMask": {"extraFormData": {}, "filterState": {}, "ownState": {}}}
        if column is None:
            return {**base, "filterType": "filter_time", "targets": [{}], "controlValues": {},
                    "defaultDataMask": {"extraFormData": {"time_range": "No filter"},
                                        "filterState": {"value": "No filter"}, "ownState": {}}}
        return {**base, "filterType": "filter_select",
                "targets": [{"datasetId": ds["fct"], "column": {"name": column}}],
                "controlValues": {"enableEmptyFilter": False, "defaultToFirstItem": False,
                                  "multiSelect": True, "searchAllOptions": False, "inverseSelection": False}}

    return [flt("date", "Date range"), flt("client", "Client", "client"),
            flt("campaign", "Campaign", "campaign_name"), flt("domain", "Domain", "domain"),
            flt("segment", "Segment", "segment"), flt("sender", "Sender", "sender"),
            flt("subject", "Subject line", "subject_line")]


def ensure_dashboard(api):
    found = api.find("dashboard", "slug", DASH_SLUG)
    if found:
        return found[0]["id"]
    dash_id = api.call("POST", "/api/v1/dashboard/", {"dashboard_title": DASH_TITLE, "slug": DASH_SLUG,
                                                      "published": True})["id"]
    print("dashboard created")
    return dash_id


def finish_dashboard(api, dash_id, ds, ids):
    titles = {k: v[0] for k, v in chart_specs(ds).items()}
    pos, _ = position(ids, titles)
    meta = {"native_filter_configuration": native_filters(ds, ids), "cross_filters_enabled": True,
            "color_scheme": "supersetColors", "refresh_frequency": 0, "timed_refresh_immune_slices": [],
            "expanded_slices": {}, "label_colors": {}, "shared_label_colors": {}, "default_filters": "{}",
            "chart_configuration": {},
            "global_chart_configuration": {"scope": {"rootPath": ["ROOT_ID"], "excluded": []},
                                           "chartsInScope": [i for k, i in ids.items() if k not in QUALITY_KEYS]}}
    api.call("PUT", f"/api/v1/dashboard/{dash_id}", {
        "dashboard_title": DASH_TITLE, "slug": DASH_SLUG, "published": True,
        "position_json": json.dumps(pos), "json_metadata": json.dumps(meta)})
    print(f"dashboard ready: {BASE}/superset/dashboard/{DASH_SLUG}/")


# ------------------------------------------------------------------ role + alerts
def ensure_viewer_role(api, dataset_ids):
    """Role that can read the dashboard's datasets. Viewers get: Gamma + this role."""
    try:
        roles = api.call("GET", "/api/v1/security/roles/?q=" + urllib.parse.quote(json.dumps(
            {"filters": [{"col": "name", "opr": "eq", "value": VIEWER_ROLE}]})))["result"]
        role_id = roles[0]["id"] if roles else api.call("POST", "/api/v1/security/roles/",
                                                        {"name": VIEWER_ROLE})["id"]
        pvm_ids = []
        for ds_id in dataset_ids:
            perm = api.call("GET", f"/api/v1/dataset/{ds_id}")["result"]
            view = f"[{DB_LABEL}].[{perm['table_name']}](id:{ds_id})"
            q = urllib.parse.quote(json.dumps({"filters": [{"col": "view_menu", "opr": "rel_o_m",
                                                            "value": _view_menu_id(api, view)}],
                                               "page_size": 100}))
            for pv in api.call("GET", f"/api/v1/security/permissions-resources/?q={q}")["result"]:
                if pv["permission"]["name"] == "datasource_access":
                    pvm_ids.append(pv["id"])
        api.call("POST", f"/api/v1/security/roles/{role_id}/permissions",
                 {"permission_view_menu_ids": sorted(set(pvm_ids))})
        print(f"role ready: '{VIEWER_ROLE}' ({len(set(pvm_ids))} datasets) - give viewers Gamma + this role")
    except RuntimeError as e:
        print(f"WARNING: viewer role not set up automatically ({e.args[0][:200]}). "
              "Create it by hand: Settings > List Roles (see running_process.md).")


def _view_menu_id(api, name):
    q = urllib.parse.quote(json.dumps({"filters": [{"col": "name", "opr": "eq", "value": name}]}))
    res = api.call("GET", f"/api/v1/security/resources/?q={q}")["result"]
    if not res:
        raise RuntimeError(f"permission resource not found: {name}")
    return res[0]["id"]


ALERTS = [  # name, cron, SQL returning one number, threshold
    ("Domain bounce rate above threshold", "0 10 * * *",
     "SELECT COALESCE(MAX(r), 0) FROM (SELECT SUM(bounces)::numeric / NULLIF(SUM(sent),0) AS r "
     "FROM marts.fct_email_sends WHERE send_date >= current_date - 1 GROUP BY domain HAVING SUM(sent) >= 500) x",
     THRESH["bounce"]),
    ("Domain abuse rate above threshold", "0 10 * * *",
     "SELECT COALESCE(MAX(r), 0) FROM (SELECT SUM(abuses)::numeric / NULLIF(SUM(sent),0) AS r "
     "FROM marts.fct_email_sends WHERE send_date >= current_date - 1 GROUP BY domain HAVING SUM(sent) >= 500) x",
     THRESH["abuse"]),
    ("Campaign unsubscribe rate above threshold", "0 10 * * *",
     "SELECT COALESCE(MAX(r), 0) FROM (SELECT SUM(unsubs)::numeric / NULLIF(SUM(sent),0) AS r "
     "FROM marts.fct_email_sends WHERE send_date >= current_date - 1 GROUP BY campaign_name "
     "HAVING SUM(sent) >= 500) x", THRESH["unsub"]),
    ("No sheet uploaded for 26 hours", "30 10 * * *",
     "SELECT COALESCE(EXTRACT(EPOCH FROM (now() - MAX(finished_at)))/3600, 9999) FROM ops.ingestion_log "
     "WHERE status IN ('success','partial')", 26),
]
REPORTS = [("Daily email performance", "30 9 * * *"), ("Weekly email review", "0 9 * * 1")]


def _update_existing(api, name, active, rcpt):
    """Existing alert/report: only switch it on/off and refresh recipients."""
    found = [r for r in api.find("report", "name", name) if r["name"] == name]
    if not found:
        return False
    api.call("PUT", f"/api/v1/report/{found[0]['id']}", {"active": active, "recipients": rcpt})
    return True


def ensure_alerts(api, db_id, dash_id):
    recipients = [r.strip() for r in os.getenv("SMTP_TO", "").split(",") if r.strip()]
    force = os.getenv("CREATE_ALERTS") == "1"
    if not (os.getenv("SMTP_HOST") and recipients) and not force:
        print("alerts/reports skipped: set SMTP_HOST and SMTP_TO in .env, restart Superset, run this again")
        return
    active = bool(os.getenv("SMTP_HOST"))
    rcpt = [{"type": "Email", "recipient_config_json": {"target": ",".join(recipients or ["nobody@example.com"])}}]
    common = {"active": active, "timezone": TZ, "dashboard": dash_id, "report_format": "PNG",
              "recipients": rcpt, "working_timeout": 3600, "log_retention": 90,
              "creation_method": "alerts_reports"}
    for name, cron, sql, threshold in ALERTS:
        if _update_existing(api, name, active, rcpt):
            continue
        api.call("POST", "/api/v1/report/", {**common, "type": "Alert", "name": name, "crontab": cron,
                                             "database": db_id, "sql": sql, "validator_type": "operator",
                                             "validator_config_json": {"op": ">", "threshold": threshold},
                                             "grace_period": 14400})
    for name, cron in REPORTS:
        if _update_existing(api, name, active, rcpt):
            continue
        api.call("POST", "/api/v1/report/", {**common, "type": "Report", "name": name, "crontab": cron})
    print(f"alerts and reports ready ({'active' if active else 'inactive: no SMTP'}) -> {', '.join(recipients)}")


# ------------------------------------------------------------------------- main
def main():
    api = Superset()
    api.login()
    db_id = ensure_database(api)
    ds = {
        "fct": ensure_dataset(api, db_id, "marts", "fct_email_sends", METRICS, dttm="send_date"),
        "funnel": ensure_dataset(api, db_id, "marts", "funnel_stages", dttm="send_date"),
        "versions": ensure_dataset(api, db_id, "marts", "rpt_date_versions"),
        "log": ensure_dataset(api, db_id, "ops", "ingestion_log"),
        "campaigns": ensure_dataset(api, db_id, "marts", "dim_campaign"),
        "domains": ensure_dataset(api, db_id, "marts", "dim_domain"),
    }
    if os.getenv("REVENUE_ENABLED", "false").lower() == "true":
        rev = ensure_dataset(api, db_id, "marts", "fct_campaign_daily", REVENUE_METRICS, dttm="date",
                             required=False)
        unmatched = ensure_dataset(api, db_id, "marts", "rpt_unmatched_revenue", required=False)
        print("revenue datasets ready" if rev and unmatched else
              "revenue datasets not found: run the pipeline with REVENUE_ENABLED=true first")
    print(f"datasets ready: {len(ds)}, saved metrics: {len(METRICS)}")
    dash_id = ensure_dashboard(api)
    ids = ensure_charts(api, ds, dash_id)
    finish_dashboard(api, dash_id, ds, ids)
    ensure_viewer_role(api, [v for v in ds.values() if v])
    ensure_alerts(api, db_id, dash_id)
    print("Done.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, KeyError, urllib.error.URLError) as e:
        sys.exit(f"ERROR: {e}")
