"""The everyday words that name a danger, each with the rule and the reason a report gets for it.

Nobody can tell from a few words how bad something is, so every word that can mean danger counts as
danger. Signs that do not say what the danger is are in possible_dangers.py. No list of words is
ever complete, and finding nothing is never proof of safety.
"""

import re

from app.services.alarm_words import is_sounding
from app.services.message_parts import without_commas
from app.services.word_patterns import NOT, SMELL, WONT_STOP, any_of, near, together

PIPE = any_of("pipe*, hose*, tank*, boiler*, heater*, radiator*")
ABSENT = any_of(
    "smoke, fire, flame*, spark*, gas smell, gas odor, gas leak, smell of gas, burning smell"
    ", emergency, danger, dangerous"
)

# Taken out before a danger is looked for. An explicit "no smoke" is, but never an instruction such
# as "ignore the smoke". Alarms and extinguishers have their own file, alarm_words.py.
HARMLESS = "|".join(
    (
        rf"\b(?:no|(?:not|isn't)(?: an?)?|without|non)[ -]{ABSENT}"
        rf"(?: (?:or|and|nor) (?:no )?{ABSENT})*(?! (?:alarm|detector)s?\b)",
        r"\b(?:smoke|fire|gas|carbon monoxide|co) (?:alarm|detector|extinguisher)s?\b",
        r"\bfire doors? (?:(?:is|are) )?(?:squeak|creak)\w*|\bflood ?lights?\b",
        r"\bsparkling (?:clean|water)\b|\bburn(?:ed|t)[ -]out (?:light ?)?(?:bulb|light|lamp)s?\b",
        near(any_of("light bulb*, bulb*, light, lights, lamp*"), r"burn(?:ed|t|s)?[ -]out\b"),
        r"\b(?:tv|internet|phone|network) cables?\b",
    )
)

# The rules in the order in which they name a case.
DANGERS = (
    (
        "IMMEDIATE_FIRE_SMOKE",
        "Reported fire or smoke.",
        (
            any_of("fire, fires, smok*, flame*, flaming, flared up, smolder*, smoulder*, burning"),
            any_of("fuego, humo, incendio"),
            any_of("melt, melts, melted, melting, burnt smell, burnt odor"),
            together(SMELL, any_of("burnt, burned")),
        ),
    ),
    (
        "IMMEDIATE_GAS",
        "Reported gas leak or odor.",
        (
            together(any_of("gas, gass, gaz"), rf"(?:{SMELL}|{any_of('leak*, hiss*, escap*')})"),
            together(rf"(?:{SMELL}|{any_of('leak*, hiss*')})", any_of("gas, gass, gassy, gaz")),
            any_of("gas is coming, rotten egg*, sulfur*, sulphur*"),
        ),
    ),
    (
        "IMMEDIATE_CARBON_MONOXIDE",
        "Reported carbon monoxide.",
        (any_of("monoxide, co leak*, co poison*, co level*"),),
    ),
    (
        "IMMEDIATE_ELECTRICAL",
        "Reported electrical sparking.",
        (any_of("spark*, arcing, arced"),),
    ),
    (
        "IMMEDIATE_SHOCK",
        "Reported an electric shock.",
        (any_of("shock*, electrocut*, electrif*, zap, zaps, zapped, zapping, jolt*, tingl*"),),
    ),
    (
        "IMMEDIATE_FLOODING",
        "Reported uncontrolled water or flooding.",
        (
            any_of("flood*, flod*, gush*, pours, poured, pouring, overflow*"),
            r"\b(?:spill\w*|runs|running) over\b",
            any_of("sewage, sewer*, raw waste, black water, poop water"),
            any_of("underwater, under water, full of water"),
            any_of("uncontrolled water, uncontrolled leak*"),
            together(PIPE, any_of("burst*")),
            together(any_of("burst*"), PIPE),
            together(any_of("water, leak*, spray*"), any_of("everywhere, all over, rising")),
            together(
                any_of("water, steam, pipe"), any_of("spraying, shooting, squirting, blasting")
            ),
            r"(?<!\bno )"
            + near(
                r"\bwater (?:\w+ ){0,2}(?:coming|running|streaming|rushing|flowing)"
                r" (?:through|down|up|from|out of)",
                any_of("ceiling*, wall*, floor*, roof*, pipe*, stair*"),
                3,
            ),
            rf"\b(?:water|leak) {WONT_STOP}",
            rf"{NOT} (?:stop|turn|shut)(?: off)? (?:the )?(?:water|leak)\b",
        ),
    ),
)


def dangers_in(report: str) -> list[tuple[str, str]]:
    """Every danger that a report names, as a rule and its reason."""
    # The harmless words go first. Without its comma, "fire, extinguisher" would be one of them.
    words = without_commas(re.sub(HARMLESS, " ", report))
    found = [
        (rule, reason)
        for rule, reason, signs in DANGERS
        if any(re.search(sign, words) for sign in signs)
    ]
    if is_sounding(without_commas(report)):
        found.append(("IMMEDIATE_ALARM", "Reported an alarm that is going off."))
    return found


def possible_danger(reason: str) -> tuple[str, str]:
    """The rule for a report that leaves the check unsure, with the reason why."""
    return "IMMEDIATE_POSSIBLE_DANGER", reason
