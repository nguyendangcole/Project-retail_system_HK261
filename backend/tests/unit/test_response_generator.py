"""Unit tests for the Qwen generator that need no model weights."""
from __future__ import annotations

import pytest
import torch
from types import SimpleNamespace

from ai.rag.generation.prompts import build_answer_messages, is_vietnamese
from ai.rag.generation.answering import cited_knowledge_answer, validate_knowledge_answer
from ai.rag.generation.response_generator import QwenResponseGenerator, resolve_dtype

CPU = torch.device("cpu")


def test_explicit_dtype_names() -> None:
    assert resolve_dtype("bf16", CPU) is torch.bfloat16
    assert resolve_dtype("float32", CPU) is torch.float32
    with pytest.raises(ValueError):
        resolve_dtype("int4", CPU)


@pytest.mark.parametrize(("native_bf16", "expected"), [(False, torch.float32), (True, torch.bfloat16)])
def test_auto_dtype_on_cpu_avoids_emulated_bfloat16(monkeypatch, native_bf16, expected) -> None:
    monkeypatch.setattr(torch.cpu, "_is_avx512_bf16_supported", lambda: native_bf16, raising=False)
    monkeypatch.setattr(torch.cpu, "_is_amx_tile_supported", lambda: False, raising=False)
    assert resolve_dtype("auto", CPU) is expected


def test_mock_mode_has_no_completion() -> None:
    llm = QwenResponseGenerator(mock_mode=True)
    assert llm.complete([{"role": "user", "content": "hi"}]) == ""


def _generator_returning(text: str) -> QwenResponseGenerator:
    """A generator whose model 'answers' `text`, without loading weights."""
    llm = QwenResponseGenerator(mock_mode=True)
    llm.mock_mode, llm.model, llm.tokenizer = False, object(), object()
    llm.complete = lambda messages, **kwargs: text
    return llm


@pytest.mark.parametrize("output", ["[1]", "", " [1] [2]. "])
def test_answer_without_words_falls_back_to_template(output: str) -> None:
    products = [{"name": "Knit dress", "product_type": "Dress", "color": "Grey"}]
    answer = _generator_returning(output).generate_answer("wool dress", products)
    assert answer == "Here are the 1 closest product(s) in our catalog, for example Knit dress (Dress in Grey)."
    answer = _generator_returning(output).generate_answer("váy len", products)
    assert answer == "Đây là 1 sản phẩm gần nhất mình tìm được trong catalog, ví dụ Knit dress (Dress, màu Grey)."


def test_real_answer_with_citation_is_kept() -> None:
    llm = _generator_returning("Hàng giảm giá trên 50% không được đổi trả [1].")
    answer = llm.generate_answer("hàng sale đổi được không", [], [{"content": "..."}])
    assert answer == "Hàng giảm giá trên 50% không được đổi trả [1]."


def test_citation_rule_only_when_excerpts_are_given() -> None:
    products = [{"name": "Knit dress"}]
    product_only = build_answer_messages("wool dress", products)
    with_policy = build_answer_messages("wool dress", products, [{"content": "Đổi trả 30 ngày."}])
    assert "[1]" not in " ".join(m["content"] for m in product_only)
    assert "number in brackets" in with_policy[-1]["content"]
    assert "[1] " in with_policy[-1]["content"]  # the numbered excerpt itself


def test_mock_mode_answers_from_policy_excerpt() -> None:
    llm = QwenResponseGenerator(mock_mode=True)
    answer = llm.generate_answer("hàng sale đổi được không", [], [{"content": "Không đổi hàng sale."}])
    assert answer == "Không đổi hàng sale. [1]"


def test_knowledge_answer_retries_then_falls_back_to_a_valid_citation() -> None:
    llm = _generator_returning("The policy allows returns.")
    citation = SimpleNamespace(
        citation_id=1,
        breadcrumb="Returns",
        merged_content="Full-price items can be returned within 30 days.",
    )
    answer = llm.generate_knowledge_answer(
        "What is the return policy?", "[1] Returns\nFull-price items can be returned within 30 days.", [citation]
    )
    assert "[1]" in answer
    assert "30 days" in answer


def test_knowledge_answer_keeps_a_valid_inline_citation() -> None:
    llm = _generator_returning("Full-price items can be returned within 30 days [1].")
    citation = SimpleNamespace(citation_id=1, breadcrumb="Returns", merged_content="30 days")
    answer = llm.generate_knowledge_answer("What is the return policy?", "[1] Returns\n30 days", [citation])
    assert answer == "Full-price items can be returned within 30 days [1]."


def test_refusal_gate_skips_llm_when_no_citable_evidence() -> None:
    calls = 0

    def complete(_messages):
        nonlocal calls
        calls += 1
        return "Invented answer [1]."

    answer = cited_knowledge_answer(complete, "What is the return policy?", "", [])
    assert calls == 0
    assert "could not find" in answer.lower()


def test_answer_validator_rejects_refusal_despite_evidence() -> None:
    citation = SimpleNamespace(citation_id=1, merged_content="Returns are allowed within 30 days.")
    verdict = validate_knowledge_answer("I could not find that information.", [citation])
    assert not verdict.valid
    assert verdict.reason == "refusal_despite_evidence"


def test_answer_validator_rejects_number_absent_from_cited_source() -> None:
    citation = SimpleNamespace(citation_id=1, merged_content="Returns are allowed within 30 days.")
    verdict = validate_knowledge_answer("Returns are allowed within 45 days [1].", [citation])
    assert not verdict.valid
    assert verdict.reason == "unsupported_numeric_claim"


def test_answer_validator_accepts_supported_number_and_non_first_citation() -> None:
    citation = SimpleNamespace(citation_id=2, merged_content="Returns are allowed within 30 days.")
    verdict = validate_knowledge_answer("Returns are allowed within 30 days [2].", [citation])
    assert verdict.valid


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Quần jean nam, trả góp được không?", True),
        ("quan jean nam co tra gop khong", True),
        ("black leggings", False),
        ("I want a black dress, what is the return policy?", False),
    ],
)
def test_is_vietnamese(text: str, expected: bool) -> None:
    assert is_vietnamese(text) is expected


def test_vietnamese_question_gets_vietnamese_instruction() -> None:
    messages = build_answer_messages(
        "Quần jean nam, trả góp được không?", [{"name": "Hayes"}], [{"content": "Trả góp 0%."}]
    )
    closing = messages[-1]["content"].rsplit("\n\n", 1)[-1]
    assert closing.startswith("Hãy trả lời khách bằng tiếng Việt")
    assert "ngoặc vuông" in closing


def test_general_chat_retries_then_uses_cited_policy_fallback() -> None:
    llm = _generator_returning("Returns are available.")
    answer = llm.generate_answer(
        "What is the return policy?",
        [],
        [{"content": "Returns are allowed within 30 days."}],
    )
    assert "[1]" in answer
    assert "30 days" in answer
