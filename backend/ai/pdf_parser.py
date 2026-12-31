"""PDF extraction and quant-paper condensation for the QuantBench AI Strategy Builder."""

from __future__ import annotations

import base64
import io
import re
from dataclasses import dataclass

from pypdf import PdfReader

MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MB safety ceiling
DEFAULT_MAX_CHARS = 12_000  # ~3,000 tokens — fits comfortably within Groq free-tier 8K TPM

_SECTION_KEYWORDS = (
    "abstract",
    "strategy",
    "methodology",
    "trading rule",
    "entry",
    "exit",
    "signal",
    "indicator",
    "position sizing",
    "stop loss",
    "stop-loss",
    "take profit",
    "take-profit",
    "risk management",
    "algorithm",
    "pseudocode",
    "backtest",
    "parameter",
    "execution",
    "formula",
)


@dataclass
class ExtractedPdfResult:
    filename: str
    page_count: int
    total_chars: int
    extracted_chars: int
    truncated: bool
    preview: str
    text: str
    detected_sections: list[str]

    def to_dict(self) -> dict[str, object]:
        return {
            "ok": True,
            "filename": self.filename,
            "page_count": self.page_count,
            "total_chars": self.total_chars,
            "extracted_chars": self.extracted_chars,
            "truncated": self.truncated,
            "preview": self.preview,
            "text": self.text,
            "detected_sections": self.detected_sections,
        }


def _normalize_text(raw: str) -> str:
    cleaned = raw.replace("\x00", " ").replace("\r\n", "\n").replace("\r", "\n")
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _detect_sections(text: str) -> list[str]:
    found: list[str] = []
    lower = text.lower()
    mapping = [
        ("Abstract", "abstract"),
        ("Methodology", "methodology"),
        ("Entry / Signals", "entry"),
        ("Exit Rules", "exit"),
        ("Indicators / Formulas", "indicator"),
        ("Stop-Loss / Risk", "stop"),
        ("Position Sizing", "sizing"),
        ("Backtest / Results", "backtest"),
    ]
    for label, needle in mapping:
        if needle in lower and label not in found:
            found.append(label)
    return found


def _condense_for_llm(pages: list[str], max_chars: int = DEFAULT_MAX_CHARS) -> tuple[str, bool]:
    """Keep full text when short; for long papers prioritize abstract + strategy/rule pages."""
    joined = "\n\n".join(
        f"--- Page {i + 1} ---\n{p}" for i, p in enumerate(pages) if p.strip()
    )
    if len(joined) <= max_chars:
        return joined, False

    # Always include page 1 (title + abstract) + highest-scoring quant-rule pages in page order
    scored: list[tuple[int, int, str]] = []
    for idx, page_text in enumerate(pages):
        if not page_text.strip():
            continue
        low = page_text.lower()
        score = sum(3 if kw in low else 0 for kw in _SECTION_KEYWORDS)
        # Boost pages containing formulas/thresholds/percentages or rules
        if any(sym in page_text for sym in ("=", "<", ">", "%", "ATR", "EMA", "RSI", "VWAP", "SMA")):
            score += 4
        if idx == 0:
            score += 100  # Always preserve title/abstract
        scored.append((score, idx, page_text))

    # Pick top-scoring pages until budget is filled, then re-sort chronologically
    chosen_indices: set[int] = set()
    used = 0
    for _, idx, ptext in sorted(scored, key=lambda x: (-x[0], x[1])):
        block_len = len(ptext) + 24
        if used + block_len <= max_chars or not chosen_indices:
            chosen_indices.add(idx)
            used += block_len
        if used >= max_chars:
            break

    ordered_blocks = [
        f"--- Page {idx + 1} ---\n{pages[idx]}"
        for idx in sorted(chosen_indices)
        if pages[idx].strip()
    ]
    condensed = "\n\n".join(ordered_blocks)
    if len(condensed) > max_chars:
        condensed = condensed[: max_chars - 60].rstrip() + "\n\n[... truncated for model context limit]"
    return condensed, True


def extract_pdf_bytes(
    raw_bytes: bytes,
    filename: str = "strategy.pdf",
    max_chars: int = DEFAULT_MAX_CHARS,
) -> ExtractedPdfResult:
    """Validate and extract readable text from an uploaded strategy/research paper PDF."""
    if not raw_bytes:
        raise ValueError("Uploaded PDF file is empty.")
    if len(raw_bytes) > MAX_PDF_BYTES:
        raise ValueError(f"PDF exceeds the {MAX_PDF_BYTES // (1024 * 1024)} MB limit.")
    if not raw_bytes.lstrip()[:5].startswith(b"%PDF-"):
        raise ValueError("Invalid file format: please upload a valid PDF (.pdf) document.")

    try:
        reader = PdfReader(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise ValueError(f"Could not read PDF document: {exc}") from exc

    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception as exc:
            raise ValueError("PDF is password-protected and cannot be scanned.") from exc

    page_count = len(reader.pages)
    if page_count == 0:
        raise ValueError("PDF contains zero pages.")

    pages: list[str] = []
    for page in reader.pages[:80]:  # Cap scan at 80 pages for latency/memory safety
        try:
            txt = page.extract_text() or ""
        except Exception:
            txt = ""
        pages.append(_normalize_text(txt))

    full_text = "\n\n".join(p for p in pages if p)
    total_chars = len(full_text)
    if total_chars < 30:
        raise ValueError(
            "No selectable text was found in this PDF (it may be a scanned image). "
            "Please upload a text-based PDF or copy-paste the strategy rules."
        )

    condensed, truncated = _condense_for_llm(pages, max_chars=max_chars)
    preview = full_text[:360].replace("\n", " ").strip()
    if len(full_text) > 360:
        preview += "…"

    return ExtractedPdfResult(
        filename=filename or "strategy.pdf",
        page_count=page_count,
        total_chars=total_chars,
        extracted_chars=len(condensed),
        truncated=truncated,
        preview=preview,
        text=condensed,
        detected_sections=_detect_sections(full_text),
    )


def extract_pdf_base64(
    content_base64: str,
    filename: str = "strategy.pdf",
    max_chars: int = DEFAULT_MAX_CHARS,
) -> ExtractedPdfResult:
    """Decode base64 PDF payload (with or without data-URI prefix) and extract text."""
    cleaned = content_base64.strip()
    if "," in cleaned and cleaned[:40].lower().startswith("data:"):
        cleaned = cleaned.split(",", 1)[1]
    try:
        raw = base64.b64decode(cleaned, validate=True)
    except Exception as exc:
        raise ValueError(f"Invalid base64 PDF payload: {exc}") from exc
    return extract_pdf_bytes(raw_bytes=raw, filename=filename, max_chars=max_chars)
