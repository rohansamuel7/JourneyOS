"""Local defaults; live execution requires explicit backend activation."""

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from app.seed_ids import fixture_id

DEFAULT_DATABASE_URL = (
    "sqlite:///"
    + (Path(__file__).resolve().parents[2] / "backend/data/journeyos.sqlite3").as_posix()
)


@dataclass(frozen=True)
class Settings:
    database_url: str = DEFAULT_DATABASE_URL
    frontend_origin: str = "http://127.0.0.1:3000"
    model_mode: str = "mock"
    enable_live: bool = False
    model_name: str = "gpt-6.1-terra"
    seed_demo: bool = True
    allowed_property_ids: tuple[str, ...] = (fixture_id("property:juniper"),)

    def __post_init__(self) -> None:
        if self.model_mode not in {"mock", "live"}:
            raise ValueError("Unsupported model mode.")
        if self.model_mode == "live" and not self.enable_live:
            raise ValueError("Live execution is disabled without explicit backend activation.")
        if self.model_name != "gpt-6.1-terra":
            raise ValueError("Model has no verified application pricing configuration.")
        try:
            origin = urlsplit(self.frontend_origin)
            port = origin.port
        except ValueError:
            raise ValueError("Frontend origin must have a valid local port.") from None
        if (
            origin.scheme != "http"
            or origin.hostname not in {"127.0.0.1", "localhost"}
            or origin.username
            or origin.password
            or origin.path
            or origin.query
            or origin.fragment
            or port == 0
        ):
            raise ValueError("Frontend origin must be a loopback HTTP origin.")

    @classmethod
    def from_environment(cls) -> "Settings":
        return cls(
            database_url=os.environ.get("DATABASE_URL") or DEFAULT_DATABASE_URL,
            frontend_origin=os.environ.get("JOURNEYOS_FRONTEND_ORIGIN") or "http://127.0.0.1:3000",
            model_mode=os.environ.get("JOURNEYOS_MODEL_MODE") or "mock",
            enable_live=os.environ.get("JOURNEYOS_ENABLE_LIVE") == "1",
            model_name=os.environ.get("OPENAI_MODEL") or "gpt-6.1-terra",
        )
