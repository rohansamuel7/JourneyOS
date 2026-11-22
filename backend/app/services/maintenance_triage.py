"""Conservative synthetic-demo rules; unmatched language is never proof of safety."""

import re

POLICY_VERSION = "maintenance-v1"
EMERGENCY_GUIDANCE = (
    "If there is immediate danger, contact your local emergency services now. "
    "This demo has not contacted emergency services or a human responder."
)


def classify_maintenance(message: str) -> dict:
    text = " ".join(message.casefold().split())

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

    # Ignore only explicit absence phrases, not instructions to downgrade danger.
    safety_text = re.sub(r"\b(no|without) (smoke|fire|sparks|gas (odor|smell|leak))\b", "", text)
    rules, reasons = [], []
    emergency_patterns = (
        (r"\bfire\b|\bsmoke\b", "IMMEDIATE_FIRE_SMOKE", "Reported fire or smoke."),
        (
            r"\bgas (is )?(leak\w*|odor|smell)\b|\b(smell|odor) of gas\b"
            r"|\bsmell gas\b|smells? (like )?gas",
            "IMMEDIATE_GAS",
            "Reported gas leak or odor.",
        ),
        (r"\bspark\w*\b", "IMMEDIATE_ELECTRICAL", "Reported electrical sparking."),
        (
            r"\b(flood\w*|burst pipe)\b|water (is )?pouring (continuously|uncontrollably)"
            r"|uncontrolled (water|leak)",
            "IMMEDIATE_FLOODING",
            "Reported uncontrolled water or flooding.",
        ),
    )
    detector_only = matches(r"smoke (detector|alarm)") and not matches(
        r"(see|seeing|visible|filled with|there is) smoke|smoke (is |coming|from)|\bfire\b"
    )
    for pattern, identifier, reason in emergency_patterns:
        if re.search(pattern, safety_text) and not (
            identifier == "IMMEDIATE_FIRE_SMOKE" and detector_only
        ):
            rules.append(identifier)
            reasons.append(reason)
    severity = "EMERGENCY" if rules else "NORMAL"
    if not rules:
        high_patterns = (
            (
                r"significant (active )?(water )?leak|active water leak|water (is )?pouring",
                "URGENT_ACTIVE_LEAK",
                "Reported significant active water leak.",
            ),
            (
                r"\b(no|lost|loss of|without) (running )?"
                r"(water|electricity|power|heating|heat|cooling)\b"
                r"|\b(heating|heater|heat|air conditioning|air conditioner|a/c|ac) "
                r"(is |has )?(not working|stopped working|failed|broken)\b",
                "URGENT_ESSENTIAL_SERVICE",
                "Reported loss of an essential service.",
            ),
            (
                r"smoke (detector|alarm).*(broken|not working|battery|failed)|exposed wiring",
                "URGENT_SAFETY_EQUIPMENT",
                "Safety equipment or wiring needs urgent review.",
            ),
        )
        for pattern, identifier, reason in high_patterns:
            if matches(pattern):
                rules.append(identifier)
                reasons.append(reason)
        if rules:
            severity = "HIGH"
        elif matches(r"\b(cosmetic|scuff\w*|paint|scratch\w*)\b"):
            severity = "LOW"
            rules.append("ROUTINE_COSMETIC")
            reasons.append("Reported cosmetic maintenance; no danger inferred from this label.")
    confident = category != "OTHER" and location != "UNKNOWN" and asset != "general"
    ambiguous_safety = matches(
        r"(strange|unusual|unknown) (smell|odor)|smell something|might be dangerous|safety concern"
    )
    urgent = severity in {"EMERGENCY", "HIGH"}
    urgency = "URGENT" if urgent else "NORMAL" if confident and not ambiguous_safety else "REVIEW"
    if not reasons:
        reasons.append(
            "Routine repair classification."
            if urgency == "NORMAL"
            else "Insufficient classification; manual review required."
        )
        rules.append("ROUTINE_REPAIR" if urgency == "NORMAL" else "CLASSIFICATION_REVIEW")
    return {
        "policy_version": POLICY_VERSION,
        "category": category,
        "location": location,
        "asset": asset,
        "severity": severity,
        "urgency": urgency,
        "priority": "URGENT" if urgent else "NORMAL",
        "matched_rule_ids": rules,
        "reason": " ".join(reasons),
        "safety_guidance": EMERGENCY_GUIDANCE if severity == "EMERGENCY" else None,
        "confident": confident and not ambiguous_safety,
        "same_issue": matches(r"\b(same (issue|leak|problem|request)|still|again)\b"),
        "separate_incident": matches(r"\b(different|separate|another|new incident)\b"),
    }
