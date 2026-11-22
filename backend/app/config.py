"""Safe local defaults; live execution has no activation path in M1."""

import os
from dataclasses import dataclass
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Settings:
    database_url: str = "sqlite:///:memory:"
    frontend_origin: str = "http://127.0.0.1:3000"
    model_mode: str = "mock"

    def __post_init__(self) -> None:
        if self.model_mode != "mock":
            raise ValueError("Live model execution is disabled in M1.")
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
            database_url=os.environ.get("DATABASE_URL") or "sqlite:///:memory:",
            frontend_origin=os.environ.get("JOURNEYOS_FRONTEND_ORIGIN") or "http://127.0.0.1:3000",
            model_mode=os.environ.get("JOURNEYOS_MODEL_MODE") or "mock",
        )
