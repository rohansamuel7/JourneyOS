"""Alarms, detectors and fire extinguishers: one that is going off, or one that needs care."""

import re

from app.services.word_patterns import NOT, WONT_STOP, any_of

ALARM = any_of("alarm*, detector*")
SAFETY_EQUIPMENT = any_of("alarm*, detector*, fire extinguisher*")
SILENT = (
    rf"{NOT} (?:makes? (?:a |any )?)?(?:sound|noise|beep|ring)s?\b"
    r"|\bno (?:sound|noise|beep\w*)\b"
)
SOUNDING = "|".join(
    (
        r"\b(?:go(?:es|ing)?|went|gone) (?:\w+ )?off\b",
        any_of("ring*, rang, sound*, beep*, chirp*, blar*, scream*, shriek*, wail*, loud, nois*"),
        any_of("keep, keeps, is on, been on"),
        rf"{WONT_STOP}|{NOT} (?:stop|turn|shut|switch) (?:off )?the\b",
    )
)
# What someone writes when an alarm or an extinguisher only has to be repaired or replaced.
NEEDS_CARE = "|".join(
    (
        any_of("battery, batteries, broke*, work*, fail*, dead, empty, missing, old, loose, fell"),
        any_of("expire*, replac*, install*, inspect*, need a, needs a, need new, needs new"),
        r"\bno (?:smoke|fire|gas|co|carbon monoxide) (?:alarm|detector|extinguisher)",
        SILENT,
    )
)


def names_safety_equipment(text: str) -> bool:
    return re.search(SAFETY_EQUIPMENT, text) is not None


def is_sounding(text: str) -> bool:
    """Whether an alarm is going off. "It does not beep" names a sound, but reports none."""
    return bool(re.search(ALARM, text) and re.search(SOUNDING, re.sub(SILENT, " ", text)))


def needs_safety_equipment(text: str) -> bool:
    """Whether an alarm, a detector or a fire extinguisher has to be repaired or replaced."""
    return names_safety_equipment(text) and re.search(NEEDS_CARE, text) is not None
