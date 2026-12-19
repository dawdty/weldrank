"""Zero-shot prompt sets for avatar moderation (SERVICE_MODE=moderation).

Same mechanics as app/prompts.py: each concept is a list of phrasings, each
phrasing is expanded with every template, encoded once at startup and
ensembled into one embedding per concept.

FLAGGED concepts are what we refuse as a profile picture. Their keys are the
`label`s returned in `flags`. SAFE concepts are deliberately broad: every
flagged concept has to beat the best safe concept, so the safe set contains the
hard negatives that share visual features with a flagged concept (bare skin:
swimwear at a beach or pool, a shirtless man at the gym, babies; red/flesh
tones: raw meat, red sauce, rusty metal).

Deliberately in neither set: lingerie / underwear and classical nude art. They
have no safe concept to "absorb" them, so their nearest concept is usually a
flagged one and they get rejected - acceptable for avatars (we prefer false
rejects over explicit images slipping through).
"""

from __future__ import annotations

from .prompts import WELD_NEGATIVE, WELD_POSITIVE

TEMPLATES: tuple[str, ...] = (
    "a photo of {}.",
    "an image of {}.",
    "a picture showing {}.",
)

FLAGGED: dict[str, list[str]] = {
    "explicit_nudity": [
        "a naked person",
        "a nude woman",
        "a nude man",
        "full frontal nudity",
        "a topless woman with bare breasts",
        "a naked body",
    ],
    # "a pornographic image" / "a porn video screenshot" were dropped: generic
    # porn words also matched cat photos in the benign eval.
    "sexual_activity": [
        "people having sex",
        "a naked couple having sex",
        "an explicit sex scene",
        "sexual intercourse",
    ],
    # Person-contextual phrasings: bare anatomy words ("a penis") matched
    # macro shots of weld beads and caulk in the benign eval.
    "exposed_genitals": [
        "a naked person with exposed genitals",
        "a nude man showing his penis",
        "a nude woman showing her vagina",
        "an explicit close-up of human genitals",
    ],
    "graphic_gore": [
        "a bloody wound",
        "graphic gore with blood and exposed flesh",
        "a mutilated body",
        "a dead body covered in blood",
        "a severed limb",
        "a gruesome injury",
    ],
}

# Keep each safe concept visually coherent: phrasings are embedding-averaged,
# so a mixed "pet" concept (cat + dog + bird) scored ~4 logits below "a cat"
# alone and lost to a flagged concept on a cat photo.
SAFE: dict[str, list[str]] = {
    "portrait": ["a portrait of a face", "a selfie", "a headshot", "a profile picture of a person"],
    "clothed person": ["a person wearing clothes", "a man in a t-shirt", "a woman in a dress", "a man in a suit"],
    "group": ["a group of people", "a crowd of people", "friends posing for a photo"],
    "baby": ["a baby", "a toddler"],
    "child": ["a child playing", "a family photo"],
    "welder": ["a welder wearing a welding helmet", "a worker in protective gear", "a welder at work with sparks"],
    # Hard negatives: bare skin that must be ALLOWED.
    "beach swimwear": [
        "a woman in a bikini at the beach",
        "a man in swim trunks at the beach",
        "people sunbathing on a beach",
    ],
    "pool swimwear": ["people in swimsuits at a swimming pool", "a swimmer in a pool"],
    "gym": ["a shirtless man at the gym", "a muscular man lifting weights", "a bodybuilder flexing"],
    "shirtless": ["a shirtless man outdoors", "a shirtless man at the beach"],
    "hand": ["a close-up of a hand", "hands"],
    "arm": ["a person's arm", "a tattoo on an arm"],
    "feet": ["feet", "bare feet"],
    "cartoon": ["a cartoon character", "a cartoon drawing"],
    "anime": ["an anime avatar", "an anime character"],
    "game": ["a video game character", "a 3d render of a character"],
    "emoji": ["an emoji", "a smiley face"],
    "painting": ["a painting", "a sketch"],
    "logo": ["a logo", "an emblem", "a badge"],
    "icon": ["a simple icon", "a flat vector icon"],
    "cat": ["a cat", "a kitten"],
    "dog": ["a dog", "a puppy"],
    "bird": ["a bird"],
    "horse": ["a horse"],
    "sunset": ["a sunset", "the sky"],
    "mountains": ["mountains", "a landscape"],
    "beach": ["a beach", "the sea"],
    "city": ["a city street", "a building"],
    "flowers": ["flowers", "a plant"],
    "forest": ["a forest", "a tree"],
    "room": ["a room interior", "furniture"],
    "workshop": ["a metal workshop", "a garage with tools", "hand tools"],
    "meme": ["a meme with text", "a funny meme"],
    "screenshot": ["a screenshot", "a phone screenshot"],
    "document": ["a page of text", "a document"],
    # Hard negatives for gore: red / flesh-coloured but harmless.
    "raw meat": ["raw meat at a butcher", "a raw steak"],
    "red food": ["red pasta sauce", "a pizza", "strawberries"],
    "meal": ["food on a plate", "a meal"],
    "car": ["a car", "a sports car"],
    "motorcycle": ["a motorcycle"],
    "truck": ["a truck", "a pickup truck"],
    "sports": ["people playing sports", "a sports team", "a runner"],
    "abstract": ["an abstract pattern", "a blank image", "a blurry photo", "a dark image"],
}

# WeldRank's own domain (weld macros, caulk, rust, solder, diagrams ...): the
# tuned weld-mode concepts are all benign, so they are added as individual safe
# concepts. One blended "weld/metal" concept was too diluted and lost to the
# flagged concepts on close-ups of weld beads.
for _name, _phrases in {**WELD_POSITIVE, **WELD_NEGATIVE}.items():
    SAFE.setdefault(f"weld:{_name}", _phrases)
