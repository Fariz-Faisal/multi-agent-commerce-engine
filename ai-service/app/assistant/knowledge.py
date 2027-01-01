"""
Facts the assistant may state. Everything about a product comes from its
database row; a detail that is not listed is reported as "not listed", never
guessed. General explanations come from the fixed glossary below.
"""
from __future__ import annotations

import re

from app.search.ranker import _check

SPEC_LABELS = {
    "processor": ("Processor", ""), "gpu": ("Graphics", ""), "ram_gb": ("RAM", " GB"), "storage_gb": ("Storage", " GB"),
    "storage_type": ("Storage type", ""), "screen_inches": ("Screen size", " inches"), "resolution": ("Resolution", ""),
    "panel": ("Panel", ""), "refresh_rate_hz": ("Refresh rate", " Hz"), "battery_mah": ("Battery", " mAh"),
    "battery_hours": ("Battery life", " hours"), "battery_days": ("Battery life", " days"), "camera_mp": ("Camera", " MP"),
    "camera_type": ("Camera type", ""), "video_resolution": ("Video", ""), "network": ("Network", ""), "type": ("Type", ""),
    "device_type": ("Device type", ""), "platform": ("Platform", ""), "connectivity": ("Connectivity", ""),
    "noise_cancelling": ("Noise cancelling", ""), "gps": ("Built-in GPS", ""), "smart": ("Smart TV", ""),
    "dpi": ("Sensitivity", " DPI"), "switch": ("Key switch", ""), "material": ("Material", ""), "weight_kg": ("Weight", " kg"),
    "color": ("Colour", ""),
}
# Better when higher / lower, used to point out differences in a comparison.
HIGHER = {"ram_gb": "more RAM", "storage_gb": "more storage", "battery_mah": "a bigger battery", "battery_hours": "longer battery life",
          "battery_days": "longer battery life", "camera_mp": "a higher-resolution camera", "refresh_rate_hz": "a smoother display"}
LOWER = {"weight_kg": "less weight"}

# What a question can be about: (key, pattern, label, specification keys)
ASPECTS = [
    ("price", r"\b(price|cost|costs|how much|rate)\b", "price", []),
    ("stock", r"\b(in stock|stock|available|availability)\b", "availability", []),
    ("battery", r"\bbattery\b", "battery", ["battery_mah", "battery_hours", "battery_days"]),
    ("ram", r"\bram\b", "RAM", ["ram_gb"]),
    ("storage", r"\b(storage|ssd|rom|disk|space)\b", "storage", ["storage_gb", "storage_type"]),
    ("camera", r"\b(camera|megapixels?|photos?)\b", "camera", ["camera_mp", "video_resolution"]),
    ("refresh", r"\brefresh rate\b", "refresh rate", ["refresh_rate_hz"]),
    ("screen", r"\b(screen|display|size)\b", "screen", ["screen_inches", "panel", "resolution", "refresh_rate_hz"]),
    ("colour", r"\bcolou?rs?\b", "colour", ["color"]),
    ("weight", r"\b(weight|weigh|heavy)\b", "weight", ["weight_kg"]),
    ("processor", r"\b(processor|cpu|chip)\b", "processor", ["processor"]),
    ("graphics", r"\b(graphics?|gpu)\b", "graphics", ["gpu"]),
]

# Specifications that settle whether a product has a feature. When one of them
# is present and does not match, the answer is a definite "no".
FEATURE_SPECS = {
    "wireless": ["connectivity"], "wired": ["connectivity"], "noise cancelling": ["noise_cancelling"], "gps": ["gps"],
    "5g": ["network"], "4k": ["resolution", "video_resolution"], "oled": ["panel"],
}

