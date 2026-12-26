"""What someone writes about an ordinary repair.

Words such as "fix" or "wrong" are missing on purpose, because they do not say what happened. A
report without any of these words is one that the check does not understand.
"""

import re

from app.services.alarm_words import needs_safety_equipment
from app.services.word_patterns import NOT, POWER, any_of, near, together

ORDINARY = "|".join(
    (
        any_of("leak*, drip*, dribbl*, trickl*, clog*, blocked, backs up, backed up, backing up"),
        any_of("drain*, scrap*, blink*, too quiet, so quiet, very quiet"),
        r"\bchang\w+ (?:the |both |all )?(?:bulb|batter|filter)\w*",
        any_of("flush*, pressure, no hot water, lukewarm, keeps running, stop running, sprays"),
        any_of("broke*, crack, cracks, cracked, chipped, torn, bent, worn, rust*, loose*, wobbl*"),
        any_of("missing, lost, fell apart, hole*, pothole*, gap, gaps, out of order, quit"),
        r"\b(?:out of|off) (?:the |its )?(?:track|rail|frame|hinge)s?\b",
        any_of(
            "is old, are old, very old, really old, too old, new battery, new batteries, static"
        ),
        near(
            any_of(
                "shelf, shelves, rod, rods, bar, rail, rack*, holder*, hook*, blind*, curtain*"
                ", clock, knob*, handle*, button*, cover*, lid, seat, tile*, grout, wallpaper, trim"
                ", cabinet*, cupboard*, drawer*, closet*, door, doors, screen*, head, strip*"
                ", wheel*"
            ),
            any_of(
                "fell, fall*, slip*, hold, came, come, comes, coming, snapped, popped, stiff, rubs"
            )
            + r"(?: (?:off|out|down|loose|apart|open))?\b",
        ),
        any_of("stick, sticks, sticking, sticky, stuck, jam, jams, jammed, locked out")
        + r"|\bhard to (?:open|close|turn|lock|unlock|move|reach|clean|push|pull)\b",
        rf"(?:{NOT}|\bnot) (?:\w+ )?(?:work|open|close|shut|lock|unlock|start"
        r"|turn|come on|go on|switch on|light|heat|cool|fit|ring|buzz|drain|flush|cold|spin|dry"
        r"|fill|seal|charge|slide|latch|get warm|stay (?:closed|shut|open|up|down|on))\w*",
        r"\bstop(?:s|ped)? (?:\w+ing|in the middle)\b"
        r"|(?:\b(?:is|are|went|gone|goes)|'s) (?:out|off)\b|\b(?:gone|went) dark\b"
        r"|\bburn(?:ed|t|s)?[ -]out\b|\bhas stopped\b",
        near(rf"(?:{POWER}|{any_of('bulb*')})", r"(?:dead|died)\b"),
        near(any_of("bulb*, light, lights, lamp*"), r"gone\b"),
        any_of(
            "works, blank, silent, stain, stains, stained, scratch*, scuff*, dent, dents, dented"
        ),
        any_of(
            "peel*, flak*, paint*, cosmetic, dirty, dust*, clean*, mold*, mould*, mildew, brown"
        ),
        any_of("yellow, discolor*, discolour*"),
        any_of("loud*, nois*, hum, hums, humming, squeak*, squeal*, creak*, rattl*, click*, bark*"),
        any_of("buzz*, beep*, gurgl*, rings, ringing, smell*, odor*, odour*, stink*"),
        near(any_of("radiator*, pipe*, heating"), any_of("knock*")),
        any_of("cold, draft*, humid*, slow, slower, flicker*, dim, runs out, lint"),
        any_of("takes too, takes long, takes a long, takes forever, takes ages"),
        r"\b(?:apartment|room|bedroom|it|it's) (?:is |gets )?too (?:hot|warm)\b",
        together(any_of("fridge*, refrigerator*, freezer*"), any_of("ice, frost*, warm")),
        any_of("ant, ants, roach*, cockroach*, mice, mouse, rat, rats, bug, bugs, bedbug*, pest*"),
        any_of("insect*, spider*, wasp*, replac*, install*, adjust*, tighten*, key, keys, trash"),
        any_of("garbage, internet, wifi, wi-fi"),
    )
)


# Urgent, but no danger by itself.
OUTAGE = (
    rf"(\b(no|lost|loss of|without)|{NOT} have( any)?) (running )?"
    r"(water|electricity|power|heating|heat|cooling)\b"
    r"|\b(heating|heater|heat|air conditioning|air conditioner|a/c|ac|power|electricity) "
    r"((is |has |just )?(stopped working|failed|broken|died|went out|out)"
    rf"|{NOT} (work|turn on))|\bnot a (?:single )?drop\b|\bnothing comes out of (?:\w+ )?tap"
)


def loses_essential_service(text: str) -> bool:
    return re.search(OUTAGE, text) is not None


def names_ordinary_fault(text: str) -> bool:
    return (
        re.search(ORDINARY, text) is not None
        or loses_essential_service(text)
        or needs_safety_equipment(text)
    )
