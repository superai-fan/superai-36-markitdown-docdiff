"""Unit & API integration tests for SuperAI DocDiff Studio FastAPI Bridge."""

from __future__ import annotations

import io
import zipfile

from fastapi.testclient import TestClient

from bridge.server import app

client = TestClient(app)


def _make_sample_docx_hex() -> str:
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>'
        "<w:r><w:t>年度技术服务合同</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>付款周期为 15 个工作日内，违约金不超过 5%。</w:t></w:r></w:p>"
        "<w:tbl>"
        "<w:tr><w:tc><w:p><w:r><w:t>阶段</w:t></w:r></w:p></w:tc>"
        "<w:tc><w:p><w:r><w:t>比例</w:t></w:r></w:p></w:tc></w:tr>"
        "<w:tr><w:tc><w:p><w:r><w:t>首付款</w:t></w:r></w:p></w:tc>"
        "<w:tc><w:p><w:r><w:t>50%</w:t></w:r></w:p></w:tc></w:tr>"
        "</w:tbl>"
        "</w:body>"
        "</w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", doc_xml.encode("utf-8"))
    return buf.getvalue().hex()


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert "docx" in data["supported_formats"]


def test_presets_crud_lifecycle() -> None:
    list_resp = client.get("/api/presets")
    assert list_resp.status_code == 200
    assert len(list_resp.json()["presets"]) >= 1

    create_resp = client.post(
        "/api/presets",
        json={
            "name": "采购补充规则",
            "description": "重点关注质保与验收",
            "rules": [
                {
                    "keyword": "质保期",
                    "category": "履约验收",
                    "level": "medium",
                    "description": "质保期限调整",
                    "enabled": True,
                }
            ],
        },
    )
    assert create_resp.status_code == 201
    preset_id = create_resp.json()["id"]

    del_resp = client.delete(f"/api/presets/{preset_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True

    missing_resp = client.delete(f"/api/presets/{preset_id}")
    assert missing_resp.status_code == 404


def test_convert_html_csv_json_and_docx() -> None:
    html_resp = client.post(
        "/api/convert",
        json={
            "filename": "clause.html",
            "format": "html",
            "content": "<h1>保密条款</h1><p>双方承担<strong>保密义务</strong>。</p><ul><li>期限三年</li></ul>",
        },
    )
    assert html_resp.status_code == 200
    assert "# 保密条款" in html_resp.json()["markdown"]
    assert "**保密义务**" in html_resp.json()["markdown"]

    csv_resp = client.post(
        "/api/convert",
        json={
            "filename": "fees.csv",
            "format": "csv",
            "content": "阶段,比例\n首款,50%\n尾款,50%",
        },
    )
    assert csv_resp.status_code == 200
    assert "| 阶段 | 比例 |" in csv_resp.json()["markdown"]
    assert "| 首款 | 50% |" in csv_resp.json()["markdown"]

    json_resp = client.post(
        "/api/convert",
        json={
            "filename": "meta.json",
            "format": "json",
            "content": '{"project": "SuperAI", "milestones": [{"step": "验收", "days": 15}]}',
        },
    )
    assert json_resp.status_code == 200
    assert "**project**" in json_resp.json()["markdown"]
    assert "| step | days |" in json_resp.json()["markdown"]

    docx_resp = client.post(
        "/api/convert",
        json={
            "filename": "contract.docx",
            "format": "docx",
            "content_hex": _make_sample_docx_hex(),
        },
    )
    assert docx_resp.status_code == 200
    md = docx_resp.json()["markdown"]
    assert "# 年度技术服务合同" in md
    assert "付款周期为 15 个工作日内" in md
    assert "| 阶段 | 比例 |" in md


def test_diff_and_risk_keyword_detection() -> None:
    resp = client.post(
        "/api/diff",
        json={
            "baseline_name": "V1.md",
            "revised_name": "V2.md",
            "baseline_text": "第一条 付款周期为 15 个工作日。\n第二条 违约金上限 5%。\n第三条 常规说明。",
            "revised_text": "第一条 付款周期为 45 个工作日。\n第二条 甲方可单方解约且违约金上限 20%，全部知识产权归甲方。\n第三条 常规说明。\n第四条 实行排他约束与连带担保。",
            "custom_keywords": ["连带担保"],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    summary = data["summary"]
    assert summary["equal_count"] == 1
    assert summary["modify_count"] == 2
    assert summary["insert_count"] == 1
    assert summary["high_risk_count"] >= 2

    all_keywords = {
        rk["keyword"]
        for finding in data["risk_findings"]
        for rk in finding["risks"]
    }
    assert "付款周期" in all_keywords
    assert "违约金" in all_keywords
    assert "单方解约" in all_keywords
    assert "知识产权" in all_keywords
    assert "排他" in all_keywords
    assert "连带担保" in all_keywords


def test_jobs_and_batch_endpoints() -> None:
    job_resp = client.post(
        "/api/jobs",
        json={
            "baseline_name": "old.html",
            "revised_name": "new.md",
            "baseline_format": "html",
            "revised_format": "md",
            "baseline_content": "<p>本合同到期不自动续约。</p>",
            "revised_content": "本合同到期自动续约 12 个月。",
        },
    )
    assert job_resp.status_code == 201
    job = job_resp.json()
    assert job["status"] == "completed"
    assert job["result"]["summary"]["change_count"] == 1

    get_resp = client.get(f"/api/jobs/{job['id']}")
    assert get_resp.status_code == 200
    assert get_resp.json()["id"] == job["id"]

    cancel_resp = client.post(f"/api/jobs/{job['id']}/cancel")
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"

    list_resp = client.get("/api/jobs")
    assert list_resp.status_code == 200
    assert any(item["id"] == job["id"] for item in list_resp.json()["jobs"])

    batch_resp = client.post(
        "/api/batch",
        json={
            "items": [
                {
                    "baseline_name": "a1.md",
                    "revised_name": "a2.md",
                    "baseline_content": "免责条款不变",
                    "revised_content": "免责范围扩大",
                },
                {
                    "baseline_name": "b1.md",
                    "revised_name": "b2.md",
                    "baseline_content": "管辖权归上海",
                    "revised_content": "提交北京仲裁",
                },
            ]
        },
    )
    assert batch_resp.status_code == 201
    batch = batch_resp.json()
    assert batch["total"] == 2
    assert len(batch["job_ids"]) == 2
