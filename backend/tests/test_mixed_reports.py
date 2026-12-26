"""Reports about several things: a danger counts, whatever else the report mentions."""

import pytest
from app.models import WorkOrder
from app.services.maintenance_triage import classify_maintenance
from app.services.message_parts import clauses_of, topics_of
from test_maintenance_workflow import report

ORDINARY = (
    "The kitchen sink is dripping.",
    "The bedroom door sticks.",
    "The paint in the hallway is chipped.",
    "The heating stopped working.",
    "The smoke detector needs a new battery.",
    "The fridge is loud and smells.",
    "I lost my mailbox key.",
)
DANGERS = (
    "The outlet is smoking.",
    "It smells like gas near the oven.",
    "My daughter got a shock from the lamp.",
    "Water is coming through the ceiling.",
    "The alarm will not stop.",
    # Signs that an ordinary word or a harmless source elsewhere in the report used to excuse
    "There is a smell near the stove.",
    "Something in the fuse box buzzes.",
    "My husband is bleeding.",
    "She is bleeding.",
    "My son is locked in the bathroom.",
    "My toddler stuck a fork in the outlet.",
    "The CO alarm shows 200 ppm.",
    "The stove never turns off.",
    # Nothing here names a danger, but it is about something that can hurt people
    "The stove is on.",
    "There is someone in the bedroom.",
    "The wall behind the socket turned orange.",
    "The plaster above the bed came apart.",
    "A man we do not know sleeps in the stairwell.",
    "My arm went limp after I touched the lamp.",
)


@pytest.mark.parametrize("ordinary", ORDINARY)
@pytest.mark.parametrize("danger", DANGERS)
def test_an_ordinary_fault_does_not_hide_a_danger(danger, ordinary):
    assert classify_maintenance(danger)["severity"] == "EMERGENCY"
    assert classify_maintenance(ordinary)["severity"] != "EMERGENCY"
    for message in (
        f"{danger} {ordinary}",
        f"{ordinary} {danger}",
        f"{ordinary.removesuffix('.')} and {danger[0].lower()}{danger[1:]}",
        f"{danger.removesuffix('.')}, {ordinary[0].lower()}{ordinary[1:]}",
        f"{ordinary.removesuffix('.')}\n{danger.removesuffix('.')}",
        f"1. {danger}\n2. {ordinary}",
    ):
        result = classify_maintenance(message)
        assert result["severity"] == "EMERGENCY" and result["safety_guidance"], message


@pytest.mark.parametrize(
    "message",
    [
        # A comma or a new line ends a harmless expression such as "fire extinguisher"
        "There is a fire, extinguisher in the hall is gone, the door sticks!",
        "The kitchen is full of smoke\nAlarm did not work",
        "Is the leak fixed? No, water is still running out of the pipe.",
        "The kitchen light went out when the fuse box burned out.",
        # The harmless source stands in another sentence
        "The stove smells. Dishwasher is broken too.",
        "1. Sink drips\n2. Bad smell in here\n3. Door sticks",
        "The heater cover is broken. She is bleeding.",
        "The sink is clogged and our hallway smells.",
        "My roommate is locked in the bathroom and has no key.",
        "The CO detector is flashing red even after I replaced the battery.",
        # An ordinary word is used for something dangerous
        "The stairs will not hold my weight.",
        "The outlet fell off the wall.",
        "The mirror fell off the wall and there's glass in my hand.",
        "Can you replace the outlet cover? My toddler stuck a fork in it.",
        "The stove knob broke off and I can't turn it off.",
        "The dryer takes forever and gets so hot I can't touch it.",
        "The outlet is loose. When I touch it, it bites me.",
        # The danger is told in plain words
        "I'm locked out and the oven is on.",
        "The disposal is jammed and my hand is in it.",
        "The elevator is out of order and someone is in it.",
        "The sink is dripping. The ceiling is on the floor.",
        "The sink is dripping. The stove turns itself on at night.",
        "The toilet is clogged and spilling over.",
        "The cabinet door came off and hit my wife.",
        "The heating stopped working, so we use the grill inside.",
        "The ceiling is stained and the stain gets bigger every hour.",
        "The buzzer is broken and the lift is stuck between two floors.",
        "The door lock is jammed and my brother is stuck inside the flat.",
        "The dishwasher does not drain and there is rat poison near the bins.",
        "The cabinet lock is broken and my toddler drank some cleaner.",
        "The gate latch is broken. Wasps come into my son's room and he is allergic.",
        "The elevator is out of order and I have not been able to get out since Tuesday.",
    ],
)
def test_a_danger_beside_an_ordinary_word_is_found(message):
    result = classify_maintenance(message)
    assert result["severity"] == "EMERGENCY" and result["safety_guidance"]


