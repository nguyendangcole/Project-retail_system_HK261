.PHONY: setup run test qdrant-up qdrant-down qdrant-logs qdrant-check

setup:
	python -m pip install -r requirements.txt

run:
	python -m uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000

test:
	python -m pytest -q

qdrant-up:
	docker compose up -d qdrant

qdrant-down:
	docker compose down

qdrant-logs:
	docker compose logs -f qdrant

qdrant-check:
	python scripts/check_qdrant.py
