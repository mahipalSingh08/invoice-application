# Filename: config.py
# Project: Invoice Application
# Author: Mahipal Singh
# Website: https://www.mahipal.tech/
# Purpose: Pydantic settings loader for environment variables including database URI, JWT, and CORS origins.

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env file."""

    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "vyapar_billing"
    jwt_secret: str = "dev-insecure-secret-change-in-production"
    jwt_expire_hours: int = 168
    cors_origins: str = "http://localhost:4200"
    environment: str = "development"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origin_list(self) -> list[str]:
        """Return parsed list of allowed CORS origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()

