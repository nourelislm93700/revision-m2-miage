# syntax=docker/dockerfile:1
# API de progression (FastAPI). Contexte : backend/, voir compose.yaml.
FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DOSSIER_DONNEES=/donnees

COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install --no-cache-dir -r requirements.txt

COPY app.py .

# La progression vit dans un volume Docker, pas dans l'image.
RUN useradd --create-home api && mkdir -p /donnees && chown api:api /donnees
USER api
VOLUME ["/donnees"]

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/sante')"
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