GLOSSARY = [
    (r"\bram\b", "RAM", "RAM is short-term memory. More RAM lets a device keep more apps open without slowing down. 8 GB suits everyday use; 16 GB or more is better for gaming, design and heavy multitasking."),
    (r"\b(storage|ssd)\b", "Storage", "Storage keeps your files, photos and apps. An SSD is the fast kind: it starts programs much quicker than an older hard disk. 256 GB is enough for documents and browsing; choose 512 GB or more for games and videos."),
    (r"\b(processor|cpu)\b", "Processor", "The processor does the computing. For study and office work an Intel Core i5 or AMD Ryzen 5 class chip is comfortable; games and video editing benefit from i7 or Ryzen 7."),
    (r"\b(gpu|graphics card|dedicated graphics|graphics)\b", "Graphics (GPU)", "The graphics chip draws the picture. Integrated graphics handle browsing, study and video. Dedicated graphics, such as NVIDIA RTX, are needed for modern games and 3D work."),
    (r"\bamoled\b", "AMOLED", "AMOLED screens light every pixel separately, so blacks are truly black and colours look vivid. They are common on phones and watches."),
    (r"\bqled\b", "QLED", "QLED is an LED screen with a quantum-dot layer for brighter, richer colour. It is a good choice for bright rooms and costs less than OLED."),
    (r"\boled\b", "OLED", "OLED screens light every pixel separately, giving perfect blacks and strong contrast. They look best in darker rooms and usually cost more."),
    (r"\bmini led\b", "Mini LED", "Mini LED screens use thousands of tiny backlights, so they are very bright with better contrast than ordinary LED."),
    (r"\b(4k|uhd)\b", "4K", "4K means about 3840 x 2160 pixels, four times Full HD. The difference is easiest to see on screens of 50 inches or more."),
    (r"\bfull hd\b", "Full HD", "Full HD is 1920 x 1080 pixels. It is sharp enough for laptops and for TVs up to about 43 inches."),
    (r"\bhdr\b", "HDR", "HDR shows a wider range between dark and bright, so films keep detail in shadows and highlights."),
    (r"\brefresh rate\b|\b\d+ ?hz\b", "Refresh rate", "The refresh rate is how many times per second the screen updates. 60 Hz is normal; 120 Hz or more makes games and scrolling look smoother."),
    (r"\b(noise cancell?ing|noise cancell?ation|anc)\b", "Noise cancelling", "Active noise cancelling uses microphones to reduce steady outside sounds such as engines and fans. It is most useful when travelling or working in a noisy place."),
    (r"\bmah\b", "mAh", "mAh is battery capacity. More is generally longer-lasting; 5000 mAh usually gets a phone through a full day."),
    (r"\b5g\b", "5G", "5G is the mobile network after 4G, with faster downloads where it is available. A 5G phone also works on 4G."),
    (r"\bfast charging\b", "Fast charging", "Fast charging fills a battery in a fraction of the usual time. You need a charger that supports it."),
    (r"\bmirrorless\b", "Mirrorless camera", "Mirrorless cameras have changeable lenses like a DSLR but no mirror inside, so they are smaller and good at video."),
    (r"\bdslr\b", "DSLR", "A DSLR uses a mirror and an optical viewfinder. It is larger than a mirrorless camera but has long battery life and many affordable lenses."),
    (r"\bmechanical keyboard\b", "Mechanical keyboard", "Each key has its own switch, which gives a clearer feel and longer life. Many gamers and typists prefer it."),
    (r"\bdpi\b", "DPI", "DPI is mouse sensitivity: a higher value moves the pointer further for the same hand movement. Most people use 800 to 1600."),
    (r"\b(water ?proof|water resistant|water resistance)\b", "Water resistance", "Water-resistant devices survive splashes or rain, and some survive short immersion. The exact protection differs between models."),
    (r"\bgps\b", "GPS", "Built-in GPS lets a watch record your route and distance without carrying a phone."),
]


def rupees(value) -> str:
    return f"Rs {float(value):,.0f}"


def spec_text(key: str, value) -> str:
    if isinstance(value, bool):
        return "yes" if value else "no"
    if key == "storage_gb" and float(value) >= 1024:
        return f"{float(value) / 1024:g} TB"
    unit = SPEC_LABELS.get(key, ("", ""))[1]
    text = f"{value:g}" if isinstance(value, float) else str(value)
    return text + unit


def spec_label(key: str) -> str:
    return SPEC_LABELS.get(key, (key.replace("_", " ").capitalize(), ""))[0]


def find_aspects(text: str) -> list[str]:
    return [key for key, pattern, _, _ in ASPECTS if re.search(pattern, text)]


def find_terms(text: str) -> list[tuple[str, str]]:
    """Glossary entries named in the text, in the order they appear."""
    hits = []
    for pattern, title, explanation in GLOSSARY:
        match = re.search(pattern, text)
        if match:
            hits.append((match.start(), title, explanation))
    return [(title, explanation) for _, title, explanation in sorted(hits)]


