from fastapi import Request


def get_session(request: Request):
    with request.app.state.store.session() as session:
        yield session


def get_scope(request: Request):
    return request.app.state.store.scope(request.app.state.settings.allowed_property_ids)
