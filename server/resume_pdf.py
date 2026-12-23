"""
Format-preserving PDF resume analyzer, in-place editor, and ATS scorer.
Uses PyMuPDF (fitz) to keep the uploaded PDF's exact template, colors, lines,
shapes, images, margins, and typography while updating only content text blocks.
"""

import os
import re
import json
import uuid
import base64
import tempfile
from datetime import datetime, timezone
# pyrefly: ignore [missing-import]
import pymupdf as fitz  # PyMuPDF

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
IS_VERCEL = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))
RESUMES_DIR = os.path.join(tempfile.gettempdir(), "teak_resumes") if IS_VERCEL else os.path.join(BASE_DIR, "data", "resumes")
TAILORED_DIR = os.path.join(RESUMES_DIR, "tailored")
os.makedirs(TAILORED_DIR, exist_ok=True)

# Curated technical / ATS keyword dictionary for grounded scoring & gap detection
ATS_KEYWORDS = [
    "python", "javascript", "typescript", "java", "c++", "c#", "go", "golang", "rust",
    "ruby", "php", "kotlin", "swift", "sql", "nosql", "html", "css", "sass", "tailwind",
    "react", "react.js", "react native", "next.js", "vue", "vue.js", "angular", "svelte",
    "node.js", "node", "express", "fastapi", "flask", "django", "spring", "spring boot",
    "rails", "ruby on rails", "graphql", "rest", "restful", "rest api", "apis", "grpc",
    "postgresql", "postgres", "mysql", "mongodb", "redis", "elasticsearch", "cassandra",
    "dynamodb", "sqlite", "supabase", "firebase", "prisma", "spark", "kafka", "rabbitmq",
    "airflow", "etl", "data warehousing", "aws", "gcp", "azure", "docker", "kubernetes",
    "terraform", "pulumi", "ci/cd", "git", "github actions", "gitops", "jenkins", "linux",
    "nginx", "serverless", "microservices", "distributed systems", "system design",
    "prometheus", "grafana", "datadog", "opentelemetry", "webgl", "canvas", "crdt",
    "testing", "jest", "pytest", "cypress", "playwright", "agile", "scrum", "oop",
    "machine learning", "ml", "ai", "llm", "nlp", "pytorch", "tensorflow", "ocr",
    "security", "owasp", "oauth", "jwt", "soc2", "iso 27001", "blockchain", "solidity",
    "flutter", "android", "ios", "data structures", "algorithms", "problem solving",
    "performance optimization", "core web vitals", "accessibility", "api design",
]

SECTION_PATTERNS = [
    ("summary", re.compile(r"^(summary|professional summary|profile|objective|about me?)\s*:?$", re.I)),
    ("skills", re.compile(r"^(skills|technical skills|core skills|technologies|tech stack|tools)\s*:?$", re.I)),
    ("experience", re.compile(r"^(experience|work experience|employment|internship|internships)\s*:?$", re.I)),
    ("projects", re.compile(r"^(projects|selected projects|key projects|personal projects|academic projects)\s*:?$", re.I)),
    ("education", re.compile(r"^(education|academic background|academics)\s*:?$", re.I)),
    ("certifications", re.compile(r"^(certifications|certificates|awards|achievements|honors)\s*:?$", re.I)),
]

BULLET_RE = re.compile(r"^([•●▪◦▸‣\-–—\*]\s+)")
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE_RE = re.compile(r"(\+?\d[\d\s\-()]{7,}\d)")
URL_RE = re.compile(r"(https?://|www\.|github\.com|linkedin\.com)", re.I)
DATE_RANGE_RE = re.compile(
    r"((jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{4}|"
    r"\b(19|20)\d{2}\s*[-–—]\s*((19|20)\d{2}|present|current|expected)\b)",
    re.I,
)


def _safe_id(raw_id: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "", str(raw_id or ""))[:48]


def _sanitize_pdf_text(text: str) -> str:
    """Normalize unicode characters that built-in Base-14 PDF fonts cannot render."""
    replacements = {
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2013": "-",
        "\u2014": " - ",
        "\u2026": "...",
        "\u00a0": " ",
        "\u25aa": "-",
        "\u25cf": "-",
        "\u25e6": "-",
        "\u25b8": "-",
        "\u2023": "-",
        "\u2219": "-",
        "\u2022": "-",
        "\u00b7": "|",
    }
    for src, dst in replacements.items():
        text = text.replace(src, dst)
    # Strip any remaining non-latin-1 characters that Base-14 fonts render as '?'
    return "".join(ch if (32 <= ord(ch) <= 126 or ord(ch) == 10 or 160 <= ord(ch) <= 255) else " " for ch in text).strip()


