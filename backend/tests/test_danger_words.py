"""Everyday wording: when the check is unsure, a report counts as an emergency."""

from time import perf_counter

import pytest
from app.services.maintenance_triage import classify_maintenance


@pytest.mark.parametrize(
    "message,rule",
    [
        ("outlet is smoking", "IMMEDIATE_FIRE_SMOKE"),
        ("My stove caught fire", "IMMEDIATE_FIRE_SMOKE"),
        ("There is a burning smell coming from the kitchen outlet.", "IMMEDIATE_FIRE_SMOKE"),
        ("It smells burnt near the fuse box", "IMMEDIATE_FIRE_SMOKE"),
        ("The plug melted", "IMMEDIATE_FIRE_SMOKE"),
        ("smells like gas", "IMMEDIATE_GAS"),
        ("The kitchen smells of gas.", "IMMEDIATE_GAS"),
        ("rotten egg smell in the hallway", "IMMEDIATE_GAS"),
        ("Carbon monoxide comes from the bedroom heater.", "IMMEDIATE_CARBON_MONOXIDE"),
        ("The light switch sparked", "IMMEDIATE_ELECTRICAL"),
        ("got a shock", "IMMEDIATE_SHOCK"),
        ("My son got zapped by the outlet", "IMMEDIATE_SHOCK"),
        ("Water is coming through the ceiling", "IMMEDIATE_FLOODING"),
        ("The bathroom toilet is overflowing and will not stop.", "IMMEDIATE_FLOODING"),
        ("A pipe burst", "IMMEDIATE_FLOODING"),
        ("alarm won't stop", "IMMEDIATE_ALARM"),
        ("The alarm won’t stop", "IMMEDIATE_ALARM"),
        ("The smoke alarm is going off in the kitchen.", "IMMEDIATE_ALARM"),
        ("CO detector keeps beeping", "IMMEDIATE_ALARM"),
    ],
)
def test_everyday_words_for_danger_are_emergencies(message, rule):
    result = classify_maintenance(message)
    assert result["severity"] == "EMERGENCY" and result["priority"] == "URGENT"
    assert rule in result["matched_rule_ids"] and result["safety_guidance"]


@pytest.mark.parametrize(
    "message",
    [
        "I smell something strange. General maintenance needed.",
        "The kitchen outlet has scorch marks and is hot to the touch.",
        "The outlet is buzzing",
        "The light switch feels warm",
        "The bathroom outlet is wet and water is dripping on it.",
        "Our AC is leaking onto an outlet.",
        "Wires are hanging out of the wall",
        "Everyone feels dizzy when the bedroom heating is on.",
        "The paint above the bedroom heater burned.",
        "The stove won't turn off",
        "The ceiling is sagging",
        "The balcony railing is loose",
        "I am stuck in the elevator",
        "The lock is broken and someone is in my apartment",
        "The sink is clogged and my hand is stuck in the disposal",
        "This is an emergency!",
        "Is the noise dangerous?",
    ],
)
def test_words_that_may_mean_danger_count_as_an_emergency(message):
    result = classify_maintenance(message)
    assert result["severity"] == "EMERGENCY" and result["urgency"] == "URGENT"
    assert result["matched_rule_ids"] == ["IMMEDIATE_POSSIBLE_DANGER"]
    assert result["reason"] == "Reported a possible danger." and result["safety_guidance"]


@pytest.mark.parametrize(
    "message",
    [
        "The curtain touched the kitchen heater and changed its shape.",
        "Something is wrong with the kitchen outlet",
        "help",
        "There is a humédo hedor en la cocina",
        "???",
    ],
)
def test_a_report_the_check_does_not_understand_counts_as_an_emergency(message):
    result = classify_maintenance(message)
    assert result["severity"] == "EMERGENCY" and result["safety_guidance"]
    assert result["matched_rule_ids"] == ["IMMEDIATE_POSSIBLE_DANGER"]
    assert result["reason"].startswith("Not recognized as an ordinary repair")


@pytest.mark.parametrize(
    "message,severity",
    [
        ("The kitchen sink is dripping slowly.", "NORMAL"),
        ("The bathroom toilet keeps running.", "NORMAL"),
        ("The bedroom door sticks.", "NORMAL"),
        ("The stairwell lamp hums at night.", "NORMAL"),
        ("The kitchen outlet doesn't work", "NORMAL"),
        ("The oven won’t heat up", "NORMAL"),
        ("The light bulb in the hallway burned out", "NORMAL"),
        ("The dishwasher smells bad", "NORMAL"),
        ("The fridge is buzzing", "NORMAL"),
        ("The kitchen sink is not sparkling clean.", "NORMAL"),
        ("The floodlight at the door is broken.", "NORMAL"),
        ("The fire door squeaks.", "NORMAL"),
        ("There is a yellow stain on the ceiling", "NORMAL"),
        ("The balcony light is off", "NORMAL"),
        ("Not an emergency, but the sink is dripping.", "NORMAL"),
        ("There are ants in the kitchen", "NORMAL"),
        ("The paint in the hallway is chipped", "LOW"),
        ("The bedroom heat isn't working", "HIGH"),
        ("We don't have heat", "HIGH"),
        ("The power went out", "HIGH"),
        ("The smoke detectors need new batteries.", "HIGH"),
        ("There is no smoke alarm in the bedroom.", "HIGH"),
        ("The fire extinguisher in the kitchen has expired.", "HIGH"),
    ],
)
def test_an_ordinary_fault_is_no_emergency_unless_a_danger_is_named_too(message, severity):
    result = classify_maintenance(message)
    assert result["severity"] == severity and result["safety_guidance"] is None
    real = classify_maintenance(f"{message} There is a fire in the kitchen.")
    assert real["severity"] == "EMERGENCY"


@pytest.mark.parametrize(
    "word", ["gas ", "smell ", "water ", "outlet ", "is not ", "a ", ". ", "the lamp. it ", "and "]
)
def test_the_longest_message_is_checked_quickly(word):
    start = perf_counter()
    classify_maintenance((word * 4000)[:4000])
    assert perf_counter() - start < 1
