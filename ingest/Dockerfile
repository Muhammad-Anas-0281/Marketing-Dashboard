FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOME=/tmp \
    DBT_PROFILES_DIR=/app/dbt DBT_SEND_ANONYMOUS_USAGE_STATS=false
RUN apt-get update && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY ingest/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY dbt ./dbt
# dbt packages are installed at build time, so daily runs need no internet access
RUN cd dbt && dbt deps --quiet
COPY ingest/src ./src
COPY ingest/config ./config
COPY ingest/sql ./sql
COPY ingest/run.sh ./run.sh
# The container runs as the host user (APP_UID/APP_GID in .env) so it can move files in
# data/; give that user write access to dbt's working folders.
RUN chmod +x run.sh && chmod -R a+rwX /app/dbt
CMD ["./run.sh"]
