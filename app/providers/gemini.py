"""Google Gemini free tier via the google-genai SDK. Native JSON mode."""
from __future__ import annotations

import logging
import time

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types

from app import allowance, config
from app.providers.base import (
    Provider,
    ProviderConfigError,
    ProviderError,
    ProviderRateLimited,
    ProviderTimeout,
)
from app.providers.pacing import acquire_slot

logger = logging.getLogger("quietshelf.gemini")


def _thinking(model: str) -> genai_types.ThinkingConfig | None:
    """How much the model may think before it answers. We ask for copy and
    extraction, not reasoning; left at its default, gemini-flash-latest spent
    11,553 thinking tokens and 95 s on an 865-word script (2026-12-24)."""
    if "2.5-flash" in model:
        return genai_types.ThinkingConfig(thinking_budget=0)  # newer models reject this knob
    if "lite" in model:
        return None  # doesn't think unless asked; "low" made it start
    if "-latest" not in model:
        return None  # named on purpose (Scout's writer): quality first, so its own default
    return genai_types.ThinkingConfig(thinking_level="low")


def can_hurry(model: str) -> bool:
    """Is this a model we leave to think as long as it likes, so asking for less would help?"""
    return _thinking(model) is None and "lite" not in model


class GeminiProvider(Provider):
    name = "gemini"

    def __init__(self, model: str | None = None, hurry: bool = False) -> None:
        self.model = model  # None = the configured default
        self.hurry = hurry  # think little: for a model that just ran out of time

    def validate_config(self) -> None:
        if not config.gemini_api_key():
            raise ProviderConfigError(
                "GEMINI_API_KEY is not set. Get a free key (no card needed) at "
                "https://aistudio.google.com, put it in your .env file, and "
                "restart. Or switch providers with LLM_PROVIDER=groq|ollama."
            )

    def generate(
        self, system_prompt: str, user_content: str, json_mode: bool = True
    ) -> str:
        acquire_slot(self.name)
        client = genai.Client(
            api_key=config.gemini_api_key(),
            http_options=genai_types.HttpOptions(
                timeout=int(config.LLM_TIMEOUT_SECONDS * 1000)  # milliseconds
            ),
        )
        model = self.model or config.model_name("gemini")
        thinking = _thinking(model)
        if self.hurry and can_hurry(model):
            thinking = genai_types.ThinkingConfig(thinking_level="low")

        def ask(thinking_config):
            allowance.gemini_called(model)
            return client.models.generate_content(
                model=model,
                contents=user_content,
                config=genai_types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    response_mime_type="application/json" if json_mode else None,
                    thinking_config=thinking_config,
                ),
            )

        started = time.monotonic()
        try:
            try:
                response = ask(thinking)
            except genai_errors.APIError as exc:
                # "-latest" names move to new models, which may not know this setting.
                if exc.code != 400 or thinking is None or "thinking" not in str(exc).lower():
                    raise
                logger.warning("gemini %s refused our thinking setting; asking without it", model)
                response = ask(None)
        except genai_errors.APIError as exc:
            logger.warning("gemini %s HTTP %s after %.1fs: %.200s", model, exc.code,
                           time.monotonic() - started, getattr(exc, "message", None) or "no message")
            if exc.code == 429:
                allowance.gemini_refused(model, getattr(exc, "details", None))
                raise ProviderRateLimited(str(exc)) from exc
            raise ProviderError(f"Gemini API error (HTTP {exc.code})") from exc
        except httpx.TimeoutException as exc:
            raise ProviderTimeout(str(exc)) from exc
        allowance.gemini_answered(model)
        used = getattr(response, "usage_metadata", None)
        logger.info("gemini %s answered in %.1fs: %s tokens written, %s thinking", model,
                    time.monotonic() - started, getattr(used, "candidates_token_count", None),
                    getattr(used, "thoughts_token_count", None) or 0)
        return response.text or ""
