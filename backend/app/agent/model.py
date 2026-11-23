from app.contracts.foundation import MockModelRequest, MockModelResponse


class MockModelAdapter:
    async def maintenance_reply(self, request):
        from app.agent.maintenance_copy import (
            MaintenanceCopyRequest,
            MaintenanceCopyResponse,
            maintenance_reply,
        )

        request = MaintenanceCopyRequest.model_validate(request)
        return MaintenanceCopyResponse(reply_text=maintenance_reply(request))

    async def leasing_offer(self, request):
        from app.agent.leasing_copy import (
            LeasingCopyRequest,
            LeasingCopyResponse,
            grounded_offer_message,
        )

        request = LeasingCopyRequest.model_validate(request)
        return LeasingCopyResponse(
            apartment_id=request.apartment_id,
            rent_cents=request.rent_cents,
            message=grounded_offer_message(request),
        )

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
    def __new__(cls, *, enabled=False, model=None, ledger=None, client=None):
        if not enabled:
            raise LiveModelDisabledError(
                "Live OpenAI execution is disabled without explicit activation."
            )
        from app.agent.live_adapter import LiveModelAdapter

        return LiveModelAdapter(model=model, ledger=ledger, client=client)
