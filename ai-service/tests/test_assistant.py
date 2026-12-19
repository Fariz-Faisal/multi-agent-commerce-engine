"""
AI Shopping Assistant (Module 6): whole conversations against the seeded
database. Every reply is checked against catalogue data.
"""
import json

import pytest

from app import db
from app.orchestration.runner import run_task
from app.schemas import AssistantInput


class Chat:
    """Sends messages the way Express does: the returned context goes into the next message."""

    def __init__(self, **first):
        self.context, self.extra = {}, first

    def say(self, message):
        task_input = AssistantInput(message=message, context=self.context, **self.extra).model_dump()
        self.extra = {k: v for k, v in self.extra.items() if k == "signals"}
        self.result = run_task("shopping_assistant", task_input, task_id=1)
        assert self.result["status"] == "COMPLETED", self.result["error"]
        out = self.result["output"]
        self.context = json.loads(json.dumps(out["context"]))  # it is stored as JSON
        return out


def names(out):
    return [p["name"] for p in out["products"]]


def product_id(name):
    return db.fetch_one("SELECT id FROM products WHERE name = %s", (name,))["id"]


# ---------------------------------------------------------------- understanding requirements
def test_requirements_are_collected_over_several_messages():
    chat = Chat()
    first = chat.say("I need something with good battery life")
    assert first["intent"] == "ask" and "Laptops" in first["quickReplies"] and not first["products"]
    second = chat.say("laptops")
    assert second["intent"] == "find" and "budget" in second["reply"]
    chat.say("under 200k")
    last = chat.say("from HP")
    assert last["products"]
    assert all(p["brand"] == "HP" and p["price"] <= 200000 and p["category"]["slug"] == "laptops" for p in last["products"])
    assert "long battery" in last["reply"]


def test_search_and_relaxation_agents_are_reused():
    chat = Chat()
    chat.say("gaming laptop under 200000 with 16gb ram")
    assert chat.result["agents_involved"] == ["dialogue_understanding", "orchestrator", "product_search", "shopping_assistant"]
    widened = chat.say("apple laptop under 100000")
    assert "query_relaxation" in chat.result["agents_involved"]
    assert "widened" in widened["reply"] and all(p["category"]["slug"] == "laptops" for p in widened["products"])


def test_bare_number_answers_the_budget_question():
    chat = Chat()
    chat.say("laptop")
    out = chat.say("150000")
    assert out["products"] and all(p["price"] <= 150000 for p in out["products"])


def test_no_budget_limit_is_respected():
    chat = Chat()
    chat.say("gaming laptop under 180000")
    out = chat.say("no budget limit")
    assert any(p["price"] > 180000 for p in out["products"])
    assert "What is your budget" not in out["reply"]
    assert "What is your budget" not in chat.say("with 16gb ram")["reply"]


def test_cheaper_and_more_expensive():
    chat = Chat()
    price = chat.say("gaming laptop")["products"][0]["price"]
    assert all(p["price"] < price for p in chat.say("something cheaper")["products"])
    price = chat.say("gaming laptop under 200000")["products"][0]["price"]
    assert all(p["price"] > price for p in chat.say("something better")["products"])


def test_show_more_gives_other_products_until_the_end():
    chat = Chat()
    seen = names(chat.say("laptops"))
    for _ in range(3):
        page = names(chat.say("show more"))
        assert page and not set(page) & set(seen)
        seen += page
    assert chat.say("show more")["products"] == []


def test_a_new_category_starts_a_new_request():
    chat = Chat()
    chat.say("samsung phone under 100000")
    out = chat.say("show me laptops")
    assert all(p["category"]["slug"] == "laptops" for p in out["products"])
    assert out["context"]["requirements"]["brands"] == [] and out["context"]["requirements"]["max_price"] is None


def test_good_camera_means_a_phone_wish_not_a_camera():
    out = Chat().say("phone with a good camera")
    assert all(p["category"]["slug"] == "smartphones" and p["specifications"]["camera_mp"] >= 50 for p in out["products"])
    assert Chat().say("camera for vlogging")["products"][0]["category"]["slug"] == "cameras"


def test_reply_says_when_products_miss_a_wish():
    out = Chat().say("gaming laptop under 200000 with 16gb ram")
    assert any(p["relevance"]["unmatched"] for p in out["products"])
    assert "close alternatives" in out["reply"]


def test_impossible_budget_is_answered_honestly():
    out = Chat().say("laptop under 5000")
    assert "nothing in stock" in out["reply"]
    assert all(p["category"]["slug"] == "laptops" for p in out["products"])


def test_only_products_in_stock_are_suggested():
    chat = Chat()
    for message in ("google phone", "garmin watch", "show more"):
        assert all(p["isAvailable"] for p in chat.say(message)["products"])


