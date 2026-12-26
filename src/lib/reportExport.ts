import type { DiffRow, DiffSummary, ReviewAnnotation } from '../types/docdiff';
import { riskLevelLabel } from './riskRules';

const DISCLAIMER =
  '免责声明：本报告由「SuperAI 文档比对通」本地离线生成，仅用于文档文本差异核对与关键词辅助提醒，不构成任何法律意见或执业建议；关键商业与法务条款请以专业人员最终审阅为准。';

function statusLabel(status?: ReviewAnnotation['status']): string {
  switch (status) {
    case 'approved':
      return '已确认';
    case 'flagged':
      return '需协商';
    default:
      return '待核对';
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildMarkdownReport(params: {
  baselineName: string;
  revisedName: string;
  rows: DiffRow[];
  summary: DiffSummary;
  annotations: Record<string, ReviewAnnotation>;
}): string {
  const { baselineName, revisedName, rows, summary, annotations } = params;
  const now = new Date().toLocaleString('zh-CN');
  const changedRows = rows.filter((r) => r.type !== 'equal');
  const riskRows = changedRows.filter((r) => r.risks.length > 0);

  const lines: string[] = [
    '# 文档版本修订差异报告',
    '',
    `- **基准文档（旧版）**：${baselineName}`,
    `- **修订文档（新版）**：${revisedName}`,
    `- **生成时间**：${now}`,
    `- **变更统计**：共 ${summary.changeCount} 处变更（修改 ${summary.modifyCount} / 新增 ${summary.insertCount} / 删除 ${summary.deleteCount}），未变更 ${summary.equalCount} 行`,
    `- **风险提醒**：高风险 ${summary.highRiskCount} 处、中风险 ${summary.mediumRiskCount} 处、关注项 ${summary.lowRiskCount} 处`,
    '',
  ];

  if (riskRows.length > 0) {
    lines.push('## 一、重点风险条款变更清单', '');
    lines.push('| 行号（旧→新） | 风险等级 | 命中关键词 | 审阅状态 | 变更摘要 |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const row of riskRows) {
      const lineRef = `${row.leftLineNumber ?? '-'} → ${row.rightLineNumber ?? '-'}`;
      const level = row.highestRisk ? riskLevelLabel(row.highestRisk) : '-';
      const kws = row.risks.map((r) => r.keyword).join('、');
      const ann = annotations[row.id];
      const preview = (row.rightText || row.leftText).replace(/\|/g, '\\|').slice(0, 60);
      lines.push(`| ${lineRef} | ${level} | ${kws} | ${statusLabel(ann?.status)} | ${preview} |`);
    }
    lines.push('');
  }

  lines.push('## 二、逐项修订明细与审阅批注', '');
  if (changedRows.length === 0) {
    lines.push('两份文档内容完全一致，未检测到任何文本差异。', '');
  } else {
    changedRows.forEach((row, index) => {
      const typeName =
        row.type === 'modify' ? '修订' : row.type === 'insert' ? '新增' : '删除';
      const ann = annotations[row.id];
      const riskTag = row.highestRisk ? ` · [${riskLevelLabel(row.highestRisk)}]` : '';
      lines.push(
        `### 变更 #${index + 1}（${typeName} · 行 ${row.leftLineNumber ?? '-'} → ${row.rightLineNumber ?? '-'}）${riskTag}`
      );
      lines.push('');
      if (row.leftText) {
        lines.push(`- **旧版原文**：~~${row.leftText}~~`);
      }
      if (row.rightText) {
        lines.push(`- **新版内容**：${row.rightText}`);
      }
      if (row.risks.length > 0) {
        lines.push(
          `- **命中规则**：${row.risks.map((r) => `${r.keyword}（${r.category}）`).join('、')}`
        );
      }
      lines.push(`- **审阅状态**：${statusLabel(ann?.status)}`);
      if (ann?.comment?.trim()) {
        lines.push(`- **审阅批注**：${ann.comment.trim()}`);
      }
      lines.push('');
    });
  }

  lines.push('---', '', `> ${DISCLAIMER}`);
  return lines.join('\n');
}

export function buildHtmlReport(params: {
  baselineName: string;
  revisedName: string;
  rows: DiffRow[];
  summary: DiffSummary;
  annotations: Record<string, ReviewAnnotation>;
}): string {
  const { baselineName, revisedName, rows, summary, annotations } = params;
  const now = new Date().toLocaleString('zh-CN');
  const changedRows = rows.filter((r) => r.type !== 'equal');

  const renderTokens = (row: DiffRow, side: 'left' | 'right'): string => {
    const tokens = side === 'left' ? row.leftTokens : row.rightTokens;
    const fallback = side === 'left' ? row.leftText : row.rightText;
    if (!tokens || tokens.length === 0) return escapeHtml(fallback);
    return tokens
      .map((tok) => {
        const safe = escapeHtml(tok.text);
        if (tok.type === 'delete') return `<del class="tok-del">${safe}</del>`;
        if (tok.type === 'insert') return `<ins class="tok-ins">${safe}</ins>`;
        return safe;
      })
      .join('');
  };

  const rowsHtml = changedRows
    .map((row, idx) => {
      const ann = annotations[row.id];
      const badge = row.highestRisk
        ? `<span class="badge badge-${row.highestRisk}">${riskLevelLabel(row.highestRisk)}</span>`
        : '<span class="badge badge-neutral">常规变更</span>';
      const kwList =
        row.risks.length > 0
          ? `<div class="meta-line">命中规则：${row.risks.map((r) => escapeHtml(r.keyword)).join('、')}</div>`
          : '';
      const commentHtml = ann?.comment?.trim()
        ? `<div class="comment-box"><strong>审阅批注（${statusLabel(ann.status)}）：</strong>${escapeHtml(ann.comment.trim())}</div>`
        : `<div class="meta-line">审阅状态：${statusLabel(ann?.status)}</div>`;

      return `<section class="diff-card">
        <div class="card-head">
          <span class="card-title">变更 #${idx + 1} · 行 ${row.leftLineNumber ?? '-'} → ${row.rightLineNumber ?? '-'}</span>
          ${badge}
        </div>
        <div class="split-grid">
          <div class="pane pane-left">
            <div class="pane-label">基准版本（旧）</div>
            <div class="pane-text">${renderTokens(row, 'left') || '<span class="muted">（无对应行）</span>'}</div>
          </div>
          <div class="pane pane-right">
            <div class="pane-label">修订版本（新）</div>
            <div class="pane-text">${renderTokens(row, 'right') || '<span class="muted">（已删除）</span>'}</div>
          </div>
        </div>
        ${kwList}
        ${commentHtml}
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>修订差异报告 - ${escapeHtml(baselineName)} vs ${escapeHtml(revisedName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #0F172A; background: #FFFFFF; margin: 0; padding: 32px; line-height: 1.6; }
  .wrap { max-width: 1080px; margin: 0 auto; }
  header { border-bottom: 1px solid #E5E7EB; padding-bottom: 20px; margin-bottom: 24px; }
  h1 { font-size: 22px; margin: 0 0 8px; }
  .sub { color: #475569; font-size: 13px; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0 28px; }
  .stat { border: 1px solid #E5E7EB; border-radius: 8px; padding: 12px 14px; background: #F9FAFB; }
  .stat-k { font-size: 12px; color: #475569; }
  .stat-v { font-size: 22px; font-weight: 700; margin-top: 4px; }
  .diff-card { border: 1px solid #E5E7EB; border-radius: 8px; margin-bottom: 16px; overflow: hidden; }
  .card-head { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: #F9FAFB; border-bottom: 1px solid #E5E7EB; font-size: 13px; font-weight: 600; }
  .split-grid { display: grid; grid-template-columns: 1fr 1fr; }
  .pane { padding: 12px 14px; font-size: 13px; white-space: pre-wrap; word-break: break-word; }
  .pane-left { border-right: 1px solid #E5E7EB; }
  .pane-label { font-size: 11px; color: #94A3B8; margin-bottom: 6px; }
  .tok-del { background: #FEE2E2; color: #991B1B; text-decoration: line-through; padding: 0 2px; border-radius: 3px; }
  .tok-ins { background: #DCFCE7; color: #166534; text-decoration: none; padding: 0 2px; border-radius: 3px; font-weight: 600; }
  .badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; font-weight: 600; }
  .badge-high { background: #FEE2E2; color: #B91C1C; }
  .badge-medium { background: #FEF3C7; color: #92400E; }
  .badge-low { background: #E0F2FE; color: #075985; }
  .badge-neutral { background: #F1F5F9; color: #475569; }
  .meta-line { padding: 8px 14px; font-size: 12px; color: #475569; border-top: 1px solid #F1F5F9; }
  .comment-box { padding: 8px 14px; font-size: 12px; background: #F9FAFB; border-top: 1px solid #E5E7EB; }
  .muted { color: #94A3B8; }
  footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #E5E7EB; font-size: 12px; color: #475569; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>SuperAI 文档比对通 · 修订差异报告</h1>
    <div class="sub">基准文档：${escapeHtml(baselineName)} ｜ 修订文档：${escapeHtml(revisedName)} ｜ 生成时间：${escapeHtml(now)}</div>
  </header>
  <div class="stats">
    <div class="stat"><div class="stat-k">变更总数</div><div class="stat-v">${summary.changeCount}</div></div>
    <div class="stat"><div class="stat-k">修改 / 新增 / 删除</div><div class="stat-v">${summary.modifyCount} / ${summary.insertCount} / ${summary.deleteCount}</div></div>
    <div class="stat"><div class="stat-k">高风险条款变更</div><div class="stat-v" style="color:#B91C1C;">${summary.highRiskCount}</div></div>
    <div class="stat"><div class="stat-k">中风险 / 关注项</div><div class="stat-v">${summary.mediumRiskCount} / ${summary.lowRiskCount}</div></div>
  </div>
  ${rowsHtml || '<p class="muted">两份文档内容完全一致，未发现差异。</p>'}
  <footer>${escapeHtml(DISCLAIMER)}</footer>
</div>
</body>
</html>`;
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
