import React, { useMemo, useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Columns2,
  AlignJustify,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Filter,
} from 'lucide-react';
import type {
  ChangeFilter,
  DiffRow,
  DiffSummary,
  DiffViewMode,
  InlineToken,
  ReviewAnnotation,
  ReviewStatus,
} from '../types/docdiff';
import { riskLevelLabel } from '../lib/riskRules';

interface DiffWorkspaceProps {
  baselineName: string;
  revisedName: string;
  rows: DiffRow[];
  summary: DiffSummary;
  viewMode: DiffViewMode;
  changeFilter: ChangeFilter;
  activeRowId: string | null;
  annotations: Record<string, ReviewAnnotation>;
  onChangeViewMode: (mode: DiffViewMode) => void;
  onChangeFilter: (filter: ChangeFilter) => void;
  onSelectRow: (rowId: string) => void;
  onUpdateAnnotation: (rowId: string, status: ReviewStatus, comment: string) => void;
}

const FILTER_OPTIONS: { id: ChangeFilter; label: string }[] = [
  { id: 'all', label: '全部内容' },
  { id: 'changes_only', label: '仅看变更' },
  { id: 'high_risk', label: '高风险变更' },
  { id: 'added', label: '仅看新增' },
  { id: 'removed_or_modified', label: '仅看删改' },
];

function renderTokens(tokens: InlineToken[] | undefined, fallbackText: string): React.ReactNode {
  if (!tokens || tokens.length === 0) {
    return fallbackText || <span className="text-[#94A3B8] italic">（空）</span>;
  }
  return tokens.map((tok, index) => {
    if (tok.type === 'delete') {
      return (
        <del
          key={index}
          className="rounded bg-red-100 px-0.5 text-red-800 line-through decoration-red-500"
        >
          {tok.text}
        </del>
      );
    }
    if (tok.type === 'insert') {
      return (
        <ins
          key={index}
          className="rounded bg-emerald-100 px-0.5 font-medium text-emerald-900 no-underline"
        >
          {tok.text}
        </ins>
      );
    }
    return <React.Fragment key={index}>{tok.text}</React.Fragment>;
  });
}

function renderRiskBadge(level: DiffRow['highestRisk']): React.ReactNode {
  if (!level) return null;
  if (level === 'high') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] font-medium text-red-700">
        <AlertTriangle className="h-3 w-3" />
        {riskLevelLabel(level)}
      </span>
    );
  }
  if (level === 'medium') {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
        {riskLevelLabel(level)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 border border-[#E5E7EB] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
      {riskLevelLabel(level)}
    </span>
  );
}

function statusPill(status?: ReviewStatus): React.ReactNode {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#16A34A]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        已确认
      </span>
    );
  }
  if (status === 'flagged') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600">
        <AlertTriangle className="h-3.5 w-3.5" />
        需协商
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
      <Clock className="h-3.5 w-3.5" />
      待核对
    </span>
  );
}

