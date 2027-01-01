"""Unit tests for PDF strategy paper extraction and /api/ai/extract-pdf."""

from __future__ import annotations

import base64
import zlib

from fastapi.testclient import TestClient

from backend.ai.pdf_parser import extract_pdf_base64, extract_pdf_bytes
from backend.api.main import create_app


def _build_minimal_pdf(pages_text: list[str]) -> bytes:
    """Create a valid multi-page text PDF in pure Python (no external writer needed)."""
    objects: list[bytes] = []

    # Object 1: Catalog, Object 2: Pages, Object 3: Font
    page_obj_nums = [4 + i * 2 for i in range(len(pages_text))]
    kids_ref = " ".join(f"{n} 0 R" for n in page_obj_nums)

    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids_ref}] /Count {len(pages_text)} >>\nendobj\n".encode(
            "ascii"
        )
    )
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )

    for idx, text in enumerate(pages_text):
        page_num = 4 + idx * 2
        content_num = page_num + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        lines = escaped.split("\n")
        stream_parts = ["BT", "/F1 11 Tf", "50 750 Td", "14 TL"]
        for i, line in enumerate(lines):
            if i == 0:
                stream_parts.append(f"({line}) Tj")
            else:
                stream_parts.append(f"T* ({line}) Tj")
        stream_parts.append("ET")
        stream_bytes = zlib.compress("\n".join(stream_parts).encode("latin-1"))

        objects.append(
            f"{page_num} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_num} 0 R >>\nendobj\n".encode(
                "ascii"
            )
        )
        objects.append(
            f"{content_num} 0 obj\n<< /Length {len(stream_bytes)} /Filter /FlateDecode >>\nstream\n".encode(
                "ascii"
            )
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )

    out = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return bytes(out)


def test_extract_pdf_bytes_parses_strategy_paper() -> None:
    pdf_bytes = _build_minimal_pdf(
        [
            "Abstract: Intraday Opening Range Breakout Strategy on Gold (XAUUSD)\n"
            "Methodology: Compute the first 15m range high and low after London open.",
            "Entry Rules: Go long when close breaks above opening range high with RSI > 55.\n"
            "Exit Rules: Stop loss at 1.5x ATR below entry and take profit at 2.0R.",
        ]
    )
    res = extract_pdf_bytes(pdf_bytes, filename="orb_paper.pdf")
    assert res.page_count == 2
    assert res.filename == "orb_paper.pdf"
    assert "Opening Range Breakout" in res.text
    assert "1.5x ATR" in res.text
    assert not res.truncated
    assert "Abstract" in res.detected_sections
    assert "Entry / Signals" in res.detected_sections
    assert "Stop-Loss / Risk" in res.detected_sections


def test_extract_pdf_rejects_non_pdf() -> None:
    try:
        extract_pdf_bytes(b"Not a real PDF file at all", filename="fake.pdf")
    except ValueError as exc:
        assert "valid PDF" in str(exc)
    else:
        raise AssertionError("Expected ValueError for invalid PDF bytes")


def test_extract_pdf_endpoint_via_fastapi() -> None:
    pdf_bytes = _build_minimal_pdf(
        [
            "Strategy Paper: Dual EMA Momentum with Volatility Sizing\n"
            "Entry: Fast EMA(12) crosses above Slow EMA(26). Stop loss = 1.5 * ATR(14)."
        ]
    )
    b64 = base64.b64encode(pdf_bytes).decode("ascii")

    app = create_app()
    client = TestClient(app)

    resp = client.post(
        "/api/ai/extract-pdf",
        json={"filename": "dual_ema.pdf", "content_base64": b64},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    assert body["filename"] == "dual_ema.pdf"
    assert body["page_count"] == 1
    assert "Dual EMA Momentum" in body["text"]

    bad = client.post(
        "/api/ai/extract-pdf",
        json={"filename": "bad.pdf", "content_base64": base64.b64encode(b"plain text").decode("ascii")},
    )
    assert bad.status_code == 400


def test_long_pinescript_chat_turn_accepted() -> None:
    from backend.ai.groq_builder import ChatTurn
    from backend.api.main import AgentTurnRequest

    long_script = "strategy('VWAP + EMA')\n" + ("if longCondition\n    strategy.entry('L', strategy.long)\n" * 160)
    assert len(long_script) > 6000
    turn = ChatTurn(role="user", content=long_script)
    req = AgentTurnRequest(messages=[turn])
    assert len(req.messages[0].content) == len(long_script)
