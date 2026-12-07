# MODA — Fashion Retail AI System

> **Multimodal AI Assistant & In-Store RFID Self-Scan Kiosk for Fashion Retail**

A fashion retail system combining **Multimodal Search (Text / Image / Image + Text)**, **Store Policy RAG Q&A**, **Visual Garment Detection**, and an **In-Store RFID Self-Scan Kiosk** built on the **MODA Storefront (Next.js)** and a **FastAPI Backend**.

---

## 1. System Demo

- **Demo video:** [Watch on Google Drive](https://drive.google.com/file/d/1BM6opLgyo2e-zRJ4NIym4MoXUCcbhf6t/view)

---

## 2. Core Components

| Component | Path / Stack | Purpose |
| :--- | :--- | :--- |
| **Storefront & AI Assistant** | [`apps/storefront/`](apps/storefront/) (Next.js 15, Node.js ≥ 18.18) | MODA e-commerce storefront and embedded AI assistant (text/photo/multimodal search, size guidance, store policies). |
| **In-Store RFID Kiosk** | [`apps/storefront/app/kiosk/`](apps/storefront/app/kiosk/) | `/kiosk` self-scan screen for shoppers placing UHF RFID-tagged items on the tray, plus `/kiosk/reader` for connecting a USB (Web Serial) / Bluetooth reader or running the simulator. |
| **Backend API** | [`backend/`](backend/) (FastAPI, Python) | REST API for `text`, `image`, `multimodal`, and `knowledge` search, RAG chat, product recommendations, and health checks. |
| **AI & Retrieval** | [`ai/`](ai/) (`Marqo/marqo-fashionSigLIP`, Grounding DINO, Qwen3-1.7B, `BAAI/bge-reranker-v2-m3`) | Multimodal embeddings, garment detection crop, query routing, `blend` vector fusion with automatic `alpha`, and RAG answer generation. |
| **Vector DB & Cache** | Qdrant & Redis ([`database/`](database/), [`docker-compose.yml`](docker-compose.yml)) | Qdrant stores `product_embeddings` and `knowledge_chunks`; Redis stores per-session conversation memory. |

---

## 3. Quick Start

### Option 1: Preview Storefront & RFID Kiosk UI Only (No Backend/DB Required)

The storefront ships with bundled demo data so you can preview the web UI and the RFID kiosk simulator right away:

```bash
cd apps/storefront
npm install
cp .env.example .env.local
npm run dev
```

Open in your browser:
- **Storefront:** `http://localhost:3000`
- **RFID Kiosk (with *Scan simulator*):** `http://localhost:3000/kiosk` (append `?log=1` to view the reader anti-misread filter log)
- **RFID Reader & Tag Assignment:** `http://localhost:3000/kiosk/reader`

> See [apps/storefront/README.md](apps/storefront/README.md) and [docs/demo/rfid_anti_misread_demo.vi.md](docs/demo/rfid_anti_misread_demo.vi.md) for details.

---

### Option 2: Run the Full Stack (Backend AI + Storefront)

#### Step 1 — Configure environment variables
Create a root `.env` file from the template (for Qdrant Cloud / local Qdrant and Supabase if used):

```bash
cp .env.example .env
```

#### Step 2 — Start the Backend (FastAPI + Redis + Qdrant)
Using Docker Compose:

```bash
docker compose up -d
```

Or run the FastAPI server directly with Python (after installing `requirements.txt`):

```bash
make setup
make run
```

Backend endpoints:
- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **Health Check:** `http://localhost:8000/health`
- **Qdrant Dashboard (when running local Qdrant):** `http://localhost:6333/dashboard`

#### Step 3 — Start the Storefront
Point the backend URL in `apps/storefront/.env.local` to `http://localhost:8000` (see [TEAMMATE_SETUP_GUIDE.md](TEAMMATE_SETUP_GUIDE.md)), then run:

```bash
cd apps/storefront
npm install
npm run dev
```

---

## 4. Project Structure

```text
.
├── apps/
│   ├── storefront/          # MODA storefront, AI Assistant & RFID Kiosk (/kiosk, /kiosk/reader)
│   ├── web-ui/              # Web UI application
│   └── admin-ui/            # Admin dashboard UI
├── backend/                 # FastAPI server (routes, schemas, services, middleware, tests)
├── ai/                      # AI modules (rag, multimodal, vision, recommendation, common)
├── database/                # Relational DB, Qdrant vector DB, and Redis cache clients/schemas
├── ingestion/               # Data ingestion pipelines for catalog, images, and policy documents
├── evaluation/              # Benchmark scripts and evaluation reports (RAG, multimodal, generation)
├── experiments/             # Model experiments (LLM, CLIP/Fashion-CLIP, RAG, vision)
├── scripts/                 # Utility scripts (download models, init Qdrant, index data, dev)
├── docs/                    # Architecture docs, API specs, RFID guides, and diagrams (.drawio)
├── data/                    # Raw/processed data, knowledge base, and evaluation datasets
├── configs/                 # YAML configuration files
├── infra/                   # Dockerfiles, Nginx, and deployment configs
├── tests/                   # Test suites (Pytest)
├── docker-compose.yml       # Multi-service setup for Redis, Qdrant, and FastAPI Backend
├── Makefile                 # Shortcut commands for setup, run, test, Qdrant init/indexing
├── TEAMMATE_SETUP_GUIDE.md  # Team .env setup guide (Qdrant Cloud + Supabase)
├── RUN_GUIDE.md             # Guide for running Backend AI, Swagger UI, and Qdrant
└── API_GUIDE.md             # API usage guide
```

---

## 5. Documentation & References

- **Team Environment Setup (Qdrant Cloud, Supabase, Backend + Frontend):** [TEAMMATE_SETUP_GUIDE.md](TEAMMATE_SETUP_GUIDE.md)
- **Backend & API Guides:** [RUN_GUIDE.md](RUN_GUIDE.md) · [API_GUIDE.md](API_GUIDE.md) · [docs/api/api_spec.md](docs/api/api_spec.md)
- **RFID Kiosk Architecture & Setup:**
  - [docs/architecture/rfid_self_scan_kiosk.md](docs/architecture/rfid_self_scan_kiosk.md) ([Vietnamese](docs/architecture/rfid_self_scan_kiosk.vi.md))
  - [docs/architecture/rfid_reader_setup.vi.md](docs/architecture/rfid_reader_setup.vi.md)
  - [docs/demo/rfid_anti_misread_demo.vi.md](docs/demo/rfid_anti_misread_demo.vi.md)
- **Evaluation Reports:** [evaluation/reports/](evaluation/reports/)
