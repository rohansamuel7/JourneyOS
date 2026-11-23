import inspect
from collections.abc import Callable
from dataclasses import dataclass

from pydantic import BaseModel, ValidationError

from app.services.errors import DomainError


def strict_schema(model: type[BaseModel]) -> dict:
    def visit(value):
        if isinstance(value, dict):
            result = {
                key: visit(item) for key, item in value.items() if key not in {"default", "title"}
            }
            if result.get("type") == "object":
                result["additionalProperties"] = False
                result["required"] = list(result.get("properties", {}))
            return result
        if isinstance(value, list):
            return [visit(item) for item in value]
        return value

    return visit(model.model_json_schema())


@dataclass(frozen=True)
class LiveTool:
    name: str
    description: str
    arguments: type[BaseModel]
    handler: Callable
    mutating: bool = False

    def definition(self):
        return {
            "type": "function",
            "name": self.name,
            "description": self.description,
            "parameters": strict_schema(self.arguments),
            "strict": True,
        }

    async def invoke(self, arguments: str):
        try:
            parsed = self.arguments.model_validate_json(arguments)
        except (ValidationError, ValueError, TypeError):
            raise DomainError(
                "INVALID_TOOL_ARGUMENTS", "Model tool arguments were invalid."
            ) from None
        result = self.handler(parsed)
        return await result if inspect.isawaitable(result) else result