def _map_base14_font(font_name: str, is_bold: bool, is_italic: bool) -> str:
    """Map an arbitrary embedded PDF font name to the closest PyMuPDF Base-14 font."""
    fn = (font_name or "").lower()
    if any(k in fn for k in ("courier", "mono", "consolas", "menlo", "fira code", "source code")):
        if is_bold and is_italic:
            return "cobi"
        if is_bold:
            return "cobo"
        if is_italic:
            return "coit"
        return "cour"
    if any(k in fn for k in ("times", "georgia", "garamond", "palatino", "serif", "cambria", "book", "minion")):
        if is_bold and is_italic:
            return "tibi"
        if is_bold:
            return "tibo"
        if is_italic:
            return "tiit"
        return "tiro"
    # Sans-serif default (matches Arial, Calibri, Helvetica, Inter, Roboto, Lato, etc.)
    if is_bold and is_italic:
        return "hebi"
    if is_bold:
        return "hebo"
    if is_italic:
        return "heit"
    return "helv"


def _int_color_to_rgb(color_int: int) -> tuple[float, float, float]:
    r = ((color_int >> 16) & 255) / 255.0
    g = ((color_int >> 8) & 255) / 255.0
    b = (color_int & 255) / 255.0
    return (r, g, b)


def _sample_background_color(page: fitz.Page, rect: fitz.Rect) -> tuple[float, float, float]:
    """Sample the most common corner/edge background color just outside a text block."""
    try:
        pad = 2.0
        clip = fitz.Rect(
            max(page.rect.x0, rect.x0 - pad),
            max(page.rect.y0, rect.y0 - pad),
            min(page.rect.x1, rect.x1 + pad),
            min(page.rect.y1, rect.y1 + pad),
        )
        pix = page.get_pixmap(clip=clip, dpi=36, colorspace=fitz.csRGB, alpha=False)
        w, h = pix.width, pix.height
        if w < 2 or h < 2:
            return (1.0, 1.0, 1.0)

        samples = []
        # Gather pixels from top and bottom edges (likely pure background, away from glyphs)
        for x in range(0, w, max(1, w // 10)):
            samples.append(pix.pixel(x, 0))
            samples.append(pix.pixel(x, h - 1))
        for y in range(0, h, max(1, h // 6)):
            samples.append(pix.pixel(0, y))
            samples.append(pix.pixel(w - 1, y))

        # Bucket slightly to find mode
        buckets: dict[tuple[int, int, int], list[tuple[int, int, int]]] = {}
        for r, g, b in samples:
            key = (r // 12, g // 12, b // 12)
            buckets.setdefault(key, []).append((r, g, b))
        best = max(buckets.values(), key=len)
        ar = sum(c[0] for c in best) / len(best) / 255.0
        ag = sum(c[1] for c in best) / len(best) / 255.0
        ab = sum(c[2] for c in best) / len(best) / 255.0
        # Snap near-white to pure white for crisp rendering
        if ar > 0.94 and ag > 0.94 and ab > 0.94:
            return (1.0, 1.0, 1.0)
        return (ar, ag, ab)
    except Exception:
        return (1.0, 1.0, 1.0)


def _detect_section(text: str) -> str | None:
    clean = text.strip()
    if len(clean) > 36:
        return None
    for sec, pat in SECTION_PATTERNS:
        if pat.match(clean):
            return sec
    return None


def _is_line_bold(spans: list[dict]) -> bool:
    if not spans:
        return False
    bold_chars = sum(
        len(s.get("text", ""))
        for s in spans
        if (s.get("flags", 0) & 16) or "bold" in str(s.get("font", "")).lower()
    )
    total_chars = max(1, sum(len(s.get("text", "")) for s in spans))
    return (bold_chars / total_chars) >= 0.6


def _is_line_italic(spans: list[dict]) -> bool:
    if not spans:
        return False
    it_chars = sum(
        len(s.get("text", ""))
        for s in spans
        if (s.get("flags", 0) & 2) or "italic" in str(s.get("font", "")).lower()
    )
    total_chars = max(1, sum(len(s.get("text", "")) for s in spans))
    return (it_chars / total_chars) >= 0.6


def _dominant_style(spans: list[dict]) -> dict:
    """Pick the font style of the longest non-whitespace span in a group."""
    non_empty = [s for s in spans if s.get("text", "").strip()]
    if not non_empty:
        return {"font": "helv", "size": 10.0, "bold": False, "italic": False, "color": (0, 0, 0)}
    dom = max(non_empty, key=lambda s: len(s.get("text", "").strip()))
    flags = dom.get("flags", 0)
    fname = str(dom.get("font", "helv"))
    is_bold = bool((flags & 16) or "bold" in fname.lower())
    is_italic = bool((flags & 2) or "italic" in fname.lower() or "oblique" in fname.lower())
    return {
        "font": fname,
        "size": float(dom.get("size", 10.0)),
        "bold": is_bold,
        "italic": is_italic,
        "color": _int_color_to_rgb(int(dom.get("color", 0))),
    }


def extract_resume_structure(pdf_path: str) -> tuple[str, list[dict], int]:
    """
    Parse a PDF resume into:
      - full_text (clean reading text)
      - items: list of paragraph/bullet items with exact bbox & typography metadata
      - page_count
    """
    doc = fitz.open(pdf_path)
    page_count = len(doc)
    full_text_parts: list[str] = []
    all_items: list[dict] = []

    # Determine dominant body font size across the document
    size_weights: dict[float, int] = {}
    for page in doc:
        for blk in page.get_text("dict").get("blocks", []):
            if blk.get("type") != 0:
                continue
            for ln in blk.get("lines", []):
                for sp in ln.get("spans", []):
                    t = sp.get("text", "").strip()
                    if len(t) >= 4:
                        sz = round(float(sp.get("size", 10.0)), 1)
                        size_weights[sz] = size_weights.get(sz, 0) + len(t)
    body_size = max(size_weights, key=size_weights.get) if size_weights else 10.0

    current_section = "header"

    for p_idx, page in enumerate(doc):
        page_dict = page.get_text("dict")
        raw_lines = []

        for b_idx, blk in enumerate(page_dict.get("blocks", [])):
            if blk.get("type") != 0:
                continue
            for ln in blk.get("lines", []):
                spans = ln.get("spans", [])
                text = "".join(s.get("text", "") for s in spans)
                text = re.sub(r"[ \t]+", " ", text).strip()
                if not text:
                    continue
                bbox = ln.get("bbox", blk.get("bbox"))
                raw_lines.append({
                    "page": p_idx,
                    "block": b_idx,
                    "bbox": list(bbox),
                    "text": text,
                    "spans": spans,
                })

        # Sort lines visually top-to-bottom within each block/column
        raw_lines.sort(key=lambda l: (l["block"], round(l["bbox"][1], 1), l["bbox"][0]))
        full_text_parts.extend(l["text"] for l in raw_lines)

        # Group contiguous lines inside the same block into editable items
        groups: list[list[dict]] = []
        for ln in raw_lines:
            sec_hit = _detect_section(ln["text"])
            starts_bullet = bool(BULLET_RE.match(ln["text"]))
            is_skills_kv = bool(re.match(r"^[A-Za-z &/+-]{2,26}:\s+\S", ln["text"]))

            if not groups:
                groups.append([ln])
                continue

            prev = groups[-1][-1]
            same_block = prev["block"] == ln["block"]
            prev_h = max(6.0, prev["bbox"][3] - prev["bbox"][1])
            v_gap = ln["bbox"][1] - prev["bbox"][3]
            close_vertically = -2.0 <= v_gap <= max(8.5, prev_h * 0.95)
            prev_sec_hit = _detect_section(prev["text"])

            # Do not merge headings, new bullets, separate skills K:V lines, or bold title lines
            prev_bold = _is_line_bold(prev["spans"])
            curr_bold = _is_line_bold(ln["spans"])
            prev_is_title_like = prev_bold and len(prev["text"]) < 70 and not BULLET_RE.match(prev["text"])

            if (
                same_block
                and close_vertically
                and not sec_hit
                and not prev_sec_hit
                and not starts_bullet
                and not is_skills_kv
                and not prev_is_title_like
                and not (curr_bold and not prev_bold)
            ):
                groups[-1].append(ln)
            else:
                groups.append([ln])

        for g_idx, grp in enumerate(groups):
            joined = " ".join(l["text"] for l in grp).strip()
            sec_hit = _detect_section(joined)
            if sec_hit:
                current_section = sec_hit

            x0 = min(l["bbox"][0] for l in grp)
            y0 = min(l["bbox"][1] for l in grp)
            x1 = max(l["bbox"][2] for l in grp)
            y1 = max(l["bbox"][3] for l in grp)

            all_spans = [s for l in grp for s in l["spans"]]
            style = _dominant_style(all_spans)
            bullet_match = BULLET_RE.match(joined)
            bullet_prefix = bullet_match.group(1) if bullet_match else ""
            body_text = joined[len(bullet_prefix):].strip() if bullet_prefix else joined

            # Decide whether this item should be editable (preserve headers/contacts/edu/dates)
            is_contact = bool(EMAIL_RE.search(joined) or URL_RE.search(joined) or PHONE_RE.search(joined))
            is_date_only = bool(DATE_RANGE_RE.search(joined) and len(joined) < 35)
            is_large_heading = style["size"] >= (body_size + 1.4)
            is_skills_line = current_section == "skills" and not sec_hit and len(body_text) >= 8
            is_edu_protected = current_section == "education" and not sec_hit

            editable = True
            if sec_hit or is_large_heading or is_contact or is_date_only or is_edu_protected:
                editable = False
            elif current_section == "header":
                editable = False
            elif is_skills_line:
                editable = True
            elif len(body_text) < 28:
                editable = False
            elif style["bold"] and len(body_text) < 75 and not bullet_prefix:
                # Likely a company / role / project title line — keep formatting intact!
                editable = False

            all_items.append({
                "id": f"p{p_idx}_i{g_idx}",
                "page": p_idx,
                "bbox": [round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)],
                "text": joined,
                "bodyText": body_text,
                "bulletPrefix": bullet_prefix,
                "section": current_section,
                "editable": editable,
                "fontName": style["font"],
                "fontSize": round(style["size"], 2),
                "isBold": style["bold"],
                "isItalic": style["italic"],
                "colorRgb": [round(c, 3) for c in style["color"]],
                "lineCount": len(grp),
                "maxChars": max(len(joined) + 12, int(len(joined) * 1.18)),
            })

    doc.close()
    return "\n".join(full_text_parts), all_items, page_count


def render_pdf_previews(pdf_path: str, max_pages: int = 2, dpi: int = 115) -> list[str]:
    """Render PDF pages to base64 data-URI PNG previews for side-by-side comparison."""
    doc = fitz.open(pdf_path)
    previews = []
    try:
        for i in range(min(len(doc), max_pages)):
            pix = doc[i].get_pixmap(dpi=dpi, alpha=False)
            b64 = base64.b64encode(pix.tobytes("png")).decode("ascii")
            previews.append(f"data:image/png;base64,{b64}")
    finally:
        doc.close()
    return previews


def save_uploaded_resume(file_bytes: bytes, original_filename: str) -> dict:
    """Validate, store, parse, and preview an uploaded PDF resume."""
    if not file_bytes or not file_bytes.startswith(b"%PDF"):
        raise ValueError("Uploaded file is not a valid PDF document.")

    resume_id = uuid.uuid4().hex[:12]
    pdf_path = os.path.join(RESUMES_DIR, f"{resume_id}.pdf")
    meta_path = os.path.join(RESUMES_DIR, f"{resume_id}.json")
    os.makedirs(RESUMES_DIR, exist_ok=True)

    with open(pdf_path, "wb") as f:
        f.write(file_bytes)

    try:
        full_text, items, page_count = extract_resume_structure(pdf_path)
        previews = render_pdf_previews(pdf_path, max_pages=2, dpi=110)
    except Exception as e:
        if os.path.exists(pdf_path):
            os.remove(pdf_path)
        raise ValueError(f"Could not parse PDF: {e}")

    safe_name = os.path.basename(original_filename or "resume.pdf")
    editable_items = [it for it in items if it["editable"]]

    meta = {
        "resumeId": resume_id,
        "filename": safe_name,
        "pageCount": page_count,
        "uploadedAt": datetime.now(timezone.utc).isoformat(),
        "extractedText": full_text,
        "items": items,
        "editableCount": len(editable_items),
        "sectionsFound": sorted(set(it["section"] for it in items if it["section"] != "header")),
    }
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

    return {
        "resumeId": resume_id,
        "filename": safe_name,
        "pageCount": page_count,
        "uploadedAt": meta["uploadedAt"],
        "extractedText": full_text,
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
        "sectionsFound": meta["sectionsFound"],
        "previews": previews,
    }


def load_resume_meta(resume_id: str, fallback_pdf_bytes: bytes | None = None, filename: str = "resume.pdf") -> tuple[str, dict]:
    rid = _safe_id(resume_id)
    pdf_path = os.path.join(RESUMES_DIR, f"{rid}.pdf")
    meta_path = os.path.join(RESUMES_DIR, f"{rid}.json")
    if rid and os.path.exists(pdf_path) and os.path.exists(meta_path):
        with open(meta_path, "r", encoding="utf-8") as f:
            meta = json.load(f)
        return pdf_path, meta

    # Stateless serverless fallback (Vercel cold start): recreate from base64 PDF sent by client
    if fallback_pdf_bytes and fallback_pdf_bytes.startswith(b"%PDF"):
        os.makedirs(RESUMES_DIR, exist_ok=True)
        rid = rid or uuid.uuid4().hex[:12]
        pdf_path = os.path.join(RESUMES_DIR, f"{rid}.pdf")
        with open(pdf_path, "wb") as f:
            f.write(fallback_pdf_bytes)
        full_text, items, page_count = extract_resume_structure(pdf_path)
        meta = {
            "resumeId": rid,
            "filename": os.path.basename(filename or "resume.pdf"),
            "pageCount": page_count,
            "uploadedAt": datetime.now(timezone.utc).isoformat(),
            "extractedText": full_text,
            "items": items,
            "editableCount": sum(1 for it in items if it["editable"]),
            "sectionsFound": sorted(set(it["section"] for it in items if it["section"] != "header")),
        }
        return pdf_path, meta

    raise FileNotFoundError("Uploaded resume not found. Please upload your PDF again.")


def _keyword_present(keyword: str, text_lower: str) -> bool:
    escaped = re.escape(keyword.lower())
    pattern = r"(?<![a-z0-9])" + escaped + r"(?![a-z0-9])"
    return bool(re.search(pattern, text_lower))


def analyze_ats(resume_text: str, job: dict) -> dict:
    """Compute a grounded ATS compatibility score and real matched/missing keywords."""
    jd_blob = " ".join([
        str(job.get("title", "")),
        " ".join(job.get("qualifications", []) or []),
        " ".join(job.get("desired", []) or []),
        str(job.get("summary", "")),
    ]).lower()
    res_lower = (resume_text or "").lower()

    jd_keywords = []
    seen = set()
    for kw in ATS_KEYWORDS:
        if kw not in seen and _keyword_present(kw, jd_blob):
            jd_keywords.append(kw)
            seen.add(kw)

    # Also capture notable capitalized tech terms from JD if list is sparse
    if len(jd_keywords) < 5:
        extras = re.findall(r"\b(?:AWS|GCP|API|SQL|CI/CD|ETL|SDK|SaaS|Kubernetes|Docker|TypeScript|Python|React|Java|Go)\b", jd_blob, re.I)
        for ex in extras:
            k = ex.lower()
            if k not in seen:
                jd_keywords.append(k)
                seen.add(k)

    if not jd_keywords:
        return {"score": 76, "matched": [], "missing": [], "totalKeywords": 0}

    matched = [kw for kw in jd_keywords if _keyword_present(kw, res_lower)]
    missing = [kw for kw in jd_keywords if kw not in matched]

    ratio = len(matched) / len(jd_keywords)
    score = int(round(38 + ratio * 58))
    score = max(35, min(98, score))

    return {
        "score": score,
        "matched": matched[:14],
        "missing": missing[:14],
        "totalKeywords": len(jd_keywords),
    }


def extract_json_object(raw_text: str) -> dict:
    """Robustly parse a JSON object returned by an LLM (even wrapped in markdown fences)."""
    cleaned = (raw_text or "").strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.I)
    if fence:
        cleaned = fence.group(1).strip()
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            return obj
    except json.JSONDecodeError:
        pass
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        return json.loads(cleaned[start : end + 1])
    raise ValueError("LLM response did not contain valid JSON edits.")


def build_pdf_edit_prompt(editable_items: list[dict], job: dict, missing_keywords: list[str]) -> str:
    """Build strict JSON editing prompt instructing the LLM to keep template length intact."""
    payload = [
        {
            "id": it["id"],
            "section": it["section"],
            "maxChars": it["maxChars"],
            "text": it["text"],
        }
        for it in editable_items[:28]
    ]
    req = "\n".join(f"- {q}" for q in (job.get("qualifications") or [])[:8])
    des = "\n".join(f"- {d}" for d in (job.get("desired") or [])[:6])
    miss = ", ".join(missing_keywords[:10]) if missing_keywords else "None identified"

    return (
        f"You are editing ONLY the text content of a candidate's existing PDF resume in-place "
        f'for the role "{job.get("title", "")}" at "{job.get("company", "")}".\n'
        f"The visual PDF template, layout, fonts, and boxes will stay IDENTICAL — so every edited "
        f"item MUST stay strictly within its `maxChars` limit.\n\n"
        f"Target Job Required Qualifications:\n{req}\n\n"
        f"Target Job Desired Qualifications:\n{des}\n\n"
        f"Missing ATS Keywords to weave in naturally (ONLY where truthful/plausible for the candidate's existing work):\n{miss}\n\n"
        f"Rules:\n"
        f"1. Keep the same bullet prefix (e.g. '• ') if the original item starts with one.\n"
        f"2. NEVER invent fake degrees, employers, dates, or unrelated claims.\n"
        f"3. Do NOT exceed `maxChars` for any item — tighter is better than overflowing.\n"
        f"4. Prioritize optimizing the summary, skills lines, and project/experience bullets.\n"
        f"5. Return ONLY a valid JSON object matching this exact shape (no commentary):\n"
        f'{{"edits": {{"<id>": "<rewritten text>"}}}}\n\n'
        f"Editable Resume Blocks:\n{json.dumps(payload, ensure_ascii=False)}"
    )


def apply_smart_keyword_edits(editable_items: list[dict], missing_keywords: list[str], job: dict) -> dict[str, str]:
    """
    Lightweight non-LLM fallback that keeps the PDF template intact while appending
    relevant target keywords to the Skills section (clearly marked for user review).
    """
    del job
    edits: dict[str, str] = {}
    if not missing_keywords:
        return edits

    skills_items = [it for it in editable_items if it["section"] == "skills"]
    if skills_items:
        target = skills_items[-1]
        existing = target["text"].rstrip(" .,;")
        add_list = [kw.upper() if len(kw) <= 3 else kw.title() for kw in missing_keywords[:4]]
        addition = ", ".join(add_list)
        candidate = f"{existing}, {addition}" if existing else addition
        # Allow a little room for skills line expansion without colliding
        if len(candidate) <= int(target["maxChars"] * 1.25):
            edits[target["id"]] = candidate
        else:
            trimmed = f"{existing}, {add_list[0]}"
            edits[target["id"]] = trimmed
    return edits


def apply_edits_to_pdf(
    src_pdf_path: str,
    dst_pdf_path: str,
    items: list[dict],
    edits: dict[str, str],
) -> tuple[list[dict], str]:
    """
    Apply text replacements directly inside a copy of the original PDF while preserving
    every background shape, border, divider line, logo, font style, and color.
    Returns (changes_log, updated_full_text).
    """
    doc = fitz.open(src_pdf_path)
    items_by_id = {it["id"]: it for it in items}
    changes: list[dict] = []

    # Group pending edits by page
    edits_by_page: dict[int, list[tuple[dict, str, tuple[float, float, float]]]] = {}
    for item_id, new_raw in (edits or {}).items():
        it = items_by_id.get(item_id)
        if not it:
            continue
        new_clean = _sanitize_pdf_text(str(new_raw or ""))
        orig_clean = _sanitize_pdf_text(it["text"])
        if not new_clean or new_clean == orig_clean:
            continue
        # Ensure original bullet prefix stays intact if original had one
        bp = it.get("bulletPrefix", "")
        if bp and not BULLET_RE.match(new_clean):
            new_clean = _sanitize_pdf_text(bp) + new_clean
        edits_by_page.setdefault(it["page"], []).append((it, new_clean, (1.0, 1.0, 1.0)))

    for p_idx, page_edits in edits_by_page.items():
        page = doc[p_idx]

        # 1. Sample exact background color behind each edited rect BEFORE redacting
        prepared = []
        for it, new_text, _ in page_edits:
            rect = fitz.Rect(it["bbox"])
            bg_rgb = _sample_background_color(page, rect)
            prepared.append((it, new_text, rect, bg_rgb))

        # 2. Add text-only redactions (keep images, logos, divider lines & shapes untouched!)
        for _, _, rect, bg_rgb in prepared:
            redact_rect = fitz.Rect(rect.x0 - 0.8, rect.y0 - 0.5, rect.x1 + 1.0, rect.y1 + 0.8)
            page.add_redact_annot(redact_rect, fill=bg_rgb)

        page.apply_redactions(
            images=fitz.PDF_REDACT_IMAGE_NONE,
            graphics=fitz.PDF_REDACT_LINE_ART_NONE,
        )

        # Compute safe single-column right text boundary (avoids wrapping short Skills lines prematurely)
        page_text_items = [x for x in items if x["page"] == p_idx]
        widest_x1 = max((x["bbox"][2] for x in page_text_items), default=page.rect.x1 - 36)

        # 3. Re-insert edited text matching original font family, weight, color, and bounds
        for it, new_text, rect, _ in prepared:
            fontname = _map_base14_font(it["fontName"], it["isBold"], it["isItalic"])
            orig_size = float(it["fontSize"] or 10.0)
            color = tuple(it.get("colorRgb", [0, 0, 0]))

            # Only widen to widest_x1 if no other text sits to the right on the same vertical band (e.g. 2-column layout)
            has_right_neighbor = any(
                other["id"] != it["id"]
                and other["bbox"][0] > rect.x1 + 6
                and not (other["bbox"][3] < rect.y0 or other["bbox"][1] > rect.y1)
                for other in page_text_items
            )
            if has_right_neighbor:
                max_x1 = min(page.rect.x1 - 18, rect.x1 + 12)
            else:
                max_x1 = min(page.rect.x1 - 24, max(rect.x1 + 12, widest_x1))
            box = fitz.Rect(rect.x0, rect.y0 - 0.6, max_x1, rect.y1 + 3.0)

            fitted_size = orig_size
            rc = -1
            min_size = max(6.5, orig_size - 2.2)
            while fitted_size >= min_size:
                rc = page.insert_textbox(
                    box,
                    new_text,
                    fontname=fontname,
                    fontsize=fitted_size,
                    color=color,
                    align=fitz.TEXT_ALIGN_LEFT,
                )
                if rc >= 0:
                    break
                # Retry cleanly on the slightly smaller font size using a redaction-free check
                fitted_size = round(fitted_size - 0.35, 2)

            if rc < 0:
                # Expand downward slightly as last resort so no content is silently dropped
                expanded = fitz.Rect(box.x0, box.y0, box.x1, min(page.rect.y1 - 16, box.y1 + 12))
                page.insert_textbox(
                    expanded,
                    new_text,
                    fontname=fontname,
                    fontsize=min_size,
                    color=color,
                    align=fitz.TEXT_ALIGN_LEFT,
                )

            changes.append({
                "id": it["id"],
                "section": it["section"],
                "before": it["text"],
                "after": new_text,
                "fontSizeUsed": fitted_size,
            })

    os.makedirs(os.path.dirname(dst_pdf_path), exist_ok=True)
    doc.save(dst_pdf_path, garbage=3, deflate=True)
    updated_text = "\n".join(page.get_text("text") for page in doc)
    doc.close()
    return changes, updated_text


def get_tailored_pdf_path(file_id: str) -> str:
    safe = _safe_id(file_id)
    path = os.path.join(TAILORED_DIR, f"{safe}.pdf")
    if not safe or not os.path.exists(path):
        raise FileNotFoundError("Tailored PDF not found.")
    return path
