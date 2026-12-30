"""
Teak AI Server — Flask backend for LLM chatbot, resume tailoring, and live ATS scraping.
Providers:
  - Mistral AI official API (if MISTRAL_API_KEY is set)
  - Hugging Face Router Chat Completions (Mistral instruct models by default)
  - Local Ollama (/api/chat multi-turn endpoint)
Scrapers:
  - Live Greenhouse public job board API (real absolute_url apply links)
  - Optional Lever public postings API
"""

import os
import re
import sys
import json
import html
import base64
import tempfile
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor, as_completed
from html.parser import HTMLParser

import requests
# pyrefly: ignore [missing-import]
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
# pyrefly: ignore [missing-import]
from dotenv import load_dotenv

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

import resume_pdf

IS_VERCEL = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))
BASE_DIR = os.path.abspath(os.path.join(_THIS_DIR, ".."))
# Load .env first, then secrets.env without overriding already-set variables
load_dotenv(os.path.join(BASE_DIR, ".env"), override=False)
load_dotenv(os.path.join(BASE_DIR, "secrets.env"), override=False)

app = Flask(__name__)
CORS(app)

# ---------------------------------------------------------------------------
# Configuration — loaded from environment variables
# ---------------------------------------------------------------------------
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip().strip('"').strip("'")
GROQ_DEFAULT_MODELS = [
    "openai/gpt-oss-120b",
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-20b",
]
GROQ_MODEL = os.getenv("GROQ_MODEL", GROQ_DEFAULT_MODELS[0]).strip().strip('"').strip("'") or GROQ_DEFAULT_MODELS[0]

MISTRAL_API_KEY = os.getenv("MISTRAL_API_KEY", "").strip().strip('"').strip("'")
MISTRAL_MODEL = os.getenv("MISTRAL_MODEL", "mistral-small-latest").strip().strip('"').strip("'")

HF_API_TOKEN = os.getenv("HF_API_TOKEN", "").strip()
HF_DEFAULT_MISTRAL_MODELS = [
    "mistralai/NemoChonk-Nano-95B-A7B-Preview",
    "mistralai/NemoChonk-Flash-422B-A24B-Preview",
    "mistralai/Mistral-Large-4-1T-A52B",
    "dphn/Dolphin-Mistral-24B-Venice-Edition",
]
HF_ENV_MODEL = os.getenv("HF_MODEL", "").strip()
# Prefer configured Mistral model if set; otherwise default to Mistral-7B-Instruct
HF_MODEL = HF_ENV_MODEL if HF_ENV_MODEL else HF_DEFAULT_MISTRAL_MODELS[0]

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "mistral").strip()

_COMPANIES_LOCAL = os.path.join(_THIS_DIR, "companies.json")
_COMPANIES_ROOT = os.path.join(BASE_DIR, "companies.json")
COMPANIES_FILE = _COMPANIES_LOCAL if os.path.exists(_COMPANIES_LOCAL) else _COMPANIES_ROOT

_CACHED_LOCAL = os.path.join(_THIS_DIR, "data", "greenhouse_jobs.json")
_CACHED_ROOT = os.path.join(BASE_DIR, "data", "greenhouse_jobs.json")
CACHED_JOBS_FILE = _CACHED_LOCAL if os.path.exists(_CACHED_LOCAL) else _CACHED_ROOT
RUNTIME_CACHED_JOBS_FILE = os.path.join(tempfile.gettempdir(), "greenhouse_jobs.json") if IS_VERCEL else CACHED_JOBS_FILE

USER_AGENT = "TeakJobBoard/1.0 (+https://github.com)"
DEFAULT_SYSTEM_PROMPT = (
    "You are Teak AI Copilot, a capable, straightforward LLM assistant built into the Teak "
    "job search platform. You can reason, explain concepts, write and debug code, run mock "
    "interviews, critique resumes, draft cover letters or outreach messages, prepare "
    "behavioral/STAR answers, negotiate offers, and answer open-ended questions.\n"
    "Formatting & tone rules:\n"
    "- Be direct, clear, and concise. Skip filler intros, hype, and repetitive closing lines.\n"
    "- NEVER use dashed lines, horizontal rules (---, ***, ___), ASCII dividers, or box borders.\n"
    "- Organize longer answers using clean Markdown headings (## Heading) and subheadings "
    "(### Subheading) with short bullet points or numbered steps.\n"
    "- When job or resume context is provided, ground your advice in it accurately without "
    "inventing facts about the candidate."
)

# ===================================================================
#  Helpers — Ollama discovery & message normalization
# ===================================================================


def get_ollama_models() -> list[str]:
    """Return list of locally available Ollama model names, or empty list if unreachable."""
    try:
        resp = requests.get(f"{OLLAMA_BASE_URL}/api/tags", timeout=2)
        if not resp.ok:
            return []
        data = resp.json()
        return [m.get("name", "") for m in data.get("models", []) if m.get("name")]
    except Exception:
        return []


def normalize_messages(messages: list[dict], system_prompt: str | None = None) -> list[dict]:
    """Sanitize and cap conversation history while preserving the system message."""
    cleaned = []
    if system_prompt:
        cleaned.append({"role": "system", "content": system_prompt})

    body = []
    for msg in messages or []:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role", "")).strip().lower()
        content = str(msg.get("content", "")).strip()
        if role not in ("system", "user", "assistant") or not content:
            continue
        if role == "system" and system_prompt:
            # Append custom system content to the primary system prompt
            cleaned[0]["content"] += f"\n\n{content}"
        else:
            body.append({"role": role, "content": content})

    # Keep the most recent 24 turns to protect context windows
    cleaned.extend(body[-24:])
    return cleaned


def build_chat_system_prompt(context: dict | None = None) -> str:
    """Build system prompt optionally enriched with active job, resume, and pipeline info."""
    prompt = DEFAULT_SYSTEM_PROMPT
    if not isinstance(context, dict):
        return prompt

    sections = []
    active_job = context.get("activeJob")
    if isinstance(active_job, dict) and active_job.get("title"):
        req = "\n".join(f"  - {q}" for q in active_job.get("qualifications", [])[:8])
        des = "\n".join(f"  - {d}" for d in active_job.get("desired", [])[:6])
        job_block = (
            f"Active Job the user is viewing:\n"
            f"- Title: {active_job.get('title')}\n"
            f"- Company: {active_job.get('company', 'Unknown')}\n"
            f"- Location: {active_job.get('location', 'Not specified')}\n"
            f"- ATS: {active_job.get('ats', 'unknown')}\n"
            f"- Apply URL: {active_job.get('url', '')}\n"
            f"- Match Score: {active_job.get('matchScore', 'N/A')}%"
        )
        if req:
            job_block += f"\n- Required Qualifications:\n{req}"
        if des:
            job_block += f"\n- Desired Qualifications:\n{des}"
        sections.append(job_block)

    base_resume = str(context.get("baseResume", "")).strip()
    if base_resume:
        sections.append(f"Candidate's Base Resume:\n{base_resume[:3500]}")

    pipeline = context.get("pipelineSummary")
    if isinstance(pipeline, dict):
        summary = ", ".join(f"{k}: {v}" for k, v in pipeline.items())
        sections.append(f"Application Pipeline Counts: {summary}")

    if sections:
        prompt += "\n\n--- USER WORKSPACE CONTEXT (use when relevant) ---\n" + "\n\n".join(sections)

    return prompt


