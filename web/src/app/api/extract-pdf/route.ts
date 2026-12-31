import { NextResponse } from "next/server";
import { extractText, getDocumentProxy } from "unpdf";

export const runtime = "nodejs";

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
const DEFAULT_MAX_CHARS = 12_000; // ~3,000 tokens — safe for Groq 8K TPM

const SECTION_KEYWORDS = [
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
];

function normalizeText(raw: string): string {
  return raw
    .replace(/\u0000/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function detectSections(text: string): string[] {
  const lower = text.toLowerCase();
  const mapping: Array<[string, string]> = [
    ["Abstract", "abstract"],
    ["Methodology", "methodology"],
    ["Entry / Signals", "entry"],
    ["Exit Rules", "exit"],
    ["Indicators / Formulas", "indicator"],
    ["Stop-Loss / Risk", "stop"],
    ["Position Sizing", "sizing"],
    ["Backtest / Results", "backtest"],
  ];
  const found: string[] = [];
  for (const [label, needle] of mapping) {
    if (lower.includes(needle) && !found.includes(label)) {
      found.push(label);
    }
  }
  return found;
}

function condenseForLlm(pages: string[], maxChars: number): { text: string; truncated: boolean } {
  const joined = pages
    .map((p, i) => (p.trim() ? `--- Page ${i + 1} ---\n${p}` : ""))
    .filter(Boolean)
    .join("\n\n");

  if (joined.length <= maxChars) {
    return { text: joined, truncated: false };
  }

  const scored = pages
    .map((pageText, idx) => {
      if (!pageText.trim()) return { score: -1, idx, pageText };
      const low = pageText.toLowerCase();
      let score = 0;
      for (const kw of SECTION_KEYWORDS) {
        if (low.includes(kw)) score += 3;
      }
      if (/[=<>%]|\b(ATR|EMA|RSI|VWAP|SMA)\b/.test(pageText)) {
        score += 4;
      }
      if (idx === 0) score += 100;
      return { score, idx, pageText };
    })
    .filter((item) => item.score >= 0);

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  const chosen = new Set<number>();
  let used = 0;
  for (const item of scored) {
    const blockLen = item.pageText.length + 24;
    if (used + blockLen <= maxChars || chosen.size === 0) {
      chosen.add(item.idx);
      used += blockLen;
    }
    if (used >= maxChars) break;
  }

  const ordered = Array.from(chosen)
    .sort((a, b) => a - b)
    .map((idx) => `--- Page ${idx + 1} ---\n${pages[idx] ?? ""}`)
    .join("\n\n");

  if (ordered.length > maxChars) {
    return {
      text: `${ordered.slice(0, maxChars - 60).trimEnd()}\n\n[... truncated for model context limit]`,
      truncated: true,
    };
  }
  return { text: ordered, truncated: true };
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { detail: "Please attach a PDF file under the 'file' field." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json({ detail: "Uploaded PDF file is empty." }, { status: 400 });
    }
    if (file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { detail: "PDF exceeds the 15 MB upload limit." },
        { status: 400 }
      );
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const header = new TextDecoder("ascii").decode(buffer.slice(0, 16)).trimStart();
    if (!header.startsWith("%PDF-")) {
      return NextResponse.json(
        { detail: "Invalid file format: please upload a valid PDF (.pdf) document." },
        { status: 400 }
      );
    }

    const pdf = await getDocumentProxy(buffer);
    const { totalPages, text: rawPages } = await extractText(pdf, { mergePages: false });
    const pageList = (Array.isArray(rawPages) ? rawPages : [String(rawPages || "")])
      .slice(0, 80)
      .map((p) => normalizeText(String(p || "")));

    const fullText = pageList.filter(Boolean).join("\n\n");
    if (fullText.length < 30) {
      return NextResponse.json(
        {
          detail:
            "No selectable text was found in this PDF (it may be a scanned image). Please upload a text-based PDF or paste the rules.",
        },
        { status: 400 }
      );
    }

    const { text: condensed, truncated } = condenseForLlm(pageList, DEFAULT_MAX_CHARS);
    const previewBase = fullText.slice(0, 360).replace(/\n/g, " ").trim();
    const preview = fullText.length > 360 ? `${previewBase}…` : previewBase;

    return NextResponse.json({
      ok: true,
      filename: file.name || "strategy.pdf",
      page_count: totalPages || pageList.length,
      total_chars: fullText.length,
      extracted_chars: condensed.length,
      truncated,
      preview,
      text: condensed,
      detected_sections: detectSections(fullText),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to parse PDF document.";
    return NextResponse.json({ detail: `Could not scan PDF: ${msg}` }, { status: 400 });
  }
}
