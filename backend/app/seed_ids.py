from uuid import NAMESPACE_URL, uuid5


def fixture_id(label: str) -> str:
    return str(uuid5(NAMESPACE_URL, "journeyos.synthetic." + label))
