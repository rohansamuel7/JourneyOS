"""Conservative synthetic-demo rules; unmatched language is never proof of safety."""

import re

from app.services.alarm_words import needs_safety_equipment
from app.services.danger_words import dangers_in, possible_danger
from app.services.message_parts import small_letters, without_commas
from app.services.ordinary_words import loses_essential_service, names_ordinary_fault
from app.services.possible_dangers import names_possible_danger
from app.services.unclear_parts import has_unclear_part

POLICY_VERSION = "maintenance-v2"
EMERGENCY_GUIDANCE = (
    "If there is immediate danger, contact your local emergency services now. "
    "This demo has not contacted emergency services or a human responder."
)


def classify_maintenance(message: str) -> dict:
    report = small_letters(message)
    # The page reads the room of a report in the same way, in lib/rooms.ts.
    text = " ".join(report.split())

    def matches(pattern):
        return re.search(pattern, text) is not None

    location = next(
        (
            value
            for pattern, value in (
                (r"\b(kitchen)\b", "KITCHEN"),
                (r"\b(bathroom|bath room|washroom)\b", "BATHROOM"),
                (r"\b(bedroom|bed room)\b", "BEDROOM"),
                (r"\b(living room|living area|lounge)\b", "LIVING_AREA"),
            )
            if matches(pattern)
        ),
        "UNKNOWN",
    )
    asset = next(
        (
            value
            for pattern, value in (
                (r"\bceiling\b", "ceiling"),
                (r"\btoilet\b", "toilet"),
                (r"\bsink\b", "sink"),
                (r"\b(outlet|socket)\b", "outlet"),
                (r"\b(light|lighting|lamp)\b", "lighting"),
                (r"\b(air conditioning|air conditioner|a/c|ac)\b", "air_conditioning"),
                (r"\b(heating|heater|heat|radiator|furnace)\b", "heating"),
                (r"\b(appliance|dishwasher|refrigerator|fridge|oven)\b", "appliance"),
            )
            if matches(pattern)
        ),
        "general",
    )
    if matches(r"\b(spark\w*|electrical|wiring|outlet|socket)\b"):
        category = "ELECTRICAL"
    elif matches(r"\bgas (is )?leak\w*\b"):
        category = "OTHER"
    elif matches(r"\b(leak\w*|drip\w*|flood\w*)\b|water (is )?pouring"):
        category = "WATER_LEAK"
    elif matches(r"\b(toilet|plumbing|clog\w*|drain)\b"):
        category = "PLUMBING_OTHER"
    elif asset in {"air_conditioning", "heating"}:
        category = "HVAC"
    else:
        category = "OTHER"

    found, words = dangers_in(report), without_commas(report)
    if not found:
        # When the check is unsure, the report counts as an emergency, whatever else it mentions.
        unsure = None
        if names_possible_danger(report):
            unsure = "Reported a possible danger."
        elif not names_ordinary_fault(words):
            unsure = "Not recognized as an ordinary repair, so it counts as a possible danger."
        elif has_unclear_part(report):
            unsure = (
                "Part of it is not recognized as an ordinary repair, so it counts as a possible"
                " danger."
            )
        if unsure:
            found.append(possible_danger(unsure))
    severity = "EMERGENCY" if found else "NORMAL"
    if not found:
        if loses_essential_service(words):
            found.append(("URGENT_ESSENTIAL_SERVICE", "Reported loss of an essential service."))
        if needs_safety_equipment(words):
            found.append(("URGENT_SAFETY_EQUIPMENT", "Safety equipment needs urgent review."))
        if found:
            severity = "HIGH"
        elif matches(r"\b(cosmetic|scuff\w*|paint|scratch\w*)\b"):
            severity = "LOW"
            found.append(
                (
                    "ROUTINE_COSMETIC",
                    "Reported cosmetic maintenance; no danger inferred from this label.",
                )
            )
    confident = category != "OTHER" and location != "UNKNOWN" and asset != "general"
    urgent = severity in {"EMERGENCY", "HIGH"}
    urgency = "URGENT" if urgent else "NORMAL" if confident else "REVIEW"
    if not found:
        found.append(
            ("ROUTINE_REPAIR", "Routine repair classification.")
            if confident
            else (
                "CLASSIFICATION_REVIEW",
                "The room or the kind of repair is not clear.",
            )
        )
    return {
        "policy_version": POLICY_VERSION,
        "category": category,
        "location": location,
        "asset": asset,
        "severity": severity,
        "urgency": urgency,
        "priority": "URGENT" if urgent else "NORMAL",
        "matched_rule_ids": [rule for rule, _ in found],
        "reason": " ".join(reason for _, reason in found),
        "safety_guidance": EMERGENCY_GUIDANCE if severity == "EMERGENCY" else None,
        "confident": confident,
        "same_issue": matches(r"\b(same (issue|leak|problem|request)|still|again)\b"),
        "separate_incident": matches(r"\b(different|separate|another|new incident)\b"),
    }