# ---------------------------------------------------------------- questions about one product
def availability(product: dict) -> str:
    return f"in stock ({product['stock_quantity']} available)" if product["is_available"] else "currently out of stock"


def answer_aspect(product: dict, aspect: str) -> str:
    name, specs = product["name"], product["specifications"] or {}
    if aspect == "price":
        return f"{name} costs {rupees(product['price'])}."
    if aspect == "stock":
        return f"{name} is {availability(product)}."
    label, keys = next((a[2], a[3]) for a in ASPECTS if a[0] == aspect)
    found = [f"{spec_label(k).lower() if k != 'ram_gb' else 'RAM'} {spec_text(k, specs[k])}" for k in keys if k in specs]
    if aspect == "battery" and not found and "long battery" in (product["features"] or []):
        found = ["long battery life"]
    if not found:
        return f"The listing of {name} does not give its {label}, so I cannot confirm it."
    return f"{name}: {', '.join(found)}."


def answer_feature(product: dict, feature: str) -> str:
    name, specs = product["name"], product["specifications"] or {}
    if _check({"kind": "feature", "feature": feature}, product):
        return f"Yes, {name} is listed with: {feature}."
    if any(key in specs for key in FEATURE_SPECS.get(feature, [])):
        key = next(k for k in FEATURE_SPECS[feature] if k in specs)
        return f"No. {name} is listed with {spec_label(key).lower()}: {spec_text(key, specs[key])}."
    return f"The listing of {name} does not mention {feature}, so I cannot confirm it."


def answer_spec(product: dict, spec: dict) -> str:
    name, specs = product["name"], product["specifications"] or {}
    if spec["key"] not in specs:
        return f"The listing of {name} does not give its {spec_label(spec['key']).lower()}, so I cannot confirm it."
    actual = f"{spec_label(spec['key'])}: {spec_text(spec['key'], specs[spec['key']])}"
    return f"{'Yes' if _check({'kind': 'spec', 'spec': spec}, product) else 'No'}. {name} has {actual}."


def overview(product: dict) -> str:
    specs = product["specifications"] or {}
    lines = [f"{product['name']} costs {rupees(product['price'])} and is {availability(product)}."]
    if product["description"]:
        lines.append(product["description"])
    details = [f"{spec_label(k)}: {spec_text(k, specs[k])}" for k in SPEC_LABELS if k in specs]
    if details:
        lines.append("Key details: " + "; ".join(details[:6]) + ".")
    if product["features"]:
        lines.append("Features: " + ", ".join(product["features"]) + ".")
    return "\n".join(lines)


# ---------------------------------------------------------------- comparison
def compare(products: list[dict]) -> dict:
    """Table rows for 2-3 products, and what speaks for each of them."""
    specs = [p["specifications"] or {} for p in products]
    rows = [
        {"label": "Price", "values": [rupees(p["price"]) for p in products]},
        {"label": "Availability", "values": ["In stock" if p["is_available"] else "Out of stock" for p in products]},
        {"label": "Brand", "values": [p["brand"] or "Not listed" for p in products]},
    ]
    keys = [k for k in SPEC_LABELS if any(k in s for s in specs)]
    rows += [{"label": spec_label(k), "values": [spec_text(k, s[k]) if k in s else "Not listed" for s in specs]} for k in keys]
    features = [set(p["features"] or []) for p in products]
    rows.append({"label": "Features", "values": [", ".join(p["features"] or []) or "Not listed" for p in products]})
    for row in rows:
        row["different"] = len(set(row["values"])) > 1

    strengths = []
    prices = [float(p["price"]) for p in products]
    for i, product in enumerate(products):
        points = []
        if prices[i] == min(prices) and prices.count(prices[i]) == 1:
            points.append(f"the lowest price ({rupees(prices[i])})")
        for better, table in ((max, HIGHER), (min, LOWER)):
            for key, phrase in table.items():
                if all(key in s for s in specs):
                    values = [float(s[key]) for s in specs]
                    if values[i] == better(values) and values.count(values[i]) == 1:
                        points.append(f"{phrase} ({spec_text(key, specs[i][key])})")
        only_here = sorted(features[i] - set().union(*(f for j, f in enumerate(features) if j != i)))
        if only_here:
            points.append("features only it lists: " + ", ".join(only_here[:3]))
        strengths.append({"name": product["name"], "points": points})
    return {"rows": rows, "strengths": strengths}
