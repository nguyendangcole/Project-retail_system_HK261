"""Qwen LLM Response Generator for Retail Product Assistant.

Loads Qwen model once and performs grounded, natural-language retail shopping answer generation
from user queries and retrieved product context.
"""
from __future__ import annotations

import logging
from typing import Any

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

from ai.common.device import get_optimal_device
from .prompts import (
    SYSTEM_PROMPT,
    build_knowledge_qa_messages,
    build_product_context,
    template_knowledge_answer,
)

logger = logging.getLogger("retail_system.ai.rag.generation")


class QwenResponseGenerator:
    """Generates natural language shopping advice grounded strictly on retrieved product metadata."""

    def __init__(
        self,
        model_name: str = "Qwen/Qwen2.5-1.5B-Instruct",
        device: str = "auto",
        max_new_tokens: int = 300,
        temperature: float = 0.3,
        mock_mode: bool = False,
        dtype: Any = torch.float16,
    ) -> None:
        self.model_name = model_name
        self.max_new_tokens = max_new_tokens
        self.temperature = temperature
        self.mock_mode = mock_mode

        if self.mock_mode:
            logger.info("Initializing QwenResponseGenerator in MOCK MODE (no weights loaded).")
            self.tokenizer = None
            self.model = None
            self.device = torch.device("cpu")
            return

        self.device = get_optimal_device(device)
        if self.device.type == "cpu":
            import os
            num_threads = min(os.cpu_count() or 4, 8)
            torch.set_num_threads(num_threads)
            logger.info(f"Set PyTorch CPU threads to {num_threads} for fast generation.")

        logger.info(f"Loading Qwen model '{self.model_name}' on device: {self.device}...")

        self.tokenizer = AutoTokenizer.from_pretrained(
            self.model_name,
            trust_remote_code=True,
        )

        if self.device.type == "cpu":
            self.model = AutoModelForCausalLM.from_pretrained(
                self.model_name,
                trust_remote_code=True,
            ).to(self.device)
        else:
            self.model = AutoModelForCausalLM.from_pretrained(
                self.model_name,
                torch_dtype=dtype,
                trust_remote_code=True,
            ).to(self.device)
        self.model.eval()

        logger.info(f"Qwen model '{self.model_name}' loaded successfully on {self.device}.")

    def generate_answer(self, query: str, products: list[dict[str, Any]]) -> str:
        """Generate a grounded natural-language shopping response.

        Args:
            query: The customer's original search query.
            products: List of retrieved product metadata dictionaries.

        Returns:
            Grounded natural language answer string.
        """
        if not products:
            return "I couldn't find a matching product in the current catalog."

        product_context = build_product_context(products)

        if self.mock_mode or self.model is None or self.tokenizer is None:
            # Deterministic grounded fallback response for mock/test mode
            first_name = products[0].get("name") or products[0].get("product_name") or products[0].get("sku", "the product")
            category = products[0].get("product_type") or products[0].get("category", "item")
            color = products[0].get("color") or products[0].get("color_family", "")
            color_str = f" in {color}" if color else ""
            return (
                f"I found {len(products)} matching option(s) for your request. "
                f"You may like {first_name} ({category}{color_str})."
            )

        user_content = (
            f"Customer Request: {query}\n\n"
            f"Available Products in Catalog:\n{product_context}\n\n"
            f"Please answer the customer's request using ONLY the available product data above."
        )

        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ]

        return self.complete(messages)

    def generate_knowledge_answer(
        self,
        query: str,
        context_text: str,
        citations: list[Any] | None = None,
    ) -> str:
        """Generate a grounded store policy response citing source indices [1], [2]...

        Args:
            query: The customer's policy or FAQ question.
            context_text: Formatted context string with numbered citation headings [1], [2]...
            citations: Provenance metadata for citations (used for mock fallback).

        Returns:
            Grounded answer string with inline citation numbers.
        """
        if self.mock_mode or self.model is None or self.tokenizer is None:
            return template_knowledge_answer(query, context_text, citations)

        messages = build_knowledge_qa_messages(query, context_text)
        return self.complete(messages)

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        max_new_tokens: int | None = None,
        temperature: float | None = None,
    ) -> str:
        """Complete raw chat messages with the loaded model."""
        if self.mock_mode or self.model is None or self.tokenizer is None:
            return ""

        tokens_to_gen = max_new_tokens or self.max_new_tokens
        temp = temperature if temperature is not None else self.temperature

        # Apply chat template with thinking disabled if supported
        try:
            text = self.tokenizer.apply_chat_template(
                messages,
                tokenize=False,
                add_generation_prompt=True,
                enable_thinking=False,
            )
        except TypeError:
            text = self.tokenizer.apply_chat_template(
                messages,
                tokenize=False,
                add_generation_prompt=True,
            )

        model_inputs = self.tokenizer([text], return_tensors="pt").to(self.device)

        with torch.no_grad():
            generated_ids = self.model.generate(
                **model_inputs,
                max_new_tokens=tokens_to_gen,
                do_sample=temp > 0,
                temperature=temp if temp > 0 else None,
                top_p=0.9 if temp > 0 else None,
                pad_token_id=self.tokenizer.eos_token_id,
            )

        # Extract only newly generated tokens
        input_len = model_inputs.input_ids.shape[1]
        output_ids = generated_ids[0][input_len:]
        response = self.tokenizer.decode(output_ids, skip_special_tokens=True).strip()

        return response