def test_a_part_that_is_not_understood_says_so_and_keeps_the_report_an_emergency():
    result = classify_maintenance(
        "The kitchen sink is dripping. The wall behind the socket turned orange."
    )
    assert result["matched_rule_ids"] == ["IMMEDIATE_POSSIBLE_DANGER"]
    assert result["reason"].startswith("Part of it is not recognized as an ordinary repair")


def test_a_mixed_report_gets_an_urgent_work_order_that_is_escalated(maintenance_api):
    client, store, _ = maintenance_api
    message = "The kitchen sink is dripping. The wall behind the socket turned orange."
    result = report(client, message).json()
    assert result["triage"]["severity"] == "EMERGENCY" and result["triage"]["safety_guidance"]
    with store.session() as session:
        order = session.get(WorkOrder, result["work_order_id"])
        assert order.priority == "URGENT" and order.escalated_at is not None


def test_it_still_means_the_thing_named_before():
    lamp = "The sink is dripping. The lamp in the hallway is old. It swings a lot."
    blind = "The sink is dripping. The blind in the bedroom is old. It swings a lot."
    assert classify_maintenance(lamp)["severity"] == "EMERGENCY"
    assert classify_maintenance(blind)["severity"] == "NORMAL"


@pytest.mark.parametrize(
    "message",
    [
        "Hi, the kitchen sink is dripping. I am home after 5 and my neighbor has a key. Thanks!",
        "The bathroom door sticks. My parents visit next week, so please come before Friday.",
        "The bedroom blinds are broken. We live on the second floor, first door on the left.",
        "The dishwasher smells bad and the drain is slow. Can someone come on Friday?",
        "The kitchen tap drips and the light in the hallway is out.",
        "The fridge is buzzing, and the freezer door does not close.",
        "The closet shelf fell down. I put it back up by hand, but it came down again.",
        "The bedroom window is hard to open. Also the bathroom mirror is cracked.",
        "1. The kitchen sink is clogged and it smells\n2. The bedroom door sticks",
        "The dishwasher smells\nHot water takes too long in the bathroom",
        "My son stuck a toy in the toilet, now it is clogged.",
        "The oven door does not close. The oven is on the left when you come in.",
        "The dryer does not start. I stuck a note on it for the neighbors.",
        "The lamp over the mirror is old, it doesn't go on.",
        "The plug in the bath does not close and the radiator in the bedroom gurgles.",
        "The blind cord in the bedroom is tangled. The bulb in the hallway died.",
    ],
)
def test_several_ordinary_faults_and_small_talk_stay_ordinary(message):
    result = classify_maintenance(message)
    assert result["severity"] == "NORMAL" and result["safety_guidance"] is None


def test_a_report_is_split_where_it_moves_on():
    text = "the sink is 1.5 years old and drips. it smells, but the stove smells too"
    assert topics_of(text) == [
        "the sink is 1.5 years old drips it smells",
        "the stove smells too",
    ]
    assert topics_of("dishwasher leaks. bad smell in here") == [
        "dishwasher leaks",
        "bad smell in here",
    ]
    assert clauses_of("the sink drips because the tap is old")[0] == "the sink drips"
