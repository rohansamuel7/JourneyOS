from app.contracts.foundation import MockModelRequest, MockModelResponse


class MockModelAdapter:
    def respond(self, request: MockModelRequest) -> MockModelResponse:
        MockModelRequest.model_validate(request)
        return MockModelResponse(
            intent="needs_review",
            decision_summary="Synthetic input received; no business tools executed.",
            reply_text="Your message requires review. No operational action was taken.",
        )


class LiveModelDisabledError(RuntimeError):
    pass


class OpenAIModelAdapter:
    def __init__(self) -> None:
        # A key or environment flag must not accidentally activate paid execution.
        raise LiveModelDisabledError("Live OpenAI execution is disabled in M1.")
