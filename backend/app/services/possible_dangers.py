"""Signs of danger that do not say what the danger is.

Someone who smells something strange, for example, cannot know whether it is gas. Only a harmless
source that is named in the same part of the report makes a smell or a noise harmless.
"""

import re

from app.services.alarm_words import names_safety_equipment, needs_safety_equipment
from app.services.danger_words import HARMLESS
from app.services.message_parts import clauses_of, topics_of, without_commas
from app.services.word_patterns import (
    BODY,
    HEAT,
    LIVE,
    NOT,
    POWER,
    SMELL,
    SOMEONE,
    WONT_STOP,
    any_of,
    near,
    together,
)

WATER = rf"(?:(?<!hot )\bwater\b|{any_of('rain, wet, damp, leak*, drip*, puddle*')})"

SIGNS = "|".join(
    (
        # Gas, air and smells
        any_of("gas, gass, gasoline, petrol, propane, fume*, hiss*, haze, hazy, pilot light"),
        near(any_of("grill, barbecue, bbq, charcoal, generator"), any_of("inside, indoors")),
        any_of(
            "strange, unusual, unknown, weird, odd, funny, chemical, sharp, electrical, metallic"
        )
        + r" (?:smell|odou?r)|\bsmell(?:s|ed|ing)? something\b",
        together(SMELL, any_of("rubber, plastic, hot, metal*, chemical*, egg, eggs")),
        rf"{near(SMELL, rf'(?:{HEAT}|{POWER})')}|{near(rf'(?:{HEAT}|{POWER})', SMELL)}",
        # Heat, burns and bangs
        any_of(
            "burn, burns, burnt, burned, scorch*, singed, charred, soot, sooty, scald*, steaming"
        ),
        any_of(
            "glow, glows, glowing, overheat*, boiling hot, hot to the touch, hot to touch, rumbl*"
        ),
        any_of(
            "explod*, explos*, blew up, blown up, bang, boom, flash, flashed, lightning, snapping"
            ", a pop"
        )
        + r"|\bpop(?:ped|ping)\b(?! (?:off|out|open|up)\b)|\bsteam (?:is|was|coming|came|from)\b"
        r"|\bwater (?:\w+ ){0,3}(?:very|too|really|so) hot\b",
        any_of("wall*, floor*, ceiling*, door*")
        + r" (?:is|are|feels?|gets?|got|getting) (?:\w+ )?(?:hot|warm)\b",
        rf"{near(HEAT, WONT_STOP, 3)}|{together(HEAT, any_of('still on, keeps heating'))}"
        rf"|{NOT} (?:turn|shut|switch) (?:off (?:\w+ ){{0,2}}{HEAT}|(?:\w+ ){{1,2}}{HEAT} off\b)",
        rf"{NOT} (?:(?:turn|shut|switch) (?:it|them) off|stop (?:it|them)|touch (?:it|them))\b",
        # Electricity, also together with heat or water
        near(
            rf"(?:{POWER}|{any_of('battery, batteries')})",
            rf"(?:hot(?! water)\b|{any_of('warm, black*, brown, swell*, swollen, fried')})",
            5,
        ),
        near(any_of("black, brown, dark") + r" (?:marks?|spots?|stains?)", POWER, 3),
        rf"{together(WATER, LIVE)}|{together(LIVE, WATER)}",
        near(POWER, any_of("wet, damp, soaked, leak*, drip*"), 3),
        near(
            any_of("water, rain, wet, leak*, drip*")
            + r" (?:[\w'-]+ ){0,4}(?:in|into|on|onto|inside|through|over|under|near|by|above|around"
            r"|behind|from|out of|next to|close to)",
            POWER,
            2,
        ),
        any_of("exposed, bare, live, loose, hanging, damaged, cut, torn, chewed, frayed, see")
        + r" (?:\w+ )?(?:wir(?:es?|ing)|cords?|cables?)\b",
        near(
            any_of("wire, wires, wiring, cord, cords, cable, cables"),
            any_of("exposed, bare, fray*, hang*, stick*, loose, out, show*, damaged"),
            3,
        ),
        any_of(
            "power line*, crackl*, sizzl*, short circuit*, short-circuit*, shorted out, shorting"
        ),
        r"\bfe(?:el|lt) (?:\w+ ){0,2}(?:electricity|current)\b|\b(?:got|me) a buzz\b",
        # A lot of water, and parts of the building that give way
        near(
            any_of("huge, massive, major, severe, serious, significant, heavy, big, bad, active"),
            any_of("leak*"),
            2,
        ),
        r"\bleak\w* (?:badly|heavily|a lot)\b"
        r"|\bc[oa]m(?:e|es|ing) up (?:out of|through|from|in|into)\b",
        any_of("collaps*, caved in, caving in, give way, gives way, giving way, gave way, shatter*")
        + r"|\bunstable\b|\bfalling (?:down|on|from)\b|\bcrash\w* down\b"
        r"|\b(?:about to|going to|gonna|will|might|could|may) (?:fall|come down)\b"
        r"|\bhang(?:s|ing) (?:\w+ )?(?:down|by|lower|loose)\b|\bdangl\w*",
        near(any_of("car, truck, van, bus"), any_of("hit, crashed, drove into"), 2),
        any_of("broken glass, sharp") + r"|\bglass (?:\w+ )?(?:everywhere|all over)\b",
        together(
            any_of("crack*, ceiling*, roof*, wall*, floor*"),
            any_of("longer, bigger, wider, growing, grows, spreading, worse"),
        ),
        together(any_of("ceiling*, roof*, wall*, floor*"), any_of("sag*, droop*, bulg*, cracking")),
        any_of(
            "ceiling*, roof*, balcony, wall*, floor*, stair, stairs, step, steps, window*, tree*"
        )
        + r" (?:(?:is|are|has|have|was|just|partly|started|going to) )*"
        + any_of("come down, came down, coming down, fall*, fell"),
        near(
            any_of("railing*, handrail*, banister*, balcony, deck, stair, stairs, step, steps")
            + r"(?! (?:door|light|lamp|window|screen))",
            any_of("loose, broke*, wobbl*, missing, fell, off, hole*, crack*, moves, moving"),
            3,
        ),
        r"\bholes? in (?:the |my |our )?(?:stair|step|balcony|deck|floor)\w*",
        # People
        any_of("dizz*, headache*, nause*, queasy, drowsy, fainted, fainting, passed out, vomit*"),
        r"\broom (?:is )?spin\w*",
        any_of(
            "passing out, unconscious, consciousness, threw up, throwing up, breath*, swallow*"
            ", drank, sip, wheez*, cough*, chok*, suffocat*, skin, bitten, stung, allergic, numb"
            ", prickl*, oxygen"
        ),
        any_of("poison*, injur*, blood, hurt, hurts, hurting, scared, terrified")
        + r"|\bafraid (?:to|of)\b|\bfe(?:el|els|eling|lt) (?:\w+ )?(?:sick|ill|unwell|faint)\b",
        any_of("panic*, yelling, screaming, unresponsive")
        + rf"|{NOT} (?:wak(?:e|ing)|respond\w*|moving)\b"
        rf"|{NOT} answer\w* (?:(?:when|if) (?:i|we) knock|(?:the|his|her|their) door)",
        near(rf"(?:{BODY}|\bhair\b)", any_of("stuck, caught, jammed")),
        r"\b(?:cut|twisted|sprained) (?:my|him|his|her|them|their|our)\w*",
        rf"\b(?:hit|bit) (?:me|him|us|them|her|(?:\w+ )?(?:{SOMEONE}|{BODY}))\b",
        rf"{SOMEONE}(?:'m|'s|'re| am| is| are| was| were)? (?:\w+ )?bleeding\b",
        rf"\bglass (?:\w+ )?in (?:\w+ )?{BODY}",
        # A toy in the toilet is no danger, but a fork in an outlet is one.
        rf"{SOMEONE} (?:\w+ )?(?:fell|slipped|tripped|inside|trapped|stuck"
        r"(?! (?:a|an|the|my) (?:\w+ ){1,3}(?:in|into|down) (?:\w+ )?(?:toilet|sink|drain|lock))"
        r"(?! (?:a |some )?(?:note|paper|sign|sticker|tape) on))\b",
        r"\bfe(?:el|els|lt|eling) (?:[\w']+ ){0,5}(?:in|up|down|through) my \w+",
        rf"{SOMEONE}(?:'s|'re)? (?:\w+ ){{0,2}}(?:shaking|crying|pale|confused|turned blue)\b",
        r"\b(?:fell|dropped|landed|crashed|came down) on(?:to)? "
        rf"(?:\w+ )?(?:{SOMEONE}|me|him|us)\b",
        rf"{SOMEONE}(?:'m|'s|'re)? (?:\w+ ){{0,2}}locked in(?:side)?\b"
        r"|\blocked (?:\w+ )?\w+sel(?:f|ves) in\b",
        rf"\btrapped\b|(?:{NOT}|\b(?:not (?:been )?|un)able to) get (?:out|up)\b"
        r"|\bstuck (?:in(?:side)?|between) (?:(?:the|an?|my|our|two) )?"
        r"(?:elevator|lift|floors|flat|apartment|house)\b(?! (?:door|lock))",
        any_of("intruder*, burglar*, stranger*, some guy, some man, gun, guns, bullet*, knife")
        + r"|\bbr(?:oke|oken|eak|eaking) into\b|\bbreak[- ]ins?\b|\bkicked in\b"
        r"|\btr(?:y|ied|ying) to (?:break|get) in|\b(?:someone|somebody|they) broke in\b"
        r"|\b(?:someone|somebody) (?:\w+ )?(?:inside|in my|broke|smashed|kicked|forced|threw)\b",
        # Danger itself, in words and in signs
        "[🔥💥🚨🆘]",
        any_of("danger*, unsafe, hazard*, emergenc*, ambulance, fire department")
        + rf"|\bnot safe\b|{NOT} (?:(?:feel|look|seem) )?safe\b"
        r"|\bsafety (?:concern|issue|risk|problem)s?\b"
        r"|\b(?:call|calling|called|dial) (?:\w+ ){0,2}(?:911|999|112|police)\b",
    )
)

