"""FastAPI application entrypoint."""
from fastapi import FastAPI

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

# Required Week 3 foundation endpoint.
app.include_router(health_router)
