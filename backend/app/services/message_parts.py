"""Splits a repair report into parts, so that an ordinary fault in one does not excuse another.

"The sink is clogged and there is a smell near the stove" talks about two things. The smell does not
come from the sink only because both stand in one sentence.
"""

import re

from app.services.word_patterns import any_of

SENTENCE_END = r"[!?\n]|\.(?!\d)"
# Where a sentence moves on to something else, and where it adds a time, a reason or a condition.
NEXT_THING = r"[;()\[\]\"“”]|[,:](?!\d)|\s[-–—]+\s|[&+]|\b(?:and|but|also|plus|then|while)\b"
ADDITION = any_of(
    "because, cause, cuz, since, so, when, whenever, if, after, before, until, though, although"
    ", where"
)
# With one of these words a part names a thing or a place of its own.
OWN_THING = any_of(
    "the, my, our, your, his, her, their, every, another, someone, somebody, kitchen, bathroom"
    ", bedroom, living room, hall, hallway, stairs, stairwell, basement, garage, lobby, laundry"
    ", apartment, building, wall*, floor*, outlet*, stove*, oven*, heater*, boiler*, breaker*"
    ", light, lights, lamp*, alarm*"
)
# With one of these at its start, a part goes on about the thing named before it.
GOES_ON = r"(?:it|its|it's|they|they're|that|this|which)\b"


def _split(text: str, marks: str) -> list[str]:
    return [part for part in (" ".join(raw.split()) for raw in re.split(marks, text)) if part]


def clauses_of(text: str) -> list[str]:
    """The smallest parts, each to be explained on its own."""
    return _split(text, f"{SENTENCE_END}|{NEXT_THING}|{ADDITION}")


def topics_of(text: str) -> list[str]:
    """What the report talks about. "It smells too" still belongs to the thing named before it."""
    topics: list[str] = []
    for sentence in _split(text, SENTENCE_END):
        for place, part in enumerate(_split(sentence, NEXT_THING)):
            same_thing = not re.search(OWN_THING, part) and (place or re.match(GOES_ON, part))
            if topics and same_thing:
                topics[-1] += f" {part}"
            else:
                topics.append(part)
    return topics


def small_letters(message: str) -> str:
    """Phones write a curly apostrophe, as in "won’t"."""
    return re.sub(r"[‘’`]", "'", message.casefold())


def without_commas(text: str) -> str:
    """For words that belong together although a comma or a bracket stands between them."""
    # "No, water is still running" does not say that there is no water.
    text = re.sub(r"\bno\s*[,;:]", " ", text)
    text = re.sub(r"\s*\n\s*", ". ", text)
    return " ".join(re.sub(r"[,;:()\"“”]", " ", text).split())
