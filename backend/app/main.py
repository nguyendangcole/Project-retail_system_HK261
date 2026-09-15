"""FastAPI application entrypoint."""
from fastapi import FastAPI

from .api.routes.debug import router as debug_router
from .api.routes.health import router as health_router
from .core.config import get_settings

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Backend API for the Fashion Retail AI System.",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

# Health endpoint at root/health
app.include_router(health_router)

# Versioned API routes
app.include_router(health_router, prefix=settings.api_v1_prefix)
app.include_router(debug_router, prefix=settings.api_v1_prefix)

