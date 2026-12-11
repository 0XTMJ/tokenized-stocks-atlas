FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OUT_DIR=/data
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY common ./common
COPY collector ./collector
COPY analytics ./analytics
COPY reference ./reference
COPY migrations ./migrations
RUN mkdir -p /data && chown nobody /data
USER nobody
CMD ["python", "-m", "collector.main"]
