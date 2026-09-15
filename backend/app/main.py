"""FastAPI application entrypoint."""
from fastapi import FastAPI

from .api.routes import api_v1_router
from .api.routes.health import router as health_router
from .core.config import get_settings
from .middleware.error_handler import register_error_handlers

settings = get_settings()

TAGS_METADATA = [
    {"name": "Health", "description": "Liveness probe."},
    {
        "name": "Debug / AI Diagnostics",
        "description": "Direct vector embedding inspection for text and image models (Marqo/marqo-fashionSigLIP).",
    },
    {
        "name": "Search",
        "description": "Multimodal product retrieval over Qdrant (text → product, image → product).",
    },
    {
        "name": "Query understanding",
        "description": "Free text → structured search intent (LLM with rule-based fallback).",
    },
]


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Backend API for the Fashion Retail AI System.\n\n"
        "All errors use one envelope: `{\"error\": {\"code\", \"message\", \"details\"}}`."
    ),
    openapi_tags=TAGS_METADATA,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

register_error_handlers(app)

# Health endpoint at root/health
app.include_router(health_router)

# Versioned API routes
app.include_router(api_v1_router, prefix=settings.api_v1_prefix)