export const DiffWorkspace: React.FC<DiffWorkspaceProps> = ({
  baselineName,
  revisedName,
  rows,
  summary,
  viewMode,
  changeFilter,
  activeRowId,
  annotations,
  onChangeViewMode,
  onChangeFilter,
  onSelectRow,
  onUpdateAnnotation,
}) => {
  const [openCommentRowId, setOpenCommentRowId] = useState<string | null>(null);
  const [draftComment, setDraftComment] = useState<string>('');

  const visibleRows = useMemo(() => {
    switch (changeFilter) {
      case 'changes_only':
        return rows.filter((r) => r.type !== 'equal');
      case 'high_risk':
        return rows.filter((r) => r.type !== 'equal' && r.highestRisk === 'high');
      case 'added':
        return rows.filter((r) => r.type === 'insert');
      case 'removed_or_modified':
        return rows.filter((r) => r.type === 'delete' || r.type === 'modify');
      default:
        return rows;
    }
  }, [rows, changeFilter]);

  const changedRows = useMemo(
    () => visibleRows.filter((r) => r.type !== 'equal'),
    [visibleRows]
  );

  const currentChangeIndex = useMemo(() => {
    if (!activeRowId) return -1;
    return changedRows.findIndex((r) => r.id === activeRowId);
  }, [changedRows, activeRowId]);

  const reviewedCount = useMemo(() => {
    const allChanged = rows.filter((r) => r.type !== 'equal');
    return allChanged.filter((r) => {
      const st = annotations[r.id]?.status;
      return st === 'approved' || st === 'flagged';
    }).length;
  }, [rows, annotations]);

  const jumpToDelta = (delta: number) => {
    if (changedRows.length === 0) return;
    let nextIdx = currentChangeIndex + delta;
    if (currentChangeIndex === -1) {
      nextIdx = delta > 0 ? 0 : changedRows.length - 1;
    } else if (nextIdx < 0) {
      nextIdx = changedRows.length - 1;
    } else if (nextIdx >= changedRows.length) {
      nextIdx = 0;
    }
    const target = changedRows[nextIdx];
    onSelectRow(target.id);
    const el = document.getElementById(`diff-${target.id}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const openAnnotationEditor = (row: DiffRow) => {
    if (openCommentRowId === row.id) {
      setOpenCommentRowId(null);
      return;
    }
    setOpenCommentRowId(row.id);
    setDraftComment(annotations[row.id]?.comment ?? '');
    onSelectRow(row.id);
  };

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Top metrics & view controls */}
      <div className="border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 font-medium text-[#0F172A]">
              共 {summary.changeCount} 处变更
            </span>
            <span className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[#475569]">
              修改 <strong className="text-[#0F172A]">{summary.modifyCount}</strong>
            </span>
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[#16A34A]">
              新增 <strong>{summary.insertCount}</strong>
            </span>
            <span className="rounded-md border border-red-200 bg-red-50 px-2 py-1 text-red-700">
              删除 <strong>{summary.deleteCount}</strong>
            </span>
            {summary.highRiskCount > 0 && (
              <span className="rounded-md border border-red-300 bg-red-50 px-2 py-1 font-medium text-red-700">
                高风险 {summary.highRiskCount} 处
              </span>
            )}
            <span className="text-[#475569] ml-1">
              审阅进度：
              <strong className="text-[#16A34A]">
                {reviewedCount}/{summary.changeCount}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Jump controls */}
            <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white">
              <button
                type="button"
                onClick={() => jumpToDelta(-1)}
                disabled={changedRows.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#0F172A] hover:bg-[#F9FAFB] disabled:text-[#94A3B8] rounded-l-lg"
                title="跳转到上一处变更"
              >
                <ChevronUp className="h-3.5 w-3.5" />
                上一处
              </button>
              <span className="border-x border-[#E5E7EB] px-2.5 py-1.5 font-mono text-xs text-[#475569]">
                {changedRows.length === 0
                  ? '0 / 0'
                  : `${currentChangeIndex >= 0 ? currentChangeIndex + 1 : 0} / ${changedRows.length}`}
              </span>
              <button
                type="button"
                onClick={() => jumpToDelta(1)}
                disabled={changedRows.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#0F172A] hover:bg-[#F9FAFB] disabled:text-[#94A3B8] rounded-r-lg"
                title="跳转到下一处变更"
              >
                下一处
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Split / Unified toggle */}
            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5">
              <button
                type="button"
                onClick={() => onChangeViewMode('split')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  viewMode === 'split'
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                并排对照
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('unified')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  viewMode === 'unified'
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <AlignJustify className="h-3.5 w-3.5" />
                统一修订
              </button>
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs text-[#94A3B8] mr-1">
            <Filter className="h-3.5 w-3.5" />
            筛选：
          </span>
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeFilter(opt.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                changeFilter === opt.id
                  ? 'bg-[#0F172A] text-white'
                  : 'border border-[#E5E7EB] bg-white text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Column headers */}
      {viewMode === 'split' ? (
        <div className="grid grid-cols-2 border-b border-[#E5E7EB] bg-white text-xs font-medium text-[#475569]">
          <div className="flex items-center justify-between border-r border-[#E5E7EB] px-4 py-2">
            <span className="truncate">基准文档（旧版）：{baselineName}</span>
            <span className="text-[11px] text-[#94A3B8] shrink-0 ml-2">删除标红</span>
          </div>
          <div className="flex items-center justify-between px-4 py-2">
            <span className="truncate">修订文档（新版）：{revisedName}</span>
            <span className="text-[11px] text-[#16A34A] shrink-0 ml-2">新增标绿</span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#475569]">
          <span className="truncate">
            统一行内修订视图：{baselineName} → {revisedName}
          </span>
          <span className="text-[11px] text-[#94A3B8]">红字删除线为原文 · 绿底为修订内容</span>
        </div>
      )}

      {/* Diff Rows */}
      <div className="flex-1 overflow-y-auto">
        {visibleRows.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-[#475569]">
            <p>当前筛选条件下没有匹配的条款行。</p>
            {changeFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeFilter('all')}
                className="mt-3 rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#0F172A]"
              >
                显示全部内容
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {visibleRows.map((row) => {
              const isChanged = row.type !== 'equal';
              const isActive = activeRowId === row.id;
              const ann = annotations[row.id];
              const isEditing = openCommentRowId === row.id;

              const rowHighlight = isActive
                ? 'ring-2 ring-inset ring-[#0F172A]'
                : '';

              return (
                <div
                  key={row.id}
                  id={`diff-${row.id}`}
                  className={`${rowHighlight} transition-colors`}
                >
                  {viewMode === 'split' ? (
                    <div className="grid grid-cols-2 text-sm leading-relaxed">
                      {/* Left pane */}
                      <div
                        className={`flex border-r border-[#E5E7EB] ${
                          row.type === 'delete' || row.type === 'modify'
                            ? 'bg-red-50/40'
                            : row.type === 'insert'
                            ? 'bg-[#F9FAFB]'
                            : 'bg-white'
                        }`}
                      >
                        <div className="w-11 shrink-0 select-none border-r border-[#E5E7EB] py-2 pr-2 text-right font-mono text-xs text-[#94A3B8]">
                          {row.leftLineNumber ?? ''}
                        </div>
                        <div className="flex-1 px-3 py-2 whitespace-pre-wrap break-words text-[#0F172A]">
                          {row.type === 'modify'
                            ? renderTokens(row.leftTokens, row.leftText)
                            : row.type === 'delete'
                            ? renderTokens(row.leftTokens, row.leftText)
                            : row.leftText}
                        </div>
                      </div>

                      {/* Right pane */}
                      <div
                        className={`flex ${
                          row.type === 'insert' || row.type === 'modify'
                            ? 'bg-emerald-50/40'
                            : row.type === 'delete'
                            ? 'bg-[#F9FAFB]'
                            : 'bg-white'
                        }`}
                      >
                        <div className="w-11 shrink-0 select-none border-r border-[#E5E7EB] py-2 pr-2 text-right font-mono text-xs text-[#94A3B8]">
                          {row.rightLineNumber ?? ''}
                        </div>
                        <div className="flex-1 px-3 py-2 whitespace-pre-wrap break-words text-[#0F172A]">
                          {row.type === 'modify'
                            ? renderTokens(row.rightTokens, row.rightText)
                            : row.type === 'insert'
                            ? renderTokens(row.rightTokens, row.rightText)
                            : row.rightText}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Unified view */
                    <div
                      className={`flex text-sm leading-relaxed ${
                        row.type === 'insert'
                          ? 'bg-emerald-50/40'
                          : row.type === 'delete'
                          ? 'bg-red-50/40'
                          : row.type === 'modify'
                          ? 'bg-[#F9FAFB]'
                          : 'bg-white'
                      }`}
                    >
                      <div className="flex w-20 shrink-0 select-none border-r border-[#E5E7EB] font-mono text-xs text-[#94A3B8]">
                        <span className="w-10 py-2 pr-1.5 text-right">
                          {row.leftLineNumber ?? ''}
                        </span>
                        <span className="w-10 border-l border-[#E5E7EB] py-2 pr-1.5 text-right">
                          {row.rightLineNumber ?? ''}
                        </span>
                      </div>
                      <div className="flex-1 px-4 py-2 whitespace-pre-wrap break-words text-[#0F172A]">
                        {row.type === 'equal' && row.leftText}
                        {row.type === 'delete' && (
                          <div>
                            <span className="mr-2 font-mono text-xs font-bold text-red-600">-</span>
                            {renderTokens(row.leftTokens, row.leftText)}
                          </div>
                        )}
                        {row.type === 'insert' && (
                          <div>
                            <span className="mr-2 font-mono text-xs font-bold text-[#16A34A]">
                              +
                            </span>
                            {renderTokens(row.rightTokens, row.rightText)}
                          </div>
                        )}
                        {row.type === 'modify' && (
                          <div className="space-y-1">
                            <div className="rounded bg-red-50/70 px-2 py-0.5">
                              <span className="mr-2 font-mono text-xs font-bold text-red-600">
                                -
                              </span>
                              {renderTokens(row.leftTokens, row.leftText)}
                            </div>
                            <div className="rounded bg-emerald-50/70 px-2 py-0.5">
                              <span className="mr-2 font-mono text-xs font-bold text-[#16A34A]">
                                +
                              </span>
                              {renderTokens(row.rightTokens, row.rightText)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Metadata & review action strip for changed rows */}
                  {isChanged && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] bg-[#F9FAFB] px-4 py-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {renderRiskBadge(row.highestRisk)}
                        {row.risks.map((rk) => (
                          <span
                            key={rk.ruleId}
                            className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[11px] text-[#475569]"
                            title={rk.description}
                          >
                            命中：{rk.keyword}（{rk.category}）
                          </span>
                        ))}
                        {row.risks.length === 0 && (
                          <span className="text-[11px] text-[#94A3B8]">
                            {row.type === 'modify'
                              ? '条款修订'
                              : row.type === 'insert'
                              ? '新增条款'
                              : '删减条款'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        {statusPill(ann?.status)}
                        {ann?.comment?.trim() && !isEditing && (
                          <span
                            className="max-w-xs truncate text-[11px] text-[#475569]"
                            title={ann.comment}
                          >
                            批注：{ann.comment}
                          </span>
                        )}
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAnnotation(
                                row.id,
                                ann?.status === 'approved' ? 'pending' : 'approved',
                                ann?.comment ?? ''
                              )
                            }
                            className={`rounded border px-2 py-0.5 text-[11px] transition ${
                              ann?.status === 'approved'
                                ? 'border-[#16A34A] bg-emerald-50 text-[#16A34A]'
                                : 'border-[#E5E7EB] bg-white text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A]'
                            }`}
                          >
                            {ann?.status === 'approved' ? '已确认' : '确认变更'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openAnnotationEditor(row)}
                            className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A]"
                          >
                            <MessageSquare className="h-3 w-3" />
                            批注
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Inline annotation editor */}
                  {isChanged && isEditing && (
                    <div className="border-t border-[#E5E7EB] bg-white px-4 py-3">
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-[#475569]">审阅结论：</span>
                          {(['pending', 'approved', 'flagged'] as ReviewStatus[]).map((st) => {
                            const active = (ann?.status ?? 'pending') === st;
                            const label =
                              st === 'approved'
                                ? '已确认'
                                : st === 'flagged'
                                ? '需协商'
                                : '待核对';
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() => onUpdateAnnotation(row.id, st, draftComment)}
                                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                  active
                                    ? 'bg-[#0F172A] text-white'
                                    : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#475569] hover:text-[#0F172A]'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          value={draftComment}
                          onChange={(e) => setDraftComment(e.target.value)}
                          placeholder="填写核对意见或需沟通事项..."
                          className="flex-1 rounded-md border border-[#E5E7EB] px-3 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateAnnotation(
                              row.id,
                              ann?.status ?? 'flagged',
                              draftComment
                            );
                            setOpenCommentRowId(null);
                          }}
                          className="rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B]"
                        >
                          保存批注
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
