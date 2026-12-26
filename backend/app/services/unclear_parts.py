"""Parts of a report that leave the check unsure.

Every part is judged on its own. One about something that can hurt people, such as electricity,
heat, a ceiling or a railing, has to name an ordinary fault itself, or say nothing at all. A
dripping tap in another part of the report does not explain it.
"""

import re

from app.services.message_parts import GOES_ON, OWN_THING, clauses_of
from app.services.ordinary_words import names_ordinary_fault
from app.services.word_patterns import BODY, HEAT, POWER, any_of, near

SOMEBODY = r"(?:someone|somebody)"
A_STRANGER = r"\b(?:a|some|two|three|strange) (?:man|men|guy|guys|woman|women|person|people)\b"

CAN_HURT = "|".join(
    (
        any_of(
            "ceiling*, roof*, wall, walls, floor, floors, beam*, ledge*, balcony, railing*"
            ", handrail*, banister*, stair*, step, steps, plaster, bricks, stones, chimney*"
            ", glass, elevator*"
        ),
        POWER,
        HEAT,
        any_of("battery, batteries, charger*, radiator*, dryer*"),
        BODY,
        rf"\b{SOMEBODY}\b|{A_STRANGER}",
    )
)
# The same words where they mean nothing that can hurt.
HARMLESS_USE = "|".join(
    (
        r"\b(?:\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|top|ground|upper|lower"
        r"|next|same|one|two|three|four|five) floors?\b|\bfloor \d+",
        r"\b(?:balcony|glass|elevator|stair\w*|oven|stove|dryer|microwave) (?:door|window|clock"
        r"|light|lamp|handle|knob|screen|timer|display)s?\b",
        r"\b(?:shower|bed) ?heads?\b|\b(?:magnifying|drinking|wine) glass\b|\bglass of\b",
        r"\b(?:bath|tub|bathtub|basin|sink|shower|drain) plugs?\b"
        r"|\bplugs? (?:in|of|for) the (?:bath|tub|bathtub|basin|sink|shower)\b",
        r"\bwall (?:clock|cabinet|shelf|tile|mirror|hook)s?\b|\b(?:blinds?|curtain) cords?\b"
        r"|\b(?:aerial|antenna|tv|phone|internet) (?:socket|outlet|jack|cable)s?\b",
        r"\bby hand\b|\bin (?:my|your|his|her|the|one) hands?\b"
        r"|\b(?:both|two|free|short of|big as)(?: my| your)? hands?\b",
        r"\b(?:phone|night|day|sun|reading|flash) ?(?:light|lamp)\b|\blights? (?:come|goe?)s? on\b",
        r"\b(?:flip|switch|turn)\w* (?:(?:it|them|(?:the|my|this|that) (?:\w+ )?\w+) )?"
        r"(?:on|off)\b",
        rf"^is {SOMEBODY}\b|\b(?:can|could|would|will|have|has|send|sending|need|needs|if|when"
        rf"|whens|get|may|might|should|until|whenever|for|maybe|perhaps) {SOMEBODY}\b",
        rf"\b{SOMEBODY} (?:to|who|from|could|can|might|should|would|will|else|comes?|coming"
        r"|(?:is |usually |always |at )*home)\b|\bstep by step\b",
    )
)
# Plain words can tell a danger too: an oven is on, a hand is in a door, someone is in the bedroom.
PLAIN_DANGER = "|".join(
    (
        near(
            any_of("oven*, stove*, cooker*, burner*, hob*, iron"), r"on\b(?! (?:the|my|its)\b)", 2
        ),
        rf"{BODY} (?:is|are|was|were|got|gets) (?:\w+ )?(?:in|under|between|inside|through)\b",
        any_of("ceiling*, roof*, wall, walls") + r" (?:is|are|was|were) (?:\w+ )?(?:on|in)\b",
        rf"(?:\b{SOMEBODY}\b|{A_STRANGER}) (?:\w+ ){{0,2}}(?:in|at|on|under|behind)\b",
    )
)
# Words that say nothing about a fault or a danger. A part with only these is no reason to worry.
PLAIN = any_of(
    "a, an, the, this, that, these, those, my, your, our, his, her, their, its, it, it's, i, i'm"
    ", you, we, they, he, she, one, two, three, both, all, some, any, other, another, same, first"
    ", second, third, last, next, and, or, of, in, on, at, by, to, from, for, with, about, above"
    ", below, under, over, behind, beside, near, between, around, across, left, right, top, bottom"
    ", upper, lower, front, back, side, main, middle, corner, is, are, was, were, am, be, been"
    ", has, have, had, do, does, did, got, get, gets, can, could, will, would, must, may, might"
    ", please, there"
    ", here, which, what, who, not, no, just, only, too, very, still, now, again, already, today"
    ", tomorrow, yesterday, morning, afternoon, evening, night, week*, month*, year*, day*, old"
    ", new, small, big, little, large, electric, kitchen, bathroom, bedroom, living, room, hall"
    ", hallway, corridor, lobby, door*, window*, sink*, tap*, faucet*, toilet*, shower*, bath, tub"
    ", bathtub, mirror*, cabinet*, cupboard*, closet*, drawer*, fridge*, freezer*, refrigerator*"
    ", dishwasher*, washer*, washing, machine*, sofa, couch, bed, table, desk, tv, apartment*"
    ", unit, flat, building, house, neighbor*, number"
)


def has_unclear_part(report: str) -> bool:
    """Whether a part is about something that can hurt people and says nothing ordinary about it."""
    can_hurt = False
    for part in clauses_of(report):
        words = re.sub(HARMLESS_USE, " ", part)
        named = re.search(CAN_HURT, words) is not None
        # "It swings" still talks about the lamp, also after "when I touch it".
        if named or re.search(OWN_THING, part):
            can_hurt = named
        if not named and not (can_hurt and re.match(rf"(?:{PLAIN} )*?{GOES_ON}", part)):
            continue
        rest = re.sub(rf"{CAN_HURT}|{PLAIN}", " ", words)
        says_something = re.search(r"[^\W\d_]{2}", rest) or re.search(PLAIN_DANGER, words)
        if says_something and not names_ordinary_fault(part):
            return True
    return False
