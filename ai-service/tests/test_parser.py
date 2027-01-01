"""
Query Understanding (rule-based parser) unit tests - no database needed.
"""
import pytest

from app.search.parser import QueryParser, normalize


@pytest.fixture
def parse(vocab):
    parser = QueryParser(vocab)
    return parser.parse


def spec(req, key):
    return next((s for s in req.specs if s["key"] == key), None)


# ---------------------------------------------------------------- numbers
@pytest.mark.parametrize("text,expected", [
    ("under 200,000", "under 200000"),
    ("under 15k", "under 15000"),
    ("1.5 lakh", "150000"),
    ("2 lac", "200000"),
    ("50 thousand", "50000"),
    ("4k tv", "4k tv"),          # resolution, not 4000
])
def test_normalize_numbers(text, expected):
    assert normalize(text) == expected


# ---------------------------------------------------------------- examples from the brief
def test_proposal_example_gaming_laptop(parse):
    req = parse("Show me gaming laptops under 200,000 with 16GB RAM.")
    assert req.category == "laptops"
    assert req.max_price == 200000
    assert "gaming" in req.features
    assert spec(req, "ram_gb") == {"key": "ram_gb", "op": ">=", "value": 16.0, "label": "16GB RAM"}


def test_black_wireless_headphones(parse):
    req = parse("I need black wireless headphones under 15000 with good battery life")
    assert req.category == "headphones"
    assert req.max_price == 15000
    assert req.color == "black"
    assert set(req.features) == {"wireless", "long battery"}


# ---------------------------------------------------------------- price
@pytest.mark.parametrize("query,min_p,max_p", [
    ("phone below 50000", None, 50000),
    ("phone less than 50k", None, 50000),
    ("phone above 100000", 100000, None),
    ("phone between 50k and 1.5 lakh", 50000, 150000),
    ("phone from 40000 to 60000", 40000, 60000),
    ("phone 30000-45000", 30000, 45000),
    ("phone around 100000", 85000, 115000),
    ("phone rs 45000", None, 45000),
    ("laptop up to 2 lakh", None, 200000),
])
def test_price_patterns(parse, query, min_p, max_p):
    req = parse(query)
    assert req.min_price == min_p
    assert req.max_price == max_p


def test_units_are_never_prices(parse):
    req = parse("55 inch 4k tv with 16gb")
    assert req.max_price is None and req.min_price is None


# ---------------------------------------------------------------- specifications
def test_ram_and_storage_are_not_swapped(parse):
    req = parse("mobile with 8gb ram 256gb storage")
    assert spec(req, "ram_gb")["value"] == 8
    assert spec(req, "storage_gb")["value"] == 256


def test_bare_gb_heuristic(parse):
    assert spec(parse("phone 128gb"), "storage_gb")["value"] == 128
    assert spec(parse("phone 12gb"), "ram_gb")["value"] == 12


@pytest.mark.parametrize("query,key,value,op", [
    ("laptop 1tb ssd", "storage_gb", 1024, ">="),
    ("phone 5000mah", "battery_mah", 5000, ">="),
    ("earbuds 30 hours battery", "battery_hours", 30, ">="),
    ("watch with 10 days battery", "battery_days", 10, ">="),
    ("55 inch tv", "screen_inches", 55, "~"),
    ("phone 108mp camera", "camera_mp", 108, ">="),
    ("laptop 144hz", "refresh_rate_hz", 144, ">="),
])
def test_spec_patterns(parse, query, key, value, op):
    s = spec(parse(query), key)
    assert s is not None and s["value"] == value and s["op"] == op


# ---------------------------------------------------------------- vocabulary terms
def test_alternative_category_terms(parse):
    assert parse("mobile").category == "smartphones"
    assert parse("notebook").category == "laptops"
    assert parse("smart tv").category == "televisions"


def test_subtype_from_category_synonym(parse):
    req = parse("earphones")
    assert req.category == "headphones"
    assert req.subtype == "earbuds"
    assert spec(req, "type")["value"] == ["earbuds"]


def test_feature_synonyms_map_to_canonical(parse):
    req = parse("bluetooth headphones with anc")
    assert set(req.features) == {"wireless", "noise cancelling"}


def test_brand_color_and_multiword_brand(parse):
    req = parse("grey samsung phone")
    assert req.brands == ["Samsung"] and req.color == "gray"
    assert parse("zero lifestyle watch").brands == ["Zero Lifestyle"]


def test_price_intent(parse):
    assert parse("cheap earbuds").price_intent == "budget"
    assert parse("premium laptop").price_intent == "premium"


def test_word_boundaries_headphones_is_not_phone(parse):
    assert parse("headphones").category == "headphones"


def test_unknown_words_are_kept_as_keywords(parse):
    req = parse("xyzzy flurb laptop")
    assert req.keywords == ["xyzzy", "flurb"]
    assert req.category == "laptops"


def test_interpretations_explain_everything(parse):
    req = parse("samsung phone under 50000 with 5g")
    text = " | ".join(req.interpretations)
    for part in ("Smartphones", "Samsung", "50,000", "5g"):
        assert part in text


def test_empty_query(parse):
    req = parse("   ")
    assert req.is_empty


# ---------------------------------------------------------------- Roman Urdu
def test_roman_urdu_filler_words_are_ignored(parse):
    req = parse("mujhe gaming laptop chahiye 200000 tak")
    assert req.category == "laptops"
    assert "gaming" in req.features
    assert not {"mujhe", "chahiye", "tak"} & set(req.keywords)
