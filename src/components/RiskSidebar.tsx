import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  SlidersHorizontal,
  Plus,
  Trash2,
  Download,
  RotateCcw,
} from 'lucide-react';
import type { DiffRow, RiskLevel, RiskRule } from '../types/docdiff';
import { compareRiskLevel, riskLevelLabel } from '../lib/riskRules';
import { triggerFileDownload } from '../lib/reportExport';

interface RiskSidebarProps {
  rows: DiffRow[];
  rules: RiskRule[];
  activeRowId: string | null;
  onJumpToRow: (rowId: string) => void;
  onToggleRule: (ruleId: string) => void;
  onAddRule: (rule: Omit<RiskRule, 'id'>) => void;
  onDeleteRule: (ruleId: string) => void;
  onResetRules: () => void;
}

export const RiskSidebar: React.FC<RiskSidebarProps> = ({
  rows,
  rules,
  activeRowId,
  onJumpToRow,
  onToggleRule,
  onAddRule,
  onDeleteRule,
  onResetRules,
}) => {
  const [tab, setTab] = useState<'findings' | 'rules'>('findings');
  const [newKeyword, setNewKeyword] = useState('');
  const [newCategory, setNewCategory] = useState('自定义条款');
  const [newLevel, setNewLevel] = useState<RiskLevel>('high');

  const riskRows = useMemo(() => {
    return rows
      .filter((r) => r.type !== 'equal' && r.risks.length > 0)
      .sort((a, b) => compareRiskLevel(a.highestRisk, b.highestRisk));
  }, [rows]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const kw = newKeyword.trim();
    if (!kw) return;
    onAddRule({
      keyword: kw,
      category: newCategory.trim() || '自定义条款',
      level: newLevel,
      description: `自定义重点关注词：${kw}`,
      enabled: true,
      builtin: false,
    });
    setNewKeyword('');
  };

  const handleExportRules = () => {
    triggerFileDownload(
      'superai-risk-rules.json',
      JSON.stringify(rules, null, 2),
      'application/json;charset=utf-8'
    );
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-[#E5E7EB] bg-[#F9FAFB]">
      {/* Tab switcher */}
      <div className="grid grid-cols-2 border-b border-[#E5E7EB] bg-white p-1.5 gap-1">
        <button
          type="button"
          onClick={() => setTab('findings')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
            tab === 'findings'
              ? 'bg-[#0F172A] text-white'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          风险预警 ({riskRows.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('rules')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
            tab === 'rules'
              ? 'bg-[#0F172A] text-white'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          风险词库 ({rules.filter((r) => r.enabled).length})
        </button>
      </div>

      {tab === 'findings' ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {riskRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-white p-5 text-center text-xs text-[#94A3B8]">
              当前比对变更中未命中已启用的风险关键词。
            </div>
          ) : (
            riskRows.map((row) => {
              const selected = activeRowId === row.id;
              const preview = (row.rightText || row.leftText).slice(0, 72);
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    onJumpToRow(row.id);
                    const el = document.getElementById(`diff-${row.id}`);
                    if (el && typeof el.scrollIntoView === 'function') {
                      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                  }}
                  className={`w-full rounded-lg border p-3 text-left transition ${
                    selected
                      ? 'border-[#0F172A] bg-white shadow-sm'
                      : 'border-[#E5E7EB] bg-white hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        row.highestRisk === 'high'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : row.highestRisk === 'medium'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-[#475569] border border-[#E5E7EB]'
                      }`}
                    >
                      {row.highestRisk ? riskLevelLabel(row.highestRisk) : '提醒'}
                    </span>
                    <span className="font-mono text-[11px] text-[#94A3B8]">
                      行 {row.leftLineNumber ?? '-'} → {row.rightLineNumber ?? '-'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {row.risks.map((rk) => (
                      <span
                        key={rk.ruleId}
                        className="rounded bg-[#F9FAFB] border border-[#E5E7EB] px-1.5 py-0.5 text-[11px] font-medium text-[#0F172A]"
                      >
                        {rk.keyword}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#475569]">
                    {preview}
                  </p>
                </button>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          <form onSubmit={handleAdd} className="border-b border-[#E5E7EB] bg-white p-3 space-y-2">
            <div className="text-xs font-semibold text-[#0F172A]">新增自定义风险词</div>
            <input
              type="text"
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              placeholder="输入关键词，如：连带担保、逾期利息"
              className="w-full rounded-md border border-[#E5E7EB] px-2.5 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="条款分类"
                className="flex-1 rounded-md border border-[#E5E7EB] px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
              />
              <select
                aria-label="选择风险等级"
                value={newLevel}
                onChange={(e) => setNewLevel(e.target.value as RiskLevel)}
                className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1.5 text-xs text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
              >
                <option value="high">高风险</option>
                <option value="medium">中风险</option>
                <option value="low">关注项</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-[#0F172A] py-1.5 text-xs font-medium text-white hover:bg-[#1E293B]"
            >
              <Plus className="h-3.5 w-3.5" />
              添加到规则库
            </button>
          </form>

          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2"
              >
                <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => onToggleRule(rule.id)}
                    className="h-3.5 w-3.5 accent-[#0F172A]"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-[#0F172A]">
                        {rule.keyword}
                      </span>
                      <span
                        className={`rounded px-1 py-0.2 text-[10px] ${
                          rule.level === 'high'
                            ? 'bg-red-50 text-red-700'
                            : rule.level === 'medium'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-[#475569]'
                        }`}
                      >
                        {riskLevelLabel(rule.level)}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[#94A3B8]">{rule.category}</div>
                  </div>
                </label>
                {!rule.builtin && (
                  <button
                    type="button"
                    onClick={() => onDeleteRule(rule.id)}
                    className="rounded p-1 text-[#94A3B8] hover:bg-red-50 hover:text-red-600"
                    title="删除自定义规则"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-[#E5E7EB] bg-white px-3 py-2 text-xs">
            <button
              type="button"
              onClick={onResetRules}
              className="inline-flex items-center gap-1 text-[#475569] hover:text-[#0F172A]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复默认
            </button>
            <button
              type="button"
              onClick={handleExportRules}
              className="inline-flex items-center gap-1 text-[#0F172A] font-medium hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              导出词表
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
