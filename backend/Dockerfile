FROM python:3.11-slim

WORKDIR /app

ENV PYTHONPATH=/app \
    HF_HOME=/app/.cache/huggingface

COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend
COPY ai ./ai
COPY database ./database
COPY configs ./configs
COPY scripts ./scripts

EXPOSE 8000

CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]


