import { describe, expect, it } from 'vitest';
import { computeDocumentDiff, computeInlineTokens } from '../lib/diffEngine';
import { DEFAULT_RISK_RULES, scanRiskKeywords } from '../lib/riskRules';
import {
  csvToMarkdown,
  docxXmlToMarkdown,
  htmlToMarkdown,
  jsonToMarkdown,
} from '../lib/docConverter';
import { buildHtmlReport, buildMarkdownReport } from '../lib/reportExport';

describe('LCS Diff Engine & Risk Scanner', () => {
  it('computes line-level and token-level diffs accurately', () => {
    const oldText = '第一条 付款周期为 15 个工作日内支付。\n第二条 保持不变。\n第三条 旧条款将被删除。';
    const newText = '第一条 付款周期为 45 个工作日内支付。\n第二条 保持不变。\n第四条 新增排他限制条款。';

    const { rows, summary } = computeDocumentDiff(oldText, newText, DEFAULT_RISK_RULES);

    expect(summary.equalCount).toBe(1);
    expect(summary.modifyCount).toBe(2);
    expect(summary.changeCount).toBe(2);

    const firstRow = rows[0];
    expect(firstRow.type).toBe('modify');
    expect(firstRow.leftTokens?.some((t) => t.type === 'delete' && t.text === '15')).toBe(true);
    expect(firstRow.rightTokens?.some((t) => t.type === 'insert' && t.text === '45')).toBe(true);
    expect(firstRow.risks.some((r) => r.keyword === '付款周期')).toBe(true);
  });

  it('highlights inline token differences precisely for Chinese clauses', () => {
    const { leftTokens, rightTokens } = computeInlineTokens(
      '违约金不超过合同总额的 5%。',
      '违约金最高可达合同总额的 20%。'
    );
    expect(leftTokens.some((t) => t.type === 'delete' && t.text.includes('5'))).toBe(true);
    expect(rightTokens.some((t) => t.type === 'insert' && t.text.includes('20'))).toBe(true);
  });

  it('detects built-in and custom high-risk contract keywords', () => {
    const matches = scanRiskKeywords(
      '乙方可提前通知解除合同。',
      '甲方有权单方解约并收取高额违约金，且全部知识产权归甲方。',
      DEFAULT_RISK_RULES
    );
    const kws = matches.map((m) => m.keyword);
    expect(kws).toContain('单方解约');
    expect(kws).toContain('违约金');
    expect(kws).toContain('知识产权');
    expect(matches[0].level).toBe('high');
  });
});

describe('Offline Multi-Format Document Converter', () => {
  it('converts HTML with headings, lists, and tables to clean Markdown', () => {
    const html = `
      <h1>服务协议</h1>
      <p>甲方同意按照<strong>约定条款</strong>执行。</p>
      <ul><li>条款一</li><li>条款二</li></ul>
      <table><tr><th>项目</th><th>金额</th></tr><tr><td>运维</td><td>10000</td></tr></table>
    `;
    const md = htmlToMarkdown(html);
    expect(md).toContain('# 服务协议');
    expect(md).toContain('**约定条款**');
    expect(md).toContain('- 条款一');
    expect(md).toContain('| 项目 | 金额 |');
    expect(md).toContain('| 运维 | 10000 |');
  });

  it('converts CSV to Markdown table', () => {
    const csv = '条款编号,内容,风险等级\n1.1,"付款周期,45天",中风险';
    const md = csvToMarkdown(csv);
    expect(md).toContain('| 条款编号 | 内容 | 风险等级 |');
    expect(md).toContain('| 1.1 | 付款周期,45天 | 中风险 |');
  });

  it('converts structured JSON to readable Markdown', () => {
    const json = JSON.stringify({ contract: '年度维保', items: [{ name: '部署', price: 5000 }] });
    const md = jsonToMarkdown(json);
    expect(md).toContain('**contract**');
    expect(md).toContain('| name | price |');
  });

  it('converts DOCX word/document.xml to Markdown headings, paragraphs, and tables', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>技术合同</w:t></w:r></w:p>
          <w:p><w:r><w:t>付款周期为 15 个工作日内。</w:t></w:r></w:p>
        </w:body>
      </w:document>`;
    const md = docxXmlToMarkdown(xml);
    expect(md).toContain('# 技术合同');
    expect(md).toContain('付款周期为 15 个工作日内。');
  });
});

describe('Report Export Builders', () => {
  it('builds Markdown and standalone HTML reports with annotations and disclaimer', () => {
    const { rows, summary } = computeDocumentDiff(
      '违约金为 5%',
      '违约金为 20%',
      DEFAULT_RISK_RULES
    );
    const annotations = {
      [rows[0].id]: {
        rowId: rows[0].id,
        status: 'flagged' as const,
        comment: '比例过高，需退回法务协商',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    };

    const md = buildMarkdownReport({
      baselineName: 'V1.md',
      revisedName: 'V2.md',
      rows,
      summary,
      annotations,
    });
    expect(md).toContain('文档版本修订差异报告');
    expect(md).toContain('比例过高，需退回法务协商');
    expect(md).toContain('不构成任何法律意见');

    const html = buildHtmlReport({
      baselineName: 'V1.md',
      revisedName: 'V2.md',
      rows,
      summary,
      annotations,
    });
    expect(html).toContain('<del class="tok-del">');
    expect(html).toContain('<ins class="tok-ins">');
    expect(html).toContain('比例过高，需退回法务协商');
  });
});
