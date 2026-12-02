"""An answer the token limit cuts off ends at its last finished sentence, never mid-word."""
from __future__ import annotations

import json

import httpx
import pytest

from ai.rag.generation.answering import finished_part, stream_finished_sentences
from ai.rag.generation.ollama_generator import OllamaResponseGenerator

CUT_LIST = (
    "Dưới đây là các lựa chọn phù hợp:\n\n"
    "1. **Men's trousers (MOTR26A004)** – màu đen, chống nhăn.\n"
    "2. **Men's stretch trousers (MOTR26A005)** – co giãn.\n"
    "3. **Quần tây đen (SKU: MOTR2"
)


@pytest.mark.parametrize(
    ("text", "kept"),
    [
        (CUT_LIST, CUT_LIST[: CUT_LIST.index("\n3.")]),
        ("Màu đen hợp với áo sơ mi. Quần slim-fit thì ôm và", "Màu đen hợp với áo sơ mi."),
        ("Dưới đây là:\n5. **Quần", "Dưới đây là:"),  # "5." starts an item, it ends nothing
        ("Giá chỉ 399.000₫ cho mẫu", "Giá chỉ 399.000₫ cho mẫu…"),  # nothing finished: keep it
        ("", ""),
    ],
)
def test_finished_part(text: str, kept: str) -> None:
    assert finished_part(text) == kept


def _chunks(text: str, done_reason: str, size: int = 3) -> list[tuple[str, str | None]]:
    pieces = [text[i : i + size] for i in range(0, len(text), size)]
    return [(p, None) for p in pieces] + [("", done_reason)]


def test_stream_keeps_a_finished_answer_whole() -> None:
    text = "Có 2 mẫu hợp với bạn. Mẫu MOTR26A004 chống nhăn, giá 599.000₫"
    assert "".join(stream_finished_sentences(_chunks(text, "stop"))) == text


def test_stream_drops_the_tail_the_limit_cut_off() -> None:
    streamed = list(stream_finished_sentences(_chunks(CUT_LIST, "length")))
    assert "".join(streamed).rstrip() == finished_part(CUT_LIST)
    assert len(streamed) > 1  # still streamed sentence by sentence, not all at the end


def test_stream_cut_before_any_sentence_ends_keeps_the_text() -> None:
    assert "".join(stream_finished_sentences(_chunks("Mẫu quần tây đen", "length"))) == "Mẫu quần tây đen…"


def _ollama(content: str, done_reason: str) -> OllamaResponseGenerator:
    """A generator talking to a fake Ollama that answers `content`, stopped by `done_reason`."""

    def handler(request: httpx.Request) -> httpx.Response:
        done = {"message": {"content": ""}, "done": True, "done_reason": done_reason}
        if json.loads(request.content)["stream"]:
            lines = [{"message": {"content": text}, "done": False} for text, _ in _chunks(content, "")[:-1]]
            return httpx.Response(200, text="\n".join(json.dumps(line) for line in [*lines, done]))
        return httpx.Response(200, json={**done, "message": {"content": content}})

    client = httpx.Client(base_url="http://ollama", transport=httpx.MockTransport(handler))
    llm = OllamaResponseGenerator(mock_mode=True, client=client, base_url="http://ollama")
    llm.mock_mode = False  # mock_mode=True above only skips the startup model check
    return llm


PRODUCTS = [{"name": "Men's trousers", "sku": "MOTR26A004"}]


@pytest.mark.parametrize("done_reason", ["length", "stop"])
def test_ollama_answer_trims_only_when_the_limit_stopped_it(done_reason: str) -> None:
    text = "Mẫu MOTR26A004 hợp với bạn. Mẫu thứ hai thì"
    answer = _ollama(text, done_reason).generate_answer("quần tây đen", PRODUCTS)
    assert answer == (finished_part(text) if done_reason == "length" else text)


def test_ollama_stream_answer_trims_when_the_limit_stopped_it() -> None:
    text = "Mẫu MOTR26A004 hợp với bạn. Mẫu thứ hai thì"
    streamed = "".join(_ollama(text, "length").stream_answer("quần tây đen", PRODUCTS))
    assert streamed.rstrip() == "Mẫu MOTR26A004 hợp với bạn."


def test_json_completions_are_never_trimmed() -> None:
    raw = '{"route": "product", "product_queries": ["black trousers"'
    assert _ollama(raw, "length").complete([{"role": "user", "content": "q"}]) == raw
