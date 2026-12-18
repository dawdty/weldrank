"""Zero-shot prompt sets.

Every *concept* is a list of phrasings. Each phrasing is expanded with every
template, encoded once at startup, L2-normalised, averaged and re-normalised
into a single concept embedding (classic CLIP/SigLIP prompt ensembling).

Weld detection compares the best POSITIVE concept with the best NEGATIVE
concept. Negatives are deliberately broad and include weld look-alikes
(caulk beads, piped icing, solder on circuit boards, bare metal, welding gear
without a weld) so that "metal-ish" photos do not pass on the absolute score
alone.

Tag groups map an output label (the string returned to the client) to its
phrasings. Order of TAG_GROUPS is the order tags are emitted (joint first).
"""

from __future__ import annotations

TEMPLATES: tuple[str, ...] = (
    "a photo of {}.",
    "a close-up photo of {}.",
    "this is a photo of {}.",
)

WELD_POSITIVE: dict[str, list[str]] = {
    "weld bead": [
        "a weld bead",
        "a weld bead on metal",
        "a macro shot of a welding bead with ripples",
    ],
    "tig weld": [
        "a tig weld on metal",
        "a stack of dimes tig weld",
        "a tig weld with heat tint colors",
    ],
    "mig weld": ["a mig weld on steel", "a mig weld bead"],
    "stick weld": ["a stick weld with slag", "an arc weld bead"],
    "welded joint": [
        "a welded joint between two metal plates",
        "a fillet weld on steel plates",
        "a welded pipe joint",
        "welded steel tubing",
        "a welding test coupon",
    ],
    "aluminum weld": ["an aluminum weld", "a weld on aluminum tubing"],
}

WELD_NEGATIVE: dict[str, list[str]] = {
    "person": ["a person", "a selfie", "a portrait of a face", "a group of people"],
    "welder person": ["a person wearing a welding helmet", "a welder at work with bright sparks"],
    "food": ["food on a plate", "a meal", "a sandwich", "a pizza"],
    "icing": ["piped frosting on a cake", "a bead of icing"],
    "caulk": ["a bead of caulk or silicone sealant", "a line of glue"],
    "animal": ["a dog", "a cat", "an animal", "a bird"],
    "vehicle": ["a car", "a motorcycle", "a truck"],
    "landscape": ["a landscape", "a city street", "a building", "the sky"],
    "indoor": ["a room interior", "furniture", "a kitchen"],
    "plant": ["a plant", "flowers", "a tree"],
    "screenshot": ["a screenshot of a phone", "a screenshot of a computer screen", "a website"],
    "text": ["a document with text", "a page of text", "a meme with text", "a receipt"],
    # Concepts are averaged, so diagrams/illustrations get their own concepts:
    # one blended "drawing" concept lost to labelled welding-process diagrams.
    "diagram": [
        "a labeled technical diagram",
        "a schematic diagram with numbered parts",
        "an engineering drawing with dimensions",
        "an infographic",
    ],
    "illustration": ["a cartoon", "a pencil drawing", "a vintage illustration", "a vintage poster"],
    "welding machine": [
        "a mig welding machine with a wire spool",
        "a welding power source with cables",
        "a welding torch with a hose",
    ],
    "gauges": ["pressure gauges on a gas regulator", "a gas cylinder"],
    "micrograph": ["a microscope image of metal grain structure", "a metallography micrograph"],
    "rusty metal": [
        "rusty steel bars",
        "rusty metal pipes standing upright",
        "a corroded rebar grid",
    ],
    "soldering iron": ["soldering iron tips", "a soldering iron"],
    "arc light": ["a bright welding arc with sparks", "sparks flying from an angle grinder"],
    "render": ["a 3d render", "a video game screenshot"],
    "abstract": ["an abstract pattern", "a blank image", "a black image", "a blurry photo"],
    "plain metal": [
        "a plain sheet of metal",
        "brushed stainless steel surface",
        "a rusty metal surface",
        "a stack of metal pipes",
        "metal bolts and screws",
    ],
    "machinery": ["an engine", "machinery", "a car part"],
    "tools": ["a welding helmet", "hand tools", "an angle grinder"],
    "solder": ["solder joints on a circuit board", "electronics"],
    "rope": ["a braided rope", "a metal chain", "a zipper"],
    "jewelry": ["jewelry", "a ring"],
}

TAG_GROUPS: dict[str, dict[str, list[str]]] = {
    "joint": {
        "fillet": ["a fillet weld", "a fillet weld in the inside corner of two plates"],
        "butt": ["a butt weld joining two plates edge to edge", "a butt weld on a pipe"],
        "lap": ["a lap weld on overlapping metal plates", "a lap joint weld"],
        "corner": ["an outside corner joint weld", "a corner weld on a metal box"],
        "edge": ["an edge weld along the edges of two parallel plates", "an edge joint weld"],
        "tee": ["a tee joint weld", "a t-joint where one plate stands on another"],
        "plug": ["a plug weld filling a hole in a metal plate", "round plug welds"],
    },
    "process": {
        "tig": ["a tig weld", "a gtaw weld with fine even ripples"],
        "mig": ["a mig weld", "a gmaw weld bead"],
        "stick": ["a stick weld with slag", "an smaw weld"],
        "flux-core": ["a flux core weld", "an fcaw weld with slag"],
        "spot": ["spot welds on sheet metal", "resistance spot welds"],
    },
    "material": {
        "steel": ["a weld on mild steel", "a weld on carbon steel"],
        "stainless": ["a weld on stainless steel", "a stainless steel weld with rainbow heat tint"],
        "aluminum": ["a weld on aluminum", "an aluminum weld"],
    },
    # Disabled by default (SIGLIP_QUALITY_TAGS=1 to enable): zero-shot defect
    # recognition at 224px is unreliable; enable only after checking eval.py.
    "quality": {
        "porosity": ["a weld with porosity and pinholes"],
        "undercut": ["a weld with undercut along the toe"],
        "spatter": ["a weld with lots of spatter around it"],
        "clean": ["a clean uniform high quality weld"],
    },
}


def expand(phrases: list[str], templates: tuple[str, ...] = TEMPLATES) -> list[str]:
    """Apply every template to every phrase. SigLIP was trained on lowercase text."""
    return [t.format(p).lower() for p in phrases for t in templates]