# Harmless only if the same part of the report names one of the things on the left.
NEEDS_A_SOURCE = (
    (
        any_of(
            "drain*, sink*, toilet*, trash, garbage, rubbish, disposal, fridge*, refrigerator*"
            ", freezer*, dishwasher*, washer*, washing machine*, mold*, mould*, mildew, musty, damp"
            ", pet, pets, cat, cats, dog, dogs, urine, cigarette*, tobacco, weed, marijuana, paint"
        )
        + r"|(?<!not )(?<!n't )(?<!nobody is )(?<!nobody's )\b(?:cooking|food)\b",
        SMELL,
    ),
    (
        any_of(
            "fridge*, refrigerator*, freezer*, microwave*, oven*, stove*, dishwasher*, washer*"
            ", washing machine*, dryer*, thermostat*, doorbell*, buzzer*, intercom*, phone*"
            ", keypad*, lock*, car, cars, truck*, bee, bees, bird*"
        ),
        any_of("buzz, buzzes, buzzed, buzzing, beep*, chirp*"),
    ),
    (any_of("radiator*, heating, heater*"), any_of("bleed*")),
    (
        together(any_of("key, keys"), r"\b(?:locked|stuck) in"),
        r"\b(?:locked|stuck) in(?:side)? (?:\w+ )?\w*(?:room|closet)\b",
    ),
)


def _lacks_a_source(part: str) -> bool:
    return any(
        re.search(sign, part) and not re.search(source, part) for source, sign in NEEDS_A_SOURCE
    )


def names_possible_danger(report: str) -> bool:
    """Whether any part of a report has a sign of danger."""
    if any(
        names_safety_equipment(part) and not needs_safety_equipment(part)
        for topic in topics_of(report)
        for part in clauses_of(topic)
    ):
        return True
    report = re.sub(HARMLESS, " ", report)
    return re.search(SIGNS, without_commas(report)) is not None or any(
        map(_lacks_a_source, topics_of(report))
    )
