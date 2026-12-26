"""Building blocks for the word lists of the danger check, so that the lists stay readable."""


def any_of(words: str) -> str:
    """Any of these words. A star stands for every ending, so "leak*" also finds "leaking"."""
    choices = "|".join(word.strip().replace("*", r"\w*") for word in words.split(","))
    return rf"\b(?:{choices})\b"


def near(first: str, second: str, words: int = 4) -> str:
    """Both in this order, with at most so many words between them."""
    return rf"{first} (?:[\w'/-]+ ){{0,{words}}}{second}"


def together(first: str, second: str) -> str:
    """Both in one sentence, in this order."""
    return rf"{first}[^.!?]*{second}"


NOT = (
    r"\b(?:(?:wo|ca|do|does|did|is|are)n'?t|(?:will|can|do|does|did|is|are) ?not"
    r"|never|no longer)"
)
WONT_STOP = rf"{NOT} (?:stop\w*|quit|(?:turns?|shuts?|switch(?:es)?|go(?:es)?) off)\b"

# What carries electricity in a home, what gets hot there, and other words that several lists share.
POWER = any_of(
    "outlet*, socket*, plug, plugs, switch, switches, breaker*, fuse box, fusebox, panel*, wire"
    ", wires, wiring, cord, cords, cable, cables, power strip*, light, lights, lamp*, fixture*"
)
LIVE = any_of("outlet*, socket*, breaker*, fuse box, fusebox, power strip*, wire, wires, wiring")
HEAT = any_of(
    "oven*, stove*, cooker*, burner*, hob*, iron, toaster*, microwave*, heater*, furnace*, boiler*"
)
SMELL = any_of("smel*, odor*, odour*, stink*, stench*, reek*")
BODY = any_of(
    "arm, arms, hand, hands, finger*, head, heads, face, eye, eyes, throat, chest, leg, legs"
    ", foot, feet, elbow*, tongue, lips, stomach"
)
SOMEONE = any_of(
    "i, he, she, we, they, people, man, woman, boy, girl, mom, mother, dad, father, son, daughter"
    ", kid, kids, child, children, baby, toddler, wife, husband, partner, brother, sister, uncle"
    ", aunt, grandma, grandpa, grandmother, grandfather, neighbor*, roommate*, flatmate*, friend*"
    ", guest*, tenant*"
)