# ---------------------------------------------------------------- questions about products
@pytest.mark.parametrize("message,expected", [
    ("does the sony wh-1000xm5 have noise cancelling?", "Yes, Sony WH-1000XM5"),
    ("does the jbl tune 520bt have noise cancelling?", "No. JBL Tune 520BT"),
    ("how much is the iphone 16?", "Rs 339,999"),
    ("is the pixel 9 in stock?", "out of stock"),
    ("does the lenovo ideapad slim 3 have 16gb ram?", "No. Lenovo IdeaPad Slim 3 has RAM: 8 GB"),
    ("what is the weight of the jbl tune 520bt?", "cannot confirm"),
    ("is the samsung galaxy a16 water resistant?", "cannot confirm"),
    ("how is the camera of the galaxy s25?", "50 MP"),
])
def test_answers_come_from_the_listing(message, expected):
    out = Chat().say(message)
    assert out["intent"] == "question"
    assert expected in out["reply"]


def test_follow_up_questions_remember_the_product():
    chat = Chat()
    listed = names(chat.say("gaming laptop under 250000"))
    second = chat.say("tell me about the second one")
    assert names(second) == [listed[1]]
    assert listed[1] in chat.say("how much is it?")["reply"]
    assert names(chat.say("compare the first two")) == listed[:2]  # the list is still known


def test_question_from_a_product_page():
    chat = Chat(product_id=product_id("Canon EOS R50"))
    assert "Canon EOS R50" in chat.say("how much is it?")["reply"]
    cheaper = chat.say("something cheaper")["products"]
    assert cheaper and all(p["category"]["slug"] == "cameras" and p["price"] < 249999 for p in cheaper)


# ---------------------------------------------------------------- comparison, similar, recommendations, terms
def test_comparison_table_and_strengths():
    chat = Chat()
    out = chat.say("compare iphone 16 and galaxy s25")
    assert [p["name"] for p in out["comparison"]["products"]] == ["Apple iPhone 16", "Samsung Galaxy S25"]
    rows = {r["label"]: r for r in out["comparison"]["rows"]}
    assert rows["Price"]["values"] == ["Rs 339,999", "Rs 289,999"] and rows["Price"]["different"]
    assert rows["RAM"]["values"] == ["8 GB", "12 GB"]
    assert "Samsung Galaxy S25: the lowest price" in out["reply"]
    assert names(chat.say("which one is better?")) == names(out)


def test_comparison_without_products_asks_which():
    assert Chat().say("compare")["intent"] == "ask"


def test_similar_uses_the_recommendation_agent():
    chat = Chat()
    out = chat.say("show me a phone like the pixel 9")
    assert chat.result["agents_involved"] == ["dialogue_understanding", "orchestrator", "recommendation", "shopping_assistant"]
    assert all(p["category"]["slug"] == "smartphones" and p["name"] != "Google Pixel 9" for p in out["products"])


def test_personal_suggestions_use_the_customer_profile():
    signals = {"interactions": [{"product_id": product_id("Canon EOS R50"), "type": "view", "age_days": 0}]}
    chat = Chat(signals=signals)
    out = chat.say("suggest something for me")
    assert "preference_analysis" in chat.result["agents_involved"]
    assert out["products"][0]["category"]["slug"] == "cameras"


@pytest.mark.parametrize("message,title", [
    ("what is AMOLED?", "AMOLED:"), ("what does noise cancelling mean?", "Noise cancelling:"),
    ("difference between oled and qled", "QLED:"), ("explain refresh rate", "Refresh rate:"),
])
def test_terms_are_explained(message, title):
    out = Chat().say(message)
    assert out["intent"] == "explain" and title in out["reply"]


# ---------------------------------------------------------------- other messages
@pytest.mark.parametrize("message,intent", [
    ("hello", "greeting"), ("assalam o alaikum", "greeting"), ("thanks", "thanks"), ("what can you do", "help"),
    ("where is my order", "service"), ("recipe for biryani", "unknown"), ("?", "unknown"), ("1234567", "unknown"),
    ("<script>alert(1)</script>", "unknown"), ("the last one", "unknown"),
])
def test_other_messages(message, intent):
    out = Chat().say(message)
    assert out["intent"] == intent and out["reply"] and not out["products"]


def test_start_over_forgets_everything():
    chat = Chat()
    chat.say("hp laptop under 200000")
    out = chat.say("start over")
    assert out["context"]["requirements"] is None and out["context"]["shown"] == []


def test_products_removed_since_the_last_message_are_ignored():
    chat = Chat()
    chat.context = {"shown": [999999], "focus": 999998}
    assert chat.say("how much is it?")["intent"] == "unknown"


@pytest.mark.parametrize("task_input", [{}, {"message": "   "}, {"message": "x" * 501}, {"message": "hi", "product_id": 0}])
def test_invalid_input(client, auth_headers, task_input):
    res = client.post("/workflows/run", json={"task_type": "shopping_assistant", "input": task_input}, headers=auth_headers)
    assert res.status_code == 422
