"""Application configuration loaded from environment variables."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[3]
ENV_FILE = PROJECT_ROOT / ".env"


class Settings(BaseSettings):
    """Central configuration for the FastAPI backend and infrastructure."""

    # Application
    app_name: str = "Fashion Retail AI API"
    app_version: str = "0.1.0"
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    api_v1_prefix: str = "/api/v1"

    # Embedding model selected by Person 1 (AI-05)
    embedding_model_name: str = "Marqo/marqo-fashionSigLIP"
    embedding_dimension: int = 768

    # Pluggable AI implementations (Person 1). Format: "module.path:ClassName".
    # The class must satisfy the Protocols in backend/app/services/{embedding,query_understanding}_service.py.
    # Leave empty to use the built-in fallbacks (rule-based query parsing, embedding unavailable).
    embedding_service_impl: str = "ai.multimodal.encoders.multimodal_encoder:MultimodalEncoder"
    query_understanding_impl: str = "ai.rag.generation.llm_client:LLMService"

    # Search / upload limits (AI-19)
    search_default_top_k: int = 10
    search_max_top_k: int = 50
    upload_max_image_bytes: int = 5 * 1024 * 1024
    upload_allowed_image_types: tuple[str, ...] = ("image/jpeg", "image/png", "image/webp")
    # Qdrant
    qdrant_host: str = "localhost"
    qdrant_port: int = 6333
    qdrant_grpc_port: int = 6334
    qdrant_collection_name: str = "product_embeddings"
    qdrant_image_vector_name: str = "image_vector"
    qdrant_text_vector_name: str = "text_vector"

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def qdrant_url(self) -> str:
        return f"http://{self.qdrant_host}:{self.qdrant_port}"


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
