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

    # Embedding model (AI-01 / AI-05)
    embedding_model_name: str = "Marqo/marqo-fashionSigLIP"
    embedding_device: str = "auto"
    embedding_dimension: int = 768
    hf_home: str | None = None

    # Pluggable AI implementations (Person 1 -> Person 2 contract)
    embedding_service_impl: str = "ai.multimodal.encoders.multimodal_encoder:MultimodalEncoder"
    llm_service_impl: str = "ai.rag.generation.response_generator:QwenResponseGenerator"

    # LLM Answer Generation (Qwen)
    llm_model_name: str = "Qwen/Qwen2.5-0.5B-Instruct"
    llm_device: str = "auto"
    llm_max_new_tokens: int = 120
    llm_temperature: float = 0.2
    llm_mock_mode: bool = False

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
    qdrant_image_vector_name: str = "image"
    qdrant_text_vector_name: str = "fashion_text"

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
