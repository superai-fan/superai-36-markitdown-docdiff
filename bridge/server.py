"""SuperAI DocDiff Studio — Lightweight Offline Python FastAPI Bridge.

Provides local offline multi-format document conversion (HTML, CSV, JSON, TXT,
Markdown, DOCX ZIP XML -> clean Markdown), real line & token diff calculation
via stdlib difflib, commercial/contract risk keyword scanning, preset CRUD,
and single/batch job processing.
"""

from __future__ import annotations

import csv
import difflib
import io
import json
import re
import uuid
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone
from html.parser import HTMLParser
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

APP_VERSION = "1.0.0"

app = FastAPI(
    title="SuperAI 文档比对通本地解析服务",
    version=APP_VERSION,
    description="离线文档转 Markdown、精细差异比对与商业风险词巡检服务",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Built-in Risk Keyword Rules
# ---------------------------------------------------------------------------

RiskLevel = Literal["high", "medium", "low"]
RISK_PRIORITY: dict[str, int] = {"high": 3, "medium": 2, "low": 1}


class RiskRuleItem(BaseModel):
    id: str = Field(default_factory=lambda: f"rule-{uuid.uuid4().hex[:8]}")
    keyword: str
    category: str = "自定义条款"
    level: RiskLevel = "medium"
    description: str = ""
    enabled: bool = True


DEFAULT_RISK_RULES: list[dict[str, Any]] = [
    {
        "id": "rule-penalty",
        "keyword": "违约金",
        "category": "违约与赔偿",
        "level": "high",
        "description": "涉及违约金比例或计算基数变动",
        "enabled": True,
    },
    {
        "id": "rule-cap",
        "keyword": "赔偿上限",
        "category": "违约与赔偿",
        "level": "high",
        "description": "责任赔偿上限发生变化",
        "enabled": True,
    },
    {
        "id": "rule-unilateral-1",
        "keyword": "单方解除",
        "category": "单方解约",
        "level": "high",
        "description": "单方解除权或提前通知期变动",
        "enabled": True,
    },
    {
        "id": "rule-unilateral-2",
        "keyword": "单方解约",
        "category": "单方解约",
        "level": "high",
        "description": "单方解约条件或补偿机制变动",
        "enabled": True,
    },
    {
        "id": "rule-exclusivity",
        "keyword": "排他",
        "category": "排他与限制",
        "level": "high",
        "description": "排他性合作或业务限制条款",
        "enabled": True,
    },
    {
        "id": "rule-auto-renew",
        "keyword": "自动续约",
        "category": "续约与期限",
        "level": "medium",
        "description": "默认自动续约或顺延窗口",
        "enabled": True,
    },
    {
        "id": "rule-disclaimer",
        "keyword": "免责",
        "category": "免责与责任限制",
        "level": "high",
        "description": "免责条件与免责边界变动",
        "enabled": True,
    },
    {
        "id": "rule-jurisdiction",
        "keyword": "管辖权",
        "category": "争议管辖",
        "level": "medium",
        "description": "争议解决法院或管辖地变动",
        "enabled": True,
    },
    {
        "id": "rule-arbitration",
        "keyword": "仲裁",
        "category": "争议管辖",
        "level": "medium",
        "description": "仲裁机构或仲裁条款变动",
        "enabled": True,
    },
    {
        "id": "rule-payment",
        "keyword": "付款周期",
        "category": "付款与结算",
        "level": "medium",
        "description": "付款节点、账期或比例变动",
        "enabled": True,
    },
    {
        "id": "rule-ip",
        "keyword": "知识产权",
        "category": "知识产权归属",
        "level": "high",
        "description": "知识产权与交付成果权属变动",
        "enabled": True,
    },
]


# ---------------------------------------------------------------------------
# Offline Multi-Format Document -> Markdown Converters
# ---------------------------------------------------------------------------


def _normalize_md(text: str) -> str:
    cleaned = text.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _escape_md_cell(value: str) -> str:
    return value.replace("|", "\\|").replace("\r", " ").replace("\n", " ").strip()


class _HtmlToMarkdownParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip_depth = 0
        self._in_table = False
        self._table_rows: list[list[str]] = []
        self._current_row: list[str] | None = None
        self._current_cell: list[str] | None = None
        self._list_stack: list[tuple[str, int]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t in ("script", "style", "noscript"):
            self._skip_depth += 1
            return
        if self._skip_depth > 0:
            return

        if t in ("h1", "h2", "h3", "h4", "h5", "h6"):
            level = int(t[1])
            self.parts.append(f"\n{'#' * level} ")
        elif t in ("p", "div", "section", "article"):
            self.parts.append("\n")
        elif t == "br":
            self.parts.append("\n")
        elif t == "hr":
            self.parts.append("\n---\n")
        elif t in ("strong", "b"):
            self.parts.append("**")
        elif t in ("em", "i"):
            self.parts.append("*")
        elif t == "code":
            self.parts.append("`")
        elif t == "ul":
            self._list_stack.append(("ul", 0))
            self.parts.append("\n")
        elif t == "ol":
            self._list_stack.append(("ol", 0))
            self.parts.append("\n")
        elif t == "li":
            if self._list_stack:
                kind, count = self._list_stack[-1]
                count += 1
                self._list_stack[-1] = (kind, count)
                prefix = f"{count}. " if kind == "ol" else "- "
            else:
                prefix = "- "
            self.parts.append(f"\n{prefix}")
        elif t == "table":
            self._in_table = True
            self._table_rows = []
        elif t == "tr" and self._in_table:
            self._current_row = []
        elif t in ("th", "td") and self._in_table:
            self._current_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("script", "style", "noscript"):
            self._skip_depth = max(0, self._skip_depth - 1)
            return
        if self._skip_depth > 0:
            return

        if t in ("h1", "h2", "h3", "h4", "h5", "h6", "p", "div", "section", "article"):
            self.parts.append("\n")
        elif t in ("strong", "b"):
            self.parts.append("**")
        elif t in ("em", "i"):
            self.parts.append("*")
        elif t == "code":
            self.parts.append("`")
        elif t in ("ul", "ol"):
            if self._list_stack:
                self._list_stack.pop()
            self.parts.append("\n")
        elif t in ("th", "td") and self._in_table and self._current_cell is not None:
            cell_text = _escape_md_cell("".join(self._current_cell))
            if self._current_row is not None:
                self._current_row.append(cell_text)
            self._current_cell = None
        elif t == "tr" and self._in_table and self._current_row is not None:
            if any(c for c in self._current_row):
                self._table_rows.append(self._current_row)
            self._current_row = None
        elif t == "table" and self._in_table:
            self._in_table = False
            if self._table_rows:
                cols = max(len(r) for r in self._table_rows)
                padded = [r + [""] * (cols - len(r)) for r in self._table_rows]
                lines = [
                    "| " + " | ".join(padded[0]) + " |",
                    "| " + " | ".join(["---"] * cols) + " |",
                ]
                for row in padded[1:]:
                    lines.append("| " + " | ".join(row) + " |")
                self.parts.append("\n" + "\n".join(lines) + "\n")
            self._table_rows = []

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        compact = re.sub(r"\s+", " ", data)
        if not compact.strip():
            return
        if self._in_table and self._current_cell is not None:
            self._current_cell.append(compact)
        else:
            self.parts.append(compact)

    def get_markdown(self) -> str:
        raw = "".join(self.parts)
        lines = [line.rstrip() for line in raw.splitlines()]
        return _normalize_md("\n".join(lines))


def convert_html_to_markdown(html_text: str) -> str:
    parser = _HtmlToMarkdownParser()
    parser.feed(html_text)
    parser.close()
    return parser.get_markdown()


def convert_csv_to_markdown(csv_text: str) -> str:
    reader = csv.reader(io.StringIO(csv_text))
    rows = [row for row in reader if any(cell.strip() for cell in row)]
    if not rows:
        return ""
    cols = max(len(r) for r in rows)
    padded = [[_escape_md_cell(c) for c in (r + [""] * (cols - len(r)))] for r in rows]
    lines = [
        "| " + " | ".join(padded[0]) + " |",
        "| " + " | ".join(["---"] * cols) + " |",
    ]
    for row in padded[1:]:
        lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)


def _render_json_value(value: Any, depth: int = 1) -> str:
    if value is None:
        return "`null`"
    if isinstance(value, (str, int, float, bool)):
        return str(value)
    if isinstance(value, list):
        if not value:
            return "（空列表）"
        if all(isinstance(item, dict) for item in value):
            keys: list[str] = []
            for item in value:
                for k in item.keys():
                    if k not in keys:
                        keys.append(str(k))
            if 0 < len(keys) <= 8:
                lines = [
                    "| " + " | ".join(_escape_md_cell(k) for k in keys) + " |",
                    "| " + " | ".join(["---"] * len(keys)) + " |",
                ]
                for item in value:
                    lines.append(
                        "| "
                        + " | ".join(_escape_md_cell(str(item.get(k, ""))) for k in keys)
                        + " |"
                    )
                return "\n".join(lines)
        return "\n".join(f"- {json.dumps(item, ensure_ascii=False) if isinstance(item, (dict, list)) else item}" for item in value)
    if isinstance(value, dict):
        if not value:
            return "（空对象）"
        prefix = "#" * min(depth + 1, 6)
        blocks: list[str] = []
        for k, v in value.items():
            if isinstance(v, (dict, list)):
                blocks.append(f"{prefix} {k}\n\n{_render_json_value(v, depth + 1)}")
            else:
                blocks.append(f"- **{k}**：{_render_json_value(v, depth + 1)}")
        return "\n\n".join(blocks)
    return str(value)


def convert_json_to_markdown(json_text: str) -> str:
    try:
        parsed = json.loads(json_text)
    except json.JSONDecodeError:
        return _normalize_md(f"```json\n{json_text.strip()}\n```")
    return _normalize_md(_render_json_value(parsed, 1))


def convert_docx_bytes_to_markdown(raw_bytes: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            if "word/document.xml" not in zf.namelist():
                raise ValueError("DOCX 压缩包内缺少 word/document.xml")
            xml_bytes = zf.read("word/document.xml")
    except (zipfile.BadZipFile, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"无效的 DOCX 文档：{exc}") from exc

    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    root = ET.fromstring(xml_bytes)
    body = root.find("w:body", ns)
    if body is None:
        return ""

    blocks: list[str] = []
    for child in body:
        local = child.tag.split("}")[-1]
        if local == "p":
            style_el = child.find("./w:pPr/w:pStyle", ns)
            style_val = ""
            if style_el is not None:
                style_val = style_el.attrib.get(f"{{{ns['w']}}}val", "") or style_el.attrib.get("val", "")
            text = "".join(t.text or "" for t in child.findall(".//w:t", ns)).strip()
            if not text:
                continue
            heading_match = re.search(r"Heading(\d)|标题\s*(\d)", style_val, re.IGNORECASE)
            if heading_match:
                lvl = min(int(heading_match.group(1) or heading_match.group(2) or 1), 6)
                blocks.append(f"{'#' * lvl} {text}")
            else:
                blocks.append(text)
        elif local == "tbl":
            matrix: list[list[str]] = []
            for tr in child.findall("w:tr", ns):
                row_cells: list[str] = []
                for tc in tr.findall("w:tc", ns):
                    cell_text = "".join(t.text or "" for t in tc.findall(".//w:t", ns))
                    row_cells.append(_escape_md_cell(cell_text))
                if row_cells:
                    matrix.append(row_cells)
            if matrix:
                cols = max(len(r) for r in matrix)
                padded = [r + [""] * (cols - len(r)) for r in matrix]
                lines = [
                    "| " + " | ".join(padded[0]) + " |",
                    "| " + " | ".join(["---"] * cols) + " |",
                ]
                for row in padded[1:]:
                    lines.append("| " + " | ".join(row) + " |")
                blocks.append("\n".join(lines))

    return _normalize_md("\n\n".join(blocks))


def convert_document(fmt: str, content: str, content_hex: str) -> str:
    fmt_lower = fmt.lower().strip()
    if fmt_lower == "docx":
        if not content_hex:
            raise HTTPException(status_code=400, detail="DOCX 转换需要提供 content_hex 数据")
        try:
            raw_bytes = bytes.fromhex(content_hex)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="content_hex 解码失败") from exc
        return convert_docx_bytes_to_markdown(raw_bytes)
    if fmt_lower in ("html", "htm"):
        return convert_html_to_markdown(content)
    if fmt_lower == "csv":
        return convert_csv_to_markdown(content)
    if fmt_lower == "json":
        return convert_json_to_markdown(content)
    return _normalize_md(content)


# ---------------------------------------------------------------------------
# Diff & Risk Scanner Engine (stdlib difflib)
# ---------------------------------------------------------------------------

TOKEN_PATTERN = re.compile(r"[A-Za-z0-9]+(?:[._%-][A-Za-z0-9]+)*|\s+|.")


def _tokenize(line: str) -> list[str]:
    return TOKEN_PATTERN.findall(line)


def _inline_token_diff(left: str, right: str) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    a = _tokenize(left)
    b = _tokenize(right)
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    left_tokens: list[dict[str, str]] = []
    right_tokens: list[dict[str, str]] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            txt = "".join(a[i1:i2])
            if txt:
                left_tokens.append({"type": "equal", "text": txt})
                right_tokens.append({"type": "equal", "text": txt})
        elif tag == "delete":
            txt = "".join(a[i1:i2])
            if txt:
                left_tokens.append({"type": "delete", "text": txt})
        elif tag == "insert":
            txt = "".join(b[j1:j2])
            if txt:
                right_tokens.append({"type": "insert", "text": txt})
        elif tag == "replace":
            ltxt = "".join(a[i1:i2])
            rtxt = "".join(b[j1:j2])
            if ltxt:
                left_tokens.append({"type": "delete", "text": ltxt})
            if rtxt:
                right_tokens.append({"type": "insert", "text": rtxt})
    return left_tokens, right_tokens


def _scan_risks(left_text: str, right_text: str, rules: list[dict[str, Any]]) -> list[dict[str, Any]]:
    combined = f"{left_text}\n{right_text}".lower()
    matched: list[dict[str, Any]] = []
    seen: set[str] = set()
    for rule in rules:
        if not rule.get("enabled", True):
            continue
        kw = str(rule.get("keyword", "")).strip()
        if not kw:
            continue
        if kw.lower() in combined and kw.lower() not in seen:
            seen.add(kw.lower())
            matched.append(
                {
                    "rule_id": rule.get("id", kw),
                    "keyword": kw,
                    "category": rule.get("category", "自定义条款"),
                    "level": rule.get("level", "medium"),
                    "description": rule.get("description", ""),
                }
            )
    matched.sort(key=lambda r: RISK_PRIORITY.get(r["level"], 0), reverse=True)
    return matched


def compute_diff_report(
    baseline_text: str,
    revised_text: str,
    custom_keywords: list[str] | None = None,
    rules_override: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    rules = list(rules_override) if rules_override is not None else [dict(r) for r in DEFAULT_RISK_RULES]
    if custom_keywords:
        for kw in custom_keywords:
            cleaned = kw.strip()
            if cleaned:
                rules.append(
                    {
                        "id": f"custom-{cleaned}",
                        "keyword": cleaned,
                        "category": "自定义风险词",
                        "level": "high",
                        "description": f"自定义重点关注词：{cleaned}",
                        "enabled": True,
                    }
                )

    left_lines = baseline_text.replace("\r\n", "\n").replace("\r", "\n").split("\n") if baseline_text else []
    right_lines = revised_text.replace("\r\n", "\n").replace("\r", "\n").split("\n") if revised_text else []
    sm = difflib.SequenceMatcher(a=left_lines, b=right_lines, autojunk=False)

    rows: list[dict[str, Any]] = []
    risk_findings: list[dict[str, Any]] = []
    row_idx = 0

    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for offset in range(i2 - i1):
                txt = left_lines[i1 + offset]
                rows.append(
                    {
                        "id": f"row-{row_idx}",
                        "type": "equal",
                        "left_line": i1 + offset + 1,
                        "right_line": j1 + offset + 1,
                        "left_text": txt,
                        "right_text": txt,
                        "left_tokens": [],
                        "right_tokens": [],
                        "risks": [],
                        "highest_risk": None,
                    }
                )
                row_idx += 1
        elif tag == "delete":
            for offset in range(i2 - i1):
                ltxt = left_lines[i1 + offset]
                risks = _scan_risks(ltxt, "", rules)
                highest = risks[0]["level"] if risks else None
                row = {
                    "id": f"row-{row_idx}",
                    "type": "delete",
                    "left_line": i1 + offset + 1,
                    "right_line": None,
                    "left_text": ltxt,
                    "right_text": "",
                    "left_tokens": [{"type": "delete", "text": ltxt}],
                    "right_tokens": [],
                    "risks": risks,
                    "highest_risk": highest,
                }
                rows.append(row)
                if risks:
                    risk_findings.append(row)
                row_idx += 1
        elif tag == "insert":
            for offset in range(j2 - j1):
                rtxt = right_lines[j1 + offset]
                risks = _scan_risks("", rtxt, rules)
                highest = risks[0]["level"] if risks else None
                row = {
                    "id": f"row-{row_idx}",
                    "type": "insert",
                    "left_line": None,
                    "right_line": j1 + offset + 1,
                    "left_text": "",
                    "right_text": rtxt,
                    "left_tokens": [],
                    "right_tokens": [{"type": "insert", "text": rtxt}],
                    "risks": risks,
                    "highest_risk": highest,
                }
                rows.append(row)
                if risks:
                    risk_findings.append(row)
                row_idx += 1
        elif tag == "replace":
            l_slice = left_lines[i1:i2]
            r_slice = right_lines[j1:j2]
            paired = min(len(l_slice), len(r_slice))
            for k in range(paired):
                ltxt = l_slice[k]
                rtxt = r_slice[k]
                ltok, rtok = _inline_token_diff(ltxt, rtxt)
                risks = _scan_risks(ltxt, rtxt, rules)
                highest = risks[0]["level"] if risks else None
                row = {
                    "id": f"row-{row_idx}",
                    "type": "modify",
                    "left_line": i1 + k + 1,
                    "right_line": j1 + k + 1,
                    "left_text": ltxt,
                    "right_text": rtxt,
                    "left_tokens": ltok,
                    "right_tokens": rtok,
                    "risks": risks,
                    "highest_risk": highest,
                }
                rows.append(row)
                if risks:
                    risk_findings.append(row)
                row_idx += 1
            for k in range(paired, len(l_slice)):
                ltxt = l_slice[k]
                risks = _scan_risks(ltxt, "", rules)
                highest = risks[0]["level"] if risks else None
                row = {
                    "id": f"row-{row_idx}",
                    "type": "delete",
                    "left_line": i1 + k + 1,
                    "right_line": None,
                    "left_text": ltxt,
                    "right_text": "",
                    "left_tokens": [{"type": "delete", "text": ltxt}],
                    "right_tokens": [],
                    "risks": risks,
                    "highest_risk": highest,
                }
                rows.append(row)
                if risks:
                    risk_findings.append(row)
                row_idx += 1
            for k in range(paired, len(r_slice)):
                rtxt = r_slice[k]
                risks = _scan_risks("", rtxt, rules)
                highest = risks[0]["level"] if risks else None
                row = {
                    "id": f"row-{row_idx}",
                    "type": "insert",
                    "left_line": None,
                    "right_line": j1 + k + 1,
                    "left_text": "",
                    "right_text": rtxt,
                    "left_tokens": [],
                    "right_tokens": [{"type": "insert", "text": rtxt}],
                    "risks": risks,
                    "highest_risk": highest,
                }
                rows.append(row)
                if risks:
                    risk_findings.append(row)
                row_idx += 1

    summary = {
        "total_rows": len(rows),
        "equal_count": sum(1 for r in rows if r["type"] == "equal"),
        "insert_count": sum(1 for r in rows if r["type"] == "insert"),
        "delete_count": sum(1 for r in rows if r["type"] == "delete"),
        "modify_count": sum(1 for r in rows if r["type"] == "modify"),
        "change_count": sum(1 for r in rows if r["type"] != "equal"),
        "high_risk_count": sum(1 for r in rows if r["highest_risk"] == "high"),
        "medium_risk_count": sum(1 for r in rows if r["highest_risk"] == "medium"),
        "low_risk_count": sum(1 for r in rows if r["highest_risk"] == "low"),
    }

    return {
        "summary": summary,
        "rows": rows,
        "risk_findings": risk_findings,
    }


# ---------------------------------------------------------------------------
# In-memory Stores (Presets & Jobs)
# ---------------------------------------------------------------------------

PRESETS_STORE: dict[str, dict[str, Any]] = {
    "preset-commercial-default": {
        "id": "preset-commercial-default",
        "name": "商业合同通用风险规则库",
        "description": "覆盖违约金、单方解约、排他、自动续约、免责、管辖权、付款周期与知识产权归属。",
        "rules": [dict(r) for r in DEFAULT_RISK_RULES],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
}

JOBS_STORE: dict[str, dict[str, Any]] = {}


# ---------------------------------------------------------------------------
# Request / Response Schemas
# ---------------------------------------------------------------------------


class PresetCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = ""
    rules: list[RiskRuleItem] = Field(default_factory=list)


class ConvertRequest(BaseModel):
    filename: str = "document.txt"
    format: Literal["md", "txt", "html", "htm", "csv", "json", "docx"] = "txt"
    content: str = ""
    content_hex: str = ""


class DiffRequest(BaseModel):
    baseline_name: str = "基准文档.md"
    revised_name: str = "修订文档.md"
    baseline_text: str = ""
    revised_text: str = ""
    custom_keywords: list[str] = Field(default_factory=list)
    preset_id: str | None = None


class JobCreateRequest(BaseModel):
    baseline_name: str = "基准文档.md"
    revised_name: str = "修订文档.md"
    baseline_format: Literal["md", "txt", "html", "htm", "csv", "json", "docx"] = "md"
    revised_format: Literal["md", "txt", "html", "htm", "csv", "json", "docx"] = "md"
    baseline_content: str = ""
    revised_content: str = ""
    baseline_hex: str = ""
    revised_hex: str = ""
    custom_keywords: list[str] = Field(default_factory=list)
    preset_id: str | None = None


class BatchRequest(BaseModel):
    items: list[JobCreateRequest] = Field(..., min_length=1, max_length=50)


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/health")
def get_health() -> dict[str, Any]:
    active_jobs = sum(1 for j in JOBS_STORE.values() if j["status"] in ("queued", "running"))
    return {
        "status": "ok",
        "service": "SuperAI 文档比对通本地解析服务",
        "version": APP_VERSION,
        "mode": "offline",
        "active_jobs": active_jobs,
        "total_jobs": len(JOBS_STORE),
        "supported_formats": ["md", "txt", "html", "csv", "json", "docx"],
    }


@app.get("/api/presets")
def list_presets() -> dict[str, Any]:
    return {"presets": list(PRESETS_STORE.values())}


@app.post("/api/presets", status_code=201)
def create_preset(req: PresetCreateRequest) -> dict[str, Any]:
    preset_id = f"preset-{uuid.uuid4().hex[:10]}"
    preset = {
        "id": preset_id,
        "name": req.name.strip(),
        "description": req.description.strip(),
        "rules": [r.model_dump() for r in req.rules],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    PRESETS_STORE[preset_id] = preset
    return preset


@app.delete("/api/presets/{preset_id}")
def delete_preset(preset_id: str) -> dict[str, Any]:
    if preset_id not in PRESETS_STORE:
        raise HTTPException(status_code=404, detail="未找到指定风险规则预设")
    deleted = PRESETS_STORE.pop(preset_id)
    return {"deleted": True, "id": deleted["id"]}


@app.post("/api/convert")
def convert_endpoint(req: ConvertRequest) -> dict[str, Any]:
    markdown = convert_document(req.format, req.content, req.content_hex)
    return {
        "filename": req.filename,
        "format": req.format,
        "markdown": markdown,
        "char_count": len(markdown),
        "line_count": len(markdown.splitlines()) if markdown else 0,
    }


@app.post("/api/diff")
def diff_endpoint(req: DiffRequest) -> dict[str, Any]:
    rules_override: list[dict[str, Any]] | None = None
    if req.preset_id:
        if req.preset_id not in PRESETS_STORE:
            raise HTTPException(status_code=404, detail="指定的风险规则预设不存在")
        rules_override = PRESETS_STORE[req.preset_id]["rules"]

    report = compute_diff_report(
        baseline_text=req.baseline_text,
        revised_text=req.revised_text,
        custom_keywords=req.custom_keywords,
        rules_override=rules_override,
    )
    return {
        "baseline_name": req.baseline_name,
        "revised_name": req.revised_name,
        **report,
    }


def _run_job(req: JobCreateRequest) -> dict[str, Any]:
    job_id = f"job-{uuid.uuid4().hex[:10]}"
    now = datetime.now(timezone.utc).isoformat()
    rules_override: list[dict[str, Any]] | None = None
    if req.preset_id and req.preset_id in PRESETS_STORE:
        rules_override = PRESETS_STORE[req.preset_id]["rules"]

    baseline_md = convert_document(req.baseline_format, req.baseline_content, req.baseline_hex)
    revised_md = convert_document(req.revised_format, req.revised_content, req.revised_hex)
    report = compute_diff_report(
        baseline_text=baseline_md,
        revised_text=revised_md,
        custom_keywords=req.custom_keywords,
        rules_override=rules_override,
    )

    stages = [
        {"stage": "convert_baseline_md", "progress": 20, "message": "已完成基准文档标准化转换"},
        {"stage": "convert_revised_md", "progress": 40, "message": "已完成修订文档标准化转换"},
        {"stage": "align_paragraphs", "progress": 60, "message": "已完成段落与行级对齐"},
        {"stage": "compute_diff", "progress": 80, "message": "已完成逐行与逐词差异计算"},
        {"stage": "scan_keywords", "progress": 95, "message": "已完成风险条款关键词巡检"},
        {"stage": "completed", "progress": 100, "message": "比对任务执行完成"},
    ]

    job = {
        "id": job_id,
        "status": "completed",
        "baseline_name": req.baseline_name,
        "revised_name": req.revised_name,
        "created_at": now,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "stages": stages,
        "result": {
            "baseline_markdown": baseline_md,
            "revised_markdown": revised_md,
            **report,
        },
    }
    JOBS_STORE[job_id] = job
    return job


@app.post("/api/jobs", status_code=201)
def create_job(req: JobCreateRequest) -> dict[str, Any]:
    return _run_job(req)


@app.get("/api/jobs")
def list_jobs() -> dict[str, Any]:
    summaries = [
        {
            "id": j["id"],
            "status": j["status"],
            "baseline_name": j["baseline_name"],
            "revised_name": j["revised_name"],
            "created_at": j["created_at"],
            "summary": j["result"]["summary"],
        }
        for j in JOBS_STORE.values()
    ]
    return {"jobs": summaries}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> dict[str, Any]:
    if job_id not in JOBS_STORE:
        raise HTTPException(status_code=404, detail="未找到指定比对任务")
    return JOBS_STORE[job_id]


@app.post("/api/jobs/{job_id}/cancel")
def cancel_job(job_id: str) -> dict[str, Any]:
    if job_id not in JOBS_STORE:
        raise HTTPException(status_code=404, detail="未找到指定比对任务")
    job = JOBS_STORE[job_id]
    job["status"] = "cancelled"
    job["updated_at"] = datetime.now(timezone.utc).isoformat()
    return {"id": job_id, "status": job["status"]}


@app.post("/api/batch", status_code=201)
def create_batch(req: BatchRequest) -> dict[str, Any]:
    batch_id = f"batch-{uuid.uuid4().hex[:10]}"
    jobs = [_run_job(item) for item in req.items]
    return {
        "batch_id": batch_id,
        "total": len(jobs),
        "completed": len(jobs),
        "job_ids": [j["id"] for j in jobs],
        "summaries": [
            {
                "job_id": j["id"],
                "baseline_name": j["baseline_name"],
                "revised_name": j["revised_name"],
                "summary": j["result"]["summary"],
            }
            for j in jobs
        ],
    }