# ===================================================================
#  LLM Provider Implementations (Multi-turn Chat)
# ===================================================================


def chat_with_mistral(
    messages: list[dict],
    model: str | None = None,
    api_key: str | None = None,
    temperature: float = 0.7,
    max_tokens: int = 1500,
) -> tuple[str, str]:
    """Call official Mistral AI Chat Completions API."""
    key = (api_key or MISTRAL_API_KEY).strip()
    if not key:
        raise RuntimeError("MISTRAL_API_KEY not configured")

    chosen_model = (model or MISTRAL_MODEL or "mistral-small-latest").strip()
    url = "https://api.mistral.ai/v1/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {key}",
    }
    payload = {
        "model": chosen_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    resp = requests.post(url, json=payload, headers=headers, timeout=120)
    if not resp.ok:
        raise RuntimeError(f"Mistral API {resp.status_code}: {resp.text[:300]}")

    data = resp.json()
    choices = data.get("choices") or []
    text = choices[0].get("message", {}).get("content", "") if choices else ""
    if not text:
        raise RuntimeError("Mistral API returned an empty response")
    return text, chosen_model


def chat_with_huggingface(
    messages: list[dict],
    model: str | None = None,
    api_key: str | None = None,
    temperature: float = 0.7,
    max_tokens: int = 1500,
) -> tuple[str, str]:
    """Call Hugging Face OpenAI-compatible Chat Completions Router."""
    token = (api_key or HF_API_TOKEN).strip()
    url = "https://router.huggingface.co/v1/chat/completions"
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    candidates = []
    if model and model.strip():
        candidates.append(model.strip())
    for m in HF_DEFAULT_MISTRAL_MODELS:
        if m not in candidates:
            candidates.append(m)
    if HF_MODEL and HF_MODEL not in candidates:
        candidates.append(HF_MODEL)

    last_err = None
    for candidate_model in candidates:
        payload = {
            "model": candidate_model,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=120)
        except requests.RequestException as e:
            raise RuntimeError(f"HuggingFace connection error: {e}")

        if resp.ok:
            data = resp.json()
            choices = data.get("choices") or []
            text = choices[0].get("message", {}).get("content", "") if choices else ""
            if text:
                return text, candidate_model
            last_err = f"HuggingFace ({candidate_model}) returned empty response"
            continue

        body = resp.text[:300]
        if resp.status_code == 402:
            raise RuntimeError(
                f"HuggingFace Inference credits exhausted (402) for {candidate_model}. "
                f"Either add credits on huggingface.co/settings/billing/payment, "
                f"configure MISTRAL_API_KEY, or run Ollama locally (`ollama serve` + `ollama pull mistral`)."
            )
        last_err = f"HuggingFace ({candidate_model}) {resp.status_code}: {body}"
        # Only retry another model when the model isn't supported/found on the router
        if resp.status_code in (400, 404, 422, 503):
            continue
        break

    raise RuntimeError(last_err or "HuggingFace request failed")


def chat_with_ollama(
    messages: list[dict],
    model: str | None = None,
    api_key: str | None = None,
    temperature: float = 0.7,
    max_tokens: int = 1500,
) -> tuple[str, str]:
    """Call local Ollama /api/chat endpoint for true multi-turn LLM generation."""
    del api_key  # unused for local Ollama
    installed = get_ollama_models()
    chosen_model = (model or OLLAMA_MODEL or "mistral").strip()

    # If the requested model isn't installed locally, pick a sensible installed model
    if installed and chosen_model not in installed and f"{chosen_model}:latest" not in installed:
        mistral_matches = [m for m in installed if "mistral" in m.lower() or "mixtral" in m.lower()]
        chosen_model = mistral_matches[0] if mistral_matches else installed[0]

    url = f"{OLLAMA_BASE_URL}/api/chat"
    payload = {
        "model": chosen_model,
        "messages": messages,
        "stream": False,
        "options": {
            "temperature": temperature,
            "num_predict": max_tokens,
        },
    }
    try:
        resp = requests.post(url, json=payload, timeout=180)
    except requests.ConnectionError:
        raise RuntimeError(
            f"Ollama is not running at {OLLAMA_BASE_URL} — start it with `ollama serve` "
            f"and pull a model with `ollama pull mistral`"
        )

    if not resp.ok:
        raise RuntimeError(f"Ollama ({chosen_model}) {resp.status_code}: {resp.text[:300]}")

    data = resp.json()
    text = data.get("message", {}).get("content", "")
    if not text:
        raise RuntimeError("Ollama returned empty response")
    return text, chosen_model


def chat_with_groq(
    messages: list[dict],
    model: str | None = None,
    api_key: str | None = None,
    temperature: float = 0.7,
    max_tokens: int = 1500,
) -> tuple[str, str]:
    """Call Groq OpenAI-compatible Chat Completions API (free tier)."""
    browser_key = (api_key or "").strip().strip('"').strip("'")
    server_key = (GROQ_API_KEY or "").strip().strip('"').strip("'")
    keys_to_try = []
    if browser_key:
        keys_to_try.append(browser_key)
    if server_key and server_key != browser_key:
        keys_to_try.append(server_key)

    if not keys_to_try:
        raise RuntimeError("GROQ_API_KEY not configured (get a free key at https://console.groq.com/keys)")

    requested = (model or "").strip()
    candidates = []
    if requested and requested in GROQ_DEFAULT_MODELS:
        candidates.append(requested)
    elif requested and not requested.startswith(("mistralai/", "dphn/", "Qwen/")) and requested not in ("mistral", "llama3", "llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"):
        candidates.append(requested)
    for m in [GROQ_MODEL, *GROQ_DEFAULT_MODELS]:
        if m and m not in candidates:
            candidates.append(m)

    url = "https://api.groq.com/openai/v1/chat/completions"
    last_err = None

    for key in keys_to_try:
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {key}",
        }
        for candidate_model in candidates:
            payload = {
                "model": candidate_model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            resp = requests.post(url, json=payload, headers=headers, timeout=60)
            if resp.ok:
                data = resp.json()
                choices = data.get("choices") or []
                text = choices[0].get("message", {}).get("content", "") if choices else ""
                if text:
                    return text, candidate_model
                last_err = f"Groq API ({candidate_model}) returned an empty response"
                continue

            last_err = f"Groq API {resp.status_code}: {resp.text[:300]}"
            # If the browser-provided key is invalid (401), retry using server's env key
            if resp.status_code == 401:
                break
            # If this model is deprecated/unavailable, try the next active Groq model
            if resp.status_code in (400, 404):
                continue
            break

    raise RuntimeError(last_err or "Groq API request failed")


# ===================================================================
#  Unified Chat Cascade
# ===================================================================

PROVIDER_MAP = {
    "groq": chat_with_groq,
    "mistral": chat_with_mistral,
    "huggingface": chat_with_huggingface,
    "ollama": chat_with_ollama,
}

DEFAULT_ORDER = ["groq", "mistral", "huggingface", "ollama"]


def _model_belongs_to_provider(provider_name: str, model_name: str | None) -> bool:
    """Prevent a model selected for one provider from leaking into fallback providers."""
    if not model_name:
        return False
    m = model_name.strip()
    if provider_name == "groq":
        return m in GROQ_DEFAULT_MODELS or m == GROQ_MODEL or m.startswith(("openai/gpt-oss", "qwen/qwen3"))
    if provider_name == "mistral":
        return m.startswith(("mistral-", "open-mistral-", "codestral-", "ministral-"))
    if provider_name == "huggingface":
        return m in HF_DEFAULT_MISTRAL_MODELS or m == HF_MODEL or m.startswith(("mistralai/", "dphn/", "Qwen/"))
    if provider_name == "ollama":
        return "/" not in m and not m.startswith(("mistral-", "open-mistral-", "llama-3."))
    return False


def chat_complete(
    messages: list[dict],
    preferred_provider: str | None = None,
    model: str | None = None,
    temperature: float = 0.7,
    max_tokens: int = 1500,
    api_keys: dict | None = None,
    allow_fallback: bool = True,
) -> dict:
    """
    Execute a multi-turn LLM chat completion across Groq, Mistral, HuggingFace (Mistral), and Ollama.
    """
    api_keys = api_keys or {}
    errors = {}

    if preferred_provider and preferred_provider in PROVIDER_MAP:
        order = [preferred_provider]
        if allow_fallback:
            order += [p for p in DEFAULT_ORDER if p != preferred_provider]
    else:
        order = list(DEFAULT_ORDER)

    for idx, name in enumerate(order):
        fn = PROVIDER_MAP[name]
        # Only pass `model` when it belongs to this provider (never leak Groq model IDs into Mistral/Ollama!)
        if preferred_provider and idx == 0:
            req_model = model
        elif _model_belongs_to_provider(name, model):
            req_model = model
        else:
            req_model = None
        req_key = api_keys.get(name) or None

        # Skip API providers quickly if no key is available unless explicitly selected
        if name == "groq" and not (req_key or GROQ_API_KEY):
            errors[name] = "GROQ_API_KEY not configured"
            continue
        if name == "mistral" and not (req_key or MISTRAL_API_KEY):
            errors[name] = "MISTRAL_API_KEY not configured"
            continue

        try:
            text, used_model = fn(
                messages,
                model=req_model,
                api_key=req_key,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            return {
                "text": text,
                "provider": name,
                "model": used_model,
                "fallbackUsed": bool(preferred_provider and name != preferred_provider),
                "errors": errors if errors else None,
            }
        except Exception as e:
            errors[name] = str(e)

    raise RuntimeError(json.dumps(errors))


def generate_text(
    prompt: str,
    preferred_provider: str | None = None,
    model: str | None = None,
    api_keys: dict | None = None,
) -> dict:
    """Convenience single-turn wrapper over chat_complete."""
    messages = [{"role": "user", "content": prompt}]
    return chat_complete(
        messages,
        preferred_provider=preferred_provider,
        model=model,
        api_keys=api_keys,
        allow_fallback=True,
    )


# ===================================================================
#  Prompt Builders (Tailor, Outreach, Email Reply)
# ===================================================================


def build_tailor_prompt(job: dict, base_resume: str, mode: str) -> str:
    qualifications = "\n".join(f"- {q}" for q in job.get("qualifications", []))
    desired = "\n".join(f"- {d}" for d in job.get("desired", []))

    if mode == "cover_letter":
        return (
            f"Write a highly tailored professional cover letter for a candidate "
            f'applying for the role of "{job.get("title", "")}" at "{job.get("company", "")}".\n\n'
            f"Use the base candidate profile below:\n\n{base_resume}\n\n"
            f"Required qualifications:\n{qualifications}\n\n"
            f"Desired qualifications:\n{desired}\n\n"
            f"Guidelines:\n"
            f"- Address to the hiring manager\n"
            f"- Highlight relevant skills and projects\n"
            f"- Keep it concise (under 350 words)\n"
            f"- Sound authentic, not generic"
        )
    return (
        f"Optimize the following resume/profile to match the ATS "
        f'requirements for "{job.get("title", "")}" at "{job.get("company", "")}".\n\n'
        f"Base resume:\n\n{base_resume}\n\n"
        f"ATS Requirements:\n{qualifications}\n\n"
        f"Desired qualifications:\n{desired}\n\n"
        f"Guidelines:\n"
        f"- Keep it professional and concise\n"
        f"- Rewrite project descriptions to emphasize relevant skills\n"
        f"- Retain education details\n"
        f"- Add missing keywords naturally (never fabricate experience)\n"
        f"- Output in clean markdown format"
    )


def build_outreach_prompt(recruiter: dict) -> str:
    return (
        f"Draft a concise, high-converting LinkedIn message from a software "
        f'engineering candidate to {recruiter.get("name", "")}, who is the '
        f'{recruiter.get("role", "")} at {recruiter.get("company", "")}.\n\n'
        f"Context:\n"
        f"- The candidate is Harsha Vardhan, a CS student with skills in "
        f"JavaScript, React, Node.js, Python, and full-stack development.\n"
        f"- Express genuine interest in engineering roles.\n"
        f"- Keep it under 100 words, warm but professional.\n"
        f"- Reference the company specifically."
    )


def build_email_reply_prompt(email: dict, intent: str) -> str:
    intent_descriptions = {
        "accept-interview": "Accept the interview invitation and propose available time slots",
        "follow-up-status": "Politely follow up on the application status",
        "thank-you": "Send a sincere thank-you note",
    }
    intent_text = intent_descriptions.get(intent, intent)

    return (
        f'Draft a professional email reply to {email.get("sender", "Hiring Team")} '
        f"responding to their message:\n\n"
        f'"{email.get("body", "")}"\n\n'
        f"Intent: {intent_text}\n"
        f"Sign off as Harsha Vardhan.\n"
        f"Keep the tone professional but warm. Be concise."
    )


# ===================================================================
#  Real Greenhouse & Lever ATS Scraper
# ===================================================================

TECH_KEYWORDS = [
    "javascript", "typescript", "python", "java", "c++", "go", "golang", "rust",
    "react", "next.js", "vue", "angular", "node.js", "node", "express", "django",
    "flask", "sql", "postgres", "postgresql", "mongodb", "redis", "graphql",
    "rest", "api", "aws", "gcp", "azure", "docker", "kubernetes", "git",
    "tailwind", "html", "css", "kafka", "ci/cd", "terraform", "linux", "spark",
]


class _HTMLStripper(HTMLParser):
    """Lightweight stdlib HTML-to-text converter preserving bullet/newline cues."""

    def __init__(self):
        super().__init__()
        self.parts: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in ("br", "p", "div", "h1", "h2", "h3", "h4", "tr"):
            self.parts.append("\n")
        elif tag == "li":
            self.parts.append("\n• ")

    def handle_endtag(self, tag):
        if tag in ("p", "div", "ul", "ol", "h1", "h2", "h3", "h4", "li"):
            self.parts.append("\n")

    def handle_data(self, data):
        self.parts.append(data)

    def get_text(self) -> str:
        text = "".join(self.parts)
        text = re.sub(r"[ \t\r]+", " ", text)
        text = re.sub(r"\n{2,}", "\n", text)
        return text.strip()


def html_to_lines(raw_html: str) -> list[str]:
    if not raw_html:
        return []
    decoded = html.unescape(html.unescape(raw_html))
    parser = _HTMLStripper()
    parser.feed(decoded)
    text = parser.get_text()
    return [line.strip() for line in text.split("\n") if line.strip()]


def extract_qualifications(raw_html: str) -> tuple[list[str], list[str], str]:
    """Extract required & desired bullet points and a short summary from a job description."""
    lines = html_to_lines(raw_html)
    required: list[str] = []
    desired: list[str] = []
    summary_parts: list[str] = []
    mode = "none"

    req_headers = re.compile(
        r"(what you['’]ll bring|what we['’]re looking for|requirements|qualifications|"
        r"must have|minimum|who you are|you have|skills)",
        re.I,
    )
    des_headers = re.compile(
        r"(nice to have|preferred|bonus|plus|desired|extra credit|even better|stand out)",
        re.I,
    )
    stop_headers = re.compile(
        r"^(benefits|perks|compensation|salary|about us|our mission|equal opportunity|"
        r"diversity|eeo|why join|location|pay range)",
        re.I,
    )

    for line in lines:
        is_bullet = line.startswith("•")
        clean = line.lstrip("•-–—* ").strip()
        if not clean:
            continue

        if not is_bullet and len(clean) < 80:
            if des_headers.search(clean):
                mode = "desired"
                continue
            if req_headers.search(clean):
                mode = "required"
                continue
            if stop_headers.search(clean):
                mode = "stop"
                continue

        if is_bullet and 15 <= len(clean) <= 260:
            if mode == "desired" and len(desired) < 5:
                desired.append(clean)
            elif mode == "required" and len(required) < 6:
                required.append(clean)
            elif mode == "none" and len(required) < 5:
                required.append(clean)
        elif not is_bullet and len(summary_parts) < 3 and len(clean) >= 40:
            summary_parts.append(clean)

    # Fallback if description used paragraphs instead of <li>
    if not required:
        bullets = [ln.lstrip("• ").strip() for ln in lines if 25 <= len(ln) <= 220]
        required = bullets[:4]
    if not required:
        required = ["Review the full job description directly on the ATS application page."]
    if not desired:
        desired = ["See full posting for preferred qualifications and bonus skills."]

    summary = " ".join(summary_parts)[:360]
    return required, desired, summary


def compute_match_score(title: str, raw_text: str, resume_text: str = "") -> int:
    """Compute a grounded keyword-overlap match score (50..97)."""
    jd_lower = f"{title} {raw_text}".lower()
    if resume_text:
        res_lower = resume_text.lower()
        cand_skills = [kw for kw in TECH_KEYWORDS if kw in res_lower]
    else:
        cand_skills = [
            "javascript", "python", "c++", "sql", "react", "node.js",
            "express", "mongodb", "git", "tailwind", "rest", "api",
        ]

    jd_skills = [kw for kw in TECH_KEYWORDS if kw in jd_lower]
    if not jd_skills:
        return 74 if any(t in title.lower() for t in ("engineer", "developer", "intern", "data")) else 62

    overlap = sum(1 for kw in jd_skills if kw in cand_skills)
    ratio = overlap / max(1, min(len(jd_skills), 8))
    base = 58 + int(ratio * 36)
    if "intern" in title.lower() or "new grad" in title.lower() or "junior" in title.lower():
        base += 4
    return max(50, min(97, base))


def matches_location_filter(location: str, location_filter: str) -> bool:
    loc = (location or "").lower()
    flt = (location_filter or "bengaluru_remote").lower()
    if flt == "all":
        return True
    if flt == "remote":
        return "remote" in loc or "anywhere" in loc or "distributed" in loc
    if flt == "bengaluru":
        return "bengaluru" in loc or "bangalore" in loc
    if flt == "india":
        return any(k in loc for k in ("india", "bengaluru", "bangalore", "hyderabad", "pune", "mumbai", "delhi", "gurgaon", "gurugram", "noida", "chennai"))
    # Default: Bengaluru / India / Remote
    return any(k in loc for k in ("bengaluru", "bangalore", "remote", "india", "anywhere"))


def infer_job_type(title: str) -> str:
    t = (title or "").lower()
    if any(k in t for k in ("intern", "co-op", "coop", "apprentice", "student", "fellowship")):
        return "intern"
    return "fulltime"


def load_companies() -> list[dict]:
    if not os.path.exists(COMPANIES_FILE):
        return []
    with open(COMPANIES_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def scrape_greenhouse_company(
    company: dict,
    cutoff_dt: datetime | None,
    location_filter: str,
    role_filter: str,
    limit_per_company: int,
    resume_text: str,
) -> tuple[list[dict], dict]:
    slug = company.get("slug", "").strip()
    name = company.get("name", slug)
    api_url = f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true"
    info = {"company": name, "slug": slug, "ats": "greenhouse", "status": "ok", "total": 0, "matched": 0}

    try:
        resp = requests.get(api_url, headers={"User-Agent": USER_AGENT}, timeout=12)
        if not resp.ok:
            info["status"] = f"http_{resp.status_code}"
            return [], info
        data = resp.json()
    except Exception as e:
        info["status"] = f"error: {str(e)[:80]}"
        return [], info

    raw_jobs = data.get("jobs", []) or []
    info["total"] = len(raw_jobs)
    matched = []

    for job in raw_jobs:
        title = str(job.get("title", "")).strip()
        loc_obj = job.get("location") or {}
        location = str(loc_obj.get("name", "")).strip()
        apply_url = str(job.get("absolute_url", "")).strip()
        if not title or not apply_url:
            continue

        # Parse updated_at / first_published timestamp
        date_str = job.get("updated_at") or job.get("first_published") or ""
        posted_dt = None
        if date_str:
            try:
                posted_dt = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
            except ValueError:
                posted_dt = None

        if cutoff_dt and posted_dt and posted_dt < cutoff_dt:
            continue
        if not matches_location_filter(location, location_filter):
            continue
        if role_filter and role_filter not in title.lower():
            continue

        raw_content = job.get("content") or ""
        req, des, summary = extract_qualifications(raw_content)
        plain_preview = " ".join(req + des)
        departments = [d.get("name") for d in (job.get("departments") or []) if d.get("name")]

        matched.append({
            "id": f"gh-{slug}-{job.get('id')}",
            "externalId": job.get("id"),
            "title": title,
            "company": name,
            "slug": slug,
            "location": location or "See posting",
            "department": departments[0] if departments else "",
            "ats": "greenhouse",
            "type": infer_job_type(title),
            "matchScore": compute_match_score(title, plain_preview, resume_text),
            "qualifications": req,
            "desired": des,
            "summary": summary,
            "url": apply_url,  # Real direct Greenhouse application URL
            "careersUrl": company.get("careersUrl") or f"https://boards.greenhouse.io/{slug}",
            "posted_at": posted_dt.isoformat() if posted_dt else "",
            "source": "live-greenhouse",
        })

    # Prefer newest, highest-matching roles
    matched.sort(key=lambda j: (j.get("posted_at", ""), j.get("matchScore", 0)), reverse=True)
    if limit_per_company > 0:
        matched = matched[:limit_per_company]
    info["matched"] = len(matched)
    return matched, info


def scrape_lever_company(
    company: dict,
    cutoff_dt: datetime | None,
    location_filter: str,
    role_filter: str,
    limit_per_company: int,
    resume_text: str,
) -> tuple[list[dict], dict]:
    slug = company.get("slug", "").strip()
    name = company.get("name", slug)
    api_url = f"https://api.lever.co/v0/postings/{slug}?mode=json"
    info = {"company": name, "slug": slug, "ats": "lever", "status": "ok", "total": 0, "matched": 0}

    try:
        resp = requests.get(api_url, headers={"User-Agent": USER_AGENT}, timeout=12)
        if not resp.ok:
            info["status"] = f"http_{resp.status_code}"
            return [], info
        raw_jobs = resp.json()
        if not isinstance(raw_jobs, list):
            raw_jobs = []
    except Exception as e:
        info["status"] = f"error: {str(e)[:80]}"
        return [], info

    info["total"] = len(raw_jobs)
    matched = []
    for job in raw_jobs:
        title = str(job.get("text", "")).strip()
        categories = job.get("categories") or {}
        location = str(categories.get("location", "")).strip()
        apply_url = str(job.get("hostedUrl", "")).strip()
        if not title or not apply_url:
            continue

        created_ms = job.get("createdAt")
        posted_dt = None
        if isinstance(created_ms, (int, float)):
            posted_dt = datetime.fromtimestamp(created_ms / 1000.0, tz=timezone.utc)

        if cutoff_dt and posted_dt and posted_dt < cutoff_dt:
            continue
        if not matches_location_filter(location, location_filter):
            continue
        if role_filter and role_filter not in title.lower():
            continue

        req: list[str] = []
        des: list[str] = []
        for lst in job.get("lists") or []:
            header = str(lst.get("text", "")).lower()
            items = html_to_lines(lst.get("content") or "")
            cleaned_items = [it.lstrip("• ").strip() for it in items if len(it) > 12][:5]
            if any(k in header for k in ("nice", "bonus", "plus", "preferred")):
                des.extend(cleaned_items)
            elif len(req) < 5:
                req.extend(cleaned_items)

        if not req:
            desc_plain = str(job.get("descriptionPlain", "")).strip()
            req = [desc_plain[:200]] if desc_plain else ["See full posting on Lever."]
        if not des:
            des = ["See full posting for preferred qualifications."]

        matched.append({
            "id": f"lv-{slug}-{job.get('id')}",
            "externalId": job.get("id"),
            "title": title,
            "company": name,
            "slug": slug,
            "location": location or "See posting",
            "department": str(categories.get("team", "")),
            "ats": "lever",
            "type": infer_job_type(title),
            "matchScore": compute_match_score(title, " ".join(req + des), resume_text),
            "qualifications": req[:6],
            "desired": des[:5],
            "summary": str(job.get("descriptionPlain", ""))[:360],
            "url": apply_url,
            "careersUrl": company.get("careersUrl") or f"https://jobs.lever.co/{slug}",
            "posted_at": posted_dt.isoformat() if posted_dt else "",
            "source": "live-lever",
        })

    matched.sort(key=lambda j: (j.get("posted_at", ""), j.get("matchScore", 0)), reverse=True)
    if limit_per_company > 0:
        matched = matched[:limit_per_company]
    info["matched"] = len(matched)
    return matched, info


def save_cached_jobs(jobs: list[dict], meta: dict) -> None:
    target = RUNTIME_CACHED_JOBS_FILE
    os.makedirs(os.path.dirname(target), exist_ok=True)
    payload = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "meta": meta,
        "jobs": jobs,
    }
    with open(target, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)


def _resolve_cached_jobs_file() -> str | None:
    if os.path.exists(RUNTIME_CACHED_JOBS_FILE):
        return RUNTIME_CACHED_JOBS_FILE
    if os.path.exists(CACHED_JOBS_FILE):
        return CACHED_JOBS_FILE
    return None


# ===================================================================
#  API Endpoints
# ===================================================================


@app.route("/", methods=["GET"])
def root_info():
    """Root info endpoint for standalone backend deployments."""
    return jsonify({
        "service": "Teak AI & Live ATS Backend",
        "status": "ok",
        "environment": "vercel" if IS_VERCEL else "local",
        "endpoints": [
            "GET  /api/health",
            "POST /api/chat",
            "POST /api/scrape",
            "GET  /api/jobs/cached",
            "POST /api/resume/upload",
            "POST /api/resume/analyze",
            "POST /api/resume/tailor-pdf",
            "GET  /api/resume/download/<file_id>",
            "POST /api/tailor",
            "POST /api/outreach",
            "POST /api/email-reply",
        ],
    })


@app.route("/api/health", methods=["GET"])
def health_check():
    """Health check — reports provider status, models, and cached Greenhouse jobs."""
    # Skip localhost Ollama probe on Vercel unless OLLAMA_BASE_URL is explicitly pointed at a remote tunnel
    is_local_ollama = "localhost" in OLLAMA_BASE_URL or "127.0.0.1" in OLLAMA_BASE_URL
    ollama_models = [] if (IS_VERCEL and is_local_ollama) else get_ollama_models()

    cached_count = 0
    cached_updated = None
    cached_path = _resolve_cached_jobs_file()
    if cached_path:
        try:
            with open(cached_path, "r", encoding="utf-8") as f:
                cached = json.load(f)
                cached_count = len(cached.get("jobs", []))
                cached_updated = cached.get("updated_at")
        except Exception:
            pass

    return jsonify({
        "status": "ok",
        "environment": "vercel" if IS_VERCEL else "local",
        "providers": {
            "groq": bool(GROQ_API_KEY),
            "mistral": bool(MISTRAL_API_KEY),
            "huggingface": True,
            "hf_authenticated": bool(HF_API_TOKEN),
            "ollama": len(ollama_models) > 0,
        },
        "models": {
            "groq": GROQ_MODEL,
            "groq_presets": GROQ_DEFAULT_MODELS,
            "mistral": MISTRAL_MODEL,
            "huggingface": HF_MODEL,
            "huggingface_presets": HF_DEFAULT_MISTRAL_MODELS,
            "ollama": OLLAMA_MODEL,
            "ollama_installed": ollama_models,
        },
        "cached_jobs": {
            "count": cached_count,
            "updated_at": cached_updated,
        },
    })


@app.route("/api/chat", methods=["POST"])
def chat_endpoint():
    """
    Full multi-turn LLM chatbot endpoint powered by Mistral (API or Hugging Face) or Ollama.
    Accepts:
      - messages: [{role: "user"|"assistant"|"system", content: "..."}]
      - provider: "auto" | "mistral" | "huggingface" | "ollama" (optional)
      - model: specific model id (optional)
      - context: {activeJob?, baseResume?, pipelineSummary?} (optional)
      - temperature: float (optional, default 0.7)
      - maxTokens: int (optional, default 1500)
      - allowFallback: bool (optional, default true when provider is auto)
      - apiKeys: {mistral?, huggingface?} (optional per-request override)
    """
    data = request.get_json(force=True) or {}
    raw_messages = data.get("messages", [])
    if not raw_messages:
        prompt = str(data.get("prompt", "")).strip()
        if prompt:
            raw_messages = [{"role": "user", "content": prompt}]

    if not raw_messages:
        return jsonify({"success": False, "error": "Missing messages"}), 400

    provider = str(data.get("provider", "auto") or "auto").strip().lower()
    preferred = None if provider in ("", "auto") else provider
    model = str(data.get("model", "") or "").strip() or None
    context = data.get("context")
    temperature = float(data.get("temperature", 0.7))
    max_tokens = min(int(data.get("maxTokens", 1500)), 4096)
    allow_fallback = data.get("allowFallback", preferred is None)
    api_keys = data.get("apiKeys") if isinstance(data.get("apiKeys"), dict) else {}

    system_prompt = build_chat_system_prompt(context)
    messages = normalize_messages(raw_messages, system_prompt=system_prompt)
    if not any(m["role"] == "user" for m in messages):
        return jsonify({"success": False, "error": "Conversation must include at least one user message"}), 400

    try:
        result = chat_complete(
            messages=messages,
            preferred_provider=preferred,
            model=model,
            temperature=temperature,
            max_tokens=max_tokens,
            api_keys=api_keys,
            allow_fallback=bool(allow_fallback),
        )
        return jsonify({"success": True, **result})
    except RuntimeError as e:
        return jsonify({"success": False, "error": str(e)}), 502


@app.route("/api/scrape", methods=["GET", "POST"])
def scrape_jobs():
    """Live Greenhouse (and optional Lever) job board scraper returning real apply URLs."""
    params = request.args if request.method == "GET" else (request.get_json(silent=True) or {})
    ats_filter = str(params.get("ats", "greenhouse")).strip().lower()
    location_filter = str(params.get("location", "bengaluru_remote")).strip().lower()
    role_filter = str(params.get("role", "")).strip().lower()
    resume_text = str(params.get("resume", "")).strip()

    try:
        days = int(params.get("days", 30))
    except (TypeError, ValueError):
        days = 30
    try:
        limit_per_company = max(1, min(int(params.get("limit_per_company", 6)), 25))
    except (TypeError, ValueError):
        limit_per_company = 6
    try:
        max_companies = int(params.get("max_companies", 25))
    except (TypeError, ValueError):
        max_companies = 25

    save_cache = params.get("save", True)
    if isinstance(save_cache, str):
        save_cache = save_cache.lower() not in ("false", "0", "no")

    companies = load_companies()
    if ats_filter in ("greenhouse", "lever"):
        companies = [c for c in companies if c.get("ats", "").lower() == ats_filter]
    if max_companies > 0:
        companies = companies[:max_companies]

    cutoff_dt = (datetime.now(timezone.utc) - timedelta(days=days)) if days > 0 else None

    all_jobs: list[dict] = []
    per_company: list[dict] = []

    with ThreadPoolExecutor(max_workers=8) as executor:
        futures = []
        for company in companies:
            if company.get("ats") == "lever":
                futures.append(executor.submit(
                    scrape_lever_company, company, cutoff_dt, location_filter, role_filter, limit_per_company, resume_text
                ))
            else:
                futures.append(executor.submit(
                    scrape_greenhouse_company, company, cutoff_dt, location_filter, role_filter, limit_per_company, resume_text
                ))

        for fut in as_completed(futures):
            jobs, info = fut.result()
            all_jobs.extend(jobs)
            per_company.append(info)

    # Deduplicate by exact application URL
    seen_urls = set()
    unique_jobs = []
    for job in sorted(all_jobs, key=lambda j: (j.get("posted_at", ""), j.get("matchScore", 0)), reverse=True):
        if job["url"] not in seen_urls:
            seen_urls.add(job["url"])
            unique_jobs.append(job)

    per_company.sort(key=lambda c: (-c["matched"], c["company"]))
    succeeded = sum(1 for c in per_company if c["status"] == "ok")
    failed = len(per_company) - succeeded

    meta = {
        "ats": ats_filter,
        "location": location_filter,
        "days": days,
        "role": role_filter,
        "scanned": len(companies),
        "succeeded": succeeded,
        "failed": failed,
        "totalMatched": len(unique_jobs),
    }

    if save_cache and unique_jobs:
        try:
            save_cached_jobs(unique_jobs, meta)
        except Exception:
            pass

    return jsonify({
        "success": True,
        "jobs": unique_jobs,
        "stats": {**meta, "perCompany": per_company},
    })


@app.route("/api/jobs/cached", methods=["GET"])
def get_cached_jobs():
    """Return previously scraped Greenhouse/Lever jobs from /tmp (Vercel) or data/greenhouse_jobs.json."""
    cached_path = _resolve_cached_jobs_file()
    if not cached_path:
        return jsonify({"success": True, "jobs": [], "updated_at": None, "meta": {}})
    try:
        with open(cached_path, "r", encoding="utf-8") as f:
            payload = json.load(f)
        return jsonify({"success": True, **payload})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@app.route("/api/resume/upload", methods=["POST"])
def upload_resume_pdf():
    """Upload a PDF resume, extract its layout/editable blocks, and return page previews."""
    if "file" not in request.files:
        return jsonify({"success": False, "error": "No PDF file provided (expected field 'file')."}), 400
    uploaded = request.files["file"]
    if not uploaded or not uploaded.filename:
        return jsonify({"success": False, "error": "Empty filename."}), 400
    if not uploaded.filename.lower().endswith(".pdf"):
        return jsonify({"success": False, "error": "Only PDF files (.pdf) are supported."}), 400

    file_bytes = uploaded.read()
    if len(file_bytes) > 12 * 1024 * 1024:
        return jsonify({"success": False, "error": "PDF exceeds 12 MB limit."}), 400

    try:
        info = resume_pdf.save_uploaded_resume(file_bytes, uploaded.filename)
        return jsonify({"success": True, **info})
    except ValueError as e:
        return jsonify({"success": False, "error": str(e)}), 400
    except Exception as e:
        return jsonify({"success": False, "error": f"Failed to process PDF: {e}"}), 500


@app.route("/api/resume/<resume_id>", methods=["GET"])
def get_uploaded_resume(resume_id):
    """Fetch stored PDF resume metadata and preview thumbnails."""
    try:
        pdf_path, meta = resume_pdf.load_resume_meta(resume_id)
        previews = resume_pdf.render_pdf_previews(pdf_path, max_pages=2, dpi=110)
        editable_items = [it for it in meta.get("items", []) if it.get("editable")]
        return jsonify({
            "success": True,
            "resumeId": meta["resumeId"],
            "filename": meta["filename"],
            "pageCount": meta["pageCount"],
            "uploadedAt": meta["uploadedAt"],
            "extractedText": meta["extractedText"],
            "editableCount": len(editable_items),
            "editableBlocks": [
                {
                    "id": it["id"],
                    "section": it["section"],
                    "text": it["text"],
                    "maxChars": it["maxChars"],
                    "page": it["page"],
                }
                for it in editable_items
            ],
            "sectionsFound": meta.get("sectionsFound", []),
            "previews": previews,
        })
    except FileNotFoundError as e:
        return jsonify({"success": False, "error": str(e)}), 404


@app.route("/api/resume/analyze", methods=["POST"])
def analyze_resume_ats():
    """Score a resume (PDF by resumeId or plain text) against a target job."""
    data = request.get_json(force=True) or {}
    job = data.get("job") or {}
    resume_id = data.get("resumeId")
    resume_text = str(data.get("resumeText", "")).strip()

    if resume_id and not resume_text:
        try:
            _, meta = resume_pdf.load_resume_meta(resume_id)
            resume_text = meta.get("extractedText", "")
        except FileNotFoundError as e:
            return jsonify({"success": False, "error": str(e)}), 404

    ats = resume_pdf.analyze_ats(resume_text, job)
    return jsonify({"success": True, "ats": ats})


@app.route("/api/resume/tailor-pdf", methods=["POST"])
def tailor_resume_pdf():
    """
    Edit the uploaded PDF resume in-place while keeping its exact visual template,
    colors, lines, images, and typography. Works statelessly on Vercel via
    optional `resumePdfBase64` input and `pdfBase64` output.
    """
    import shutil
    import uuid
    TARGET_ATS_SCORE = 85

    data = request.get_json(force=True) or {}
    resume_id = data.get("resumeId", "")
    resume_pdf_b64 = data.get("resumePdfBase64") or ""
    resume_filename = data.get("resumeFilename") or "resume.pdf"
    job = data.get("job") or {}
    manual_edits = data.get("manualEdits")
    provider = data.get("provider")
    model = data.get("model")
    api_keys = data.get("apiKeys") if isinstance(data.get("apiKeys"), dict) else {}

    if not resume_id and not resume_pdf_b64:
        return jsonify({"success": False, "error": "Please upload a PDF resume first."}), 400
    if not job.get("title"):
        return jsonify({"success": False, "error": "Missing target job details."}), 400

    fallback_bytes = None
    if resume_pdf_b64:
        try:
            raw_b64 = resume_pdf_b64.split(",", 1)[-1]
            fallback_bytes = base64.b64decode(raw_b64)
        except Exception:
            fallback_bytes = None

    try:
        src_pdf_path, meta = resume_pdf.load_resume_meta(resume_id, fallback_pdf_bytes=fallback_bytes, filename=resume_filename)
    except FileNotFoundError as e:
        return jsonify({"success": False, "error": str(e)}), 404

    items = meta.get("items", [])
    editable_items = [it for it in items if it.get("editable")]
    if not editable_items:
        return jsonify({
            "success": False,
            "error": "No editable text blocks were detected in this PDF (it may be a scanned image PDF).",
        }), 400

    original_text = meta.get("extractedText", "")
    ats_before = resume_pdf.analyze_ats(original_text, job)
    is_manual = isinstance(manual_edits, dict) and len(manual_edits) > 0

    file_id = uuid.uuid4().hex[:14]
    dst_pdf_path = os.path.join(resume_pdf.TAILORED_DIR, f"{file_id}.pdf")
    used_provider = "manual"
    used_model = "user-edited"
    llm_warning = None
    status_message = None
    skipped_already_optimal = False
    reverted_regression = False
    changes: list[dict] = []
    ats_after = ats_before

    # Rule 1: If already >= 85% (and not manual override), leave the original PDF untouched!
    if not is_manual and ats_before["score"] >= TARGET_ATS_SCORE:
        os.makedirs(os.path.dirname(dst_pdf_path), exist_ok=True)
        shutil.copyfile(src_pdf_path, dst_pdf_path)
        used_provider = "preserved"
        used_model = "already-optimal"
        skipped_already_optimal = True
        status_message = (
            f"Resume already scores {ats_before['score']}% (≥ {TARGET_ATS_SCORE}% target) — "
            f"kept your original PDF unchanged."
        )
    else:
        edits: dict[str, str] = {}
        if is_manual:
            edits = {str(k): str(v) for k, v in manual_edits.items()}
        else:
            prompt = resume_pdf.build_pdf_edit_prompt(editable_items, job, ats_before["missing"])
            try:
                ai_res = chat_complete(
                    messages=[{"role": "user", "content": prompt}],
                    preferred_provider=(None if provider in (None, "", "auto") else provider),
                    model=model or None,
                    temperature=0.35,
                    max_tokens=2000,
                    api_keys=api_keys,
                    allow_fallback=True,
                )
                parsed = resume_pdf.extract_json_object(ai_res["text"])
                raw_edits = parsed.get("edits") if isinstance(parsed.get("edits"), dict) else parsed
                edits = {str(k): str(v) for k, v in raw_edits.items() if isinstance(v, str)}
                used_provider = ai_res["provider"]
                used_model = ai_res["model"]
            except Exception as e:
                llm_warning = (
                    f"LLM unavailable ({str(e)[:220]}). Applied local truthful phrasing "
                    f"alignment inside your template — you can also edit any block manually below."
                )
                edits = resume_pdf.apply_smart_keyword_edits(editable_items, ats_before["missing"], job)
                used_provider = "ats-keyword-aligner"
                used_model = "template-safe"

        changes, updated_text = resume_pdf.apply_edits_to_pdf(src_pdf_path, dst_pdf_path, items, edits)
        ats_after = resume_pdf.analyze_ats(updated_text, job)

        # Rule 2: Anti-regression guard — NEVER degrade score or lose extracted text!
        text_collapsed = len(original_text.strip()) >= 150 and len(updated_text.strip()) < len(original_text.strip()) * 0.55
        if not is_manual and (text_collapsed or ats_after["score"] < ats_before["score"]):
            shutil.copyfile(src_pdf_path, dst_pdf_path)
            reverted_regression = True
            llm_warning = (
                f"Proposed edits scored {ats_after['score']}% (lower than original {ats_before['score']}%) "
                f"or risked altering PDF text extraction, so your original PDF was kept safely unchanged."
            )
            changes = []
            ats_after = ats_before
        elif not is_manual and ats_after["score"] < TARGET_ATS_SCORE:
            status_message = (
                f"Maximized truthful ATS score to {ats_after['score']}% without adding fake skills "
                f"(target: {TARGET_ATS_SCORE}% — remaining gap is genuinely missing JD skills)."
            )

    original_previews = resume_pdf.render_pdf_previews(src_pdf_path, max_pages=2, dpi=115)
    edited_previews = resume_pdf.render_pdf_previews(dst_pdf_path, max_pages=2, dpi=115)

    company_slug = re.sub(r"[^a-zA-Z0-9]+", "-", str(job.get("company", "company"))).strip("-").lower()
    download_name = f"tailored-resume-{company_slug or 'job'}.pdf"

    # Build current block texts reflecting applied edits so the user can tweak them live
    edited_map = {c["id"]: c["after"] for c in changes}
    current_blocks = [
        {
            "id": it["id"],
            "section": it["section"],
            "originalText": it["text"],
            "text": edited_map.get(it["id"], it["text"]),
            "maxChars": it["maxChars"],
            "changed": it["id"] in edited_map,
        }
        for it in editable_items
    ]

    # Include base64 PDF so downloads work reliably on stateless Vercel serverless instances
    pdf_b64 = None
    try:
        if os.path.getsize(dst_pdf_path) <= 2_500_000:
            with open(dst_pdf_path, "rb") as f:
                pdf_b64 = base64.b64encode(f.read()).decode("ascii")
    except Exception:
        pdf_b64 = None

    return jsonify({
        "success": True,
        "fileId": file_id,
        "downloadUrl": f"/api/resume/download/{file_id}",
        "downloadName": download_name,
        "pdfBase64": pdf_b64,
        "provider": used_provider,
        "model": used_model,
        "skippedAlreadyOptimal": skipped_already_optimal,
        "revertedRegression": reverted_regression,
        "statusMessage": status_message,
        "llmWarning": llm_warning,
        "atsBefore": ats_before,
        "atsAfter": ats_after,
        "changes": changes,
        "editableBlocks": current_blocks,
        "originalPreviews": original_previews,
        "editedPreviews": edited_previews,
    })


@app.route("/api/resume/download/<file_id>", methods=["GET"])
def download_tailored_pdf(file_id):
    """Download the generated format-preserved PDF resume."""
    name = request.args.get("name", "tailored-resume.pdf")
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "-", os.path.basename(name))
    if not safe_name.lower().endswith(".pdf"):
        safe_name += ".pdf"
    try:
        pdf_path = resume_pdf.get_tailored_pdf_path(file_id)
        return send_file(
            pdf_path,
            mimetype="application/pdf",
            as_attachment=True,
            download_name=safe_name,
        )
    except FileNotFoundError as e:
        return jsonify({"success": False, "error": str(e)}), 404


@app.route("/api/tailor", methods=["POST"])
def tailor_resume():
    """Tailor a resume or generate a cover letter for a specific job."""
    data = request.get_json(force=True) or {}
    job = data.get("job", {})
    base_resume = data.get("baseResume", "")
    resume_id = data.get("resumeId")
    mode = data.get("mode", "resume")
    provider = data.get("provider")
    model = data.get("model")
    api_keys = data.get("apiKeys") if isinstance(data.get("apiKeys"), dict) else {}

    if resume_id and not base_resume:
        try:
            _, meta = resume_pdf.load_resume_meta(resume_id)
            base_resume = meta.get("extractedText", "")
        except FileNotFoundError:
            pass

    if not job or not base_resume:
        return jsonify({"success": False, "error": "Missing job or baseResume"}), 400

    prompt = build_tailor_prompt(job, base_resume, mode)
    try:
        result = generate_text(prompt, preferred_provider=provider, model=model, api_keys=api_keys)
        return jsonify({"success": True, **result})
    except RuntimeError as e:
        return jsonify({"success": False, "error": str(e)}), 502


@app.route("/api/outreach", methods=["POST"])
def generate_outreach():
    """Generate a LinkedIn outreach message for a recruiter."""
    data = request.get_json(force=True) or {}
    recruiter = data.get("recruiter", {})
    provider = data.get("provider")
    model = data.get("model")
    api_keys = data.get("apiKeys") if isinstance(data.get("apiKeys"), dict) else {}

    if not recruiter.get("name"):
        return jsonify({"success": False, "error": "Missing recruiter data"}), 400

    prompt = build_outreach_prompt(recruiter)
    try:
        result = generate_text(prompt, preferred_provider=provider, model=model, api_keys=api_keys)
        return jsonify({"success": True, **result})
    except RuntimeError as e:
        return jsonify({"success": False, "error": str(e)}), 502


@app.route("/api/email-reply", methods=["POST"])
def generate_email_reply():
    """Generate a contextual email reply."""
    data = request.get_json(force=True) or {}
    email = data.get("email", {})
    intent = data.get("intent", "follow-up-status")
    provider = data.get("provider")
    model = data.get("model")
    api_keys = data.get("apiKeys") if isinstance(data.get("apiKeys"), dict) else {}

    if not email.get("body"):
        return jsonify({"success": False, "error": "Missing email data"}), 400

    prompt = build_email_reply_prompt(email, intent)
    try:
        result = generate_text(prompt, preferred_provider=provider, model=model, api_keys=api_keys)
        return jsonify({"success": True, **result})
    except RuntimeError as e:
        return jsonify({"success": False, "error": str(e)}), 502


@app.route("/api/generate", methods=["POST"])
def raw_generate():
    """Generic text generation — send any prompt to the LLM cascade."""
    data = request.get_json(force=True) or {}
    prompt = data.get("prompt", "")
    provider = data.get("provider")
    model = data.get("model")
    api_keys = data.get("apiKeys") if isinstance(data.get("apiKeys"), dict) else {}

    if not prompt:
        return jsonify({"success": False, "error": "Missing prompt"}), 400

    try:
        result = generate_text(prompt, preferred_provider=provider, model=model, api_keys=api_keys)
        return jsonify({"success": True, **result})
    except RuntimeError as e:
        return jsonify({"success": False, "error": str(e)}), 502


# ===================================================================
#  Entry point
# ===================================================================

if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "true").lower() == "true"

    print(f"\nTeak AI Server starting on http://localhost:{port}")
    print(f"   Mistral API : {MISTRAL_MODEL} ({'configured' if MISTRAL_API_KEY else 'not set'})")
    print(f"   HF Router   : {HF_MODEL} ({'authenticated' if HF_API_TOKEN else 'anonymous'})")
    print(f"   Ollama      : {OLLAMA_BASE_URL} -> {OLLAMA_MODEL}\n")

    app.run(host="0.0.0.0", port=port, debug=debug)
