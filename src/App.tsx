import { useMemo, useState } from 'react';
import {
  Settings,
  Download,
  FileText,
  GitCompareArrows,
  FileCode2,
  RotateCcw,
} from 'lucide-react';
import type {
  AppSettings,
  ChangeFilter,
  DiffViewMode,
  DocumentItem,
  ReviewAnnotation,
  ReviewStatus,
  RiskRule,
  WorkspaceTab,
} from './types/docdiff';
import { DEFAULT_RISK_RULES } from './lib/riskRules';
import { computeDocumentDiff } from './lib/diffEngine';
import {
  buildHtmlReport,
  buildMarkdownReport,
  triggerFileDownload,
} from './lib/reportExport';
import { SAMPLE_CONTRACT_PAIR } from './data/sampleContracts';
import { EmptyState } from './components/EmptyState';
import { DiffWorkspace } from './components/DiffWorkspace';
import { RiskSidebar } from './components/RiskSidebar';
import { ConverterWorkspace } from './components/ConverterWorkspace';
import { SettingsModal } from './components/SettingsModal';

const DEFAULT_SETTINGS: AppSettings = {
  serviceBaseUrl: '',
  aiBaseUrl: '',
  aiApiKey: '',
  aiModel: '',
  ocrApiKey: '',
};

const SETTINGS_STORAGE_KEY = 'superai_docdiff_settings_v1';

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      serviceBaseUrl: parsed.serviceBaseUrl ?? '',
      aiBaseUrl: parsed.aiBaseUrl ?? '',
      aiApiKey: parsed.aiApiKey ?? '',
      aiModel: parsed.aiModel ?? '',
      ocrApiKey: parsed.ocrApiKey ?? '',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('diff');
  const [baseline, setBaseline] = useState<DocumentItem | null>(null);
  const [revised, setRevised] = useState<DocumentItem | null>(null);
  const [isComparing, setIsComparing] = useState(false);

  const [viewMode, setViewMode] = useState<DiffViewMode>('split');
  const [changeFilter, setChangeFilter] = useState<ChangeFilter>('all');
  const [activeRowId, setActiveRowId] = useState<string | null>(null);

  const [riskRules, setRiskRules] = useState<RiskRule[]>(DEFAULT_RISK_RULES);
  const [annotations, setAnnotations] = useState<Record<string, ReviewAnnotation>>({});
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const diffResult = useMemo(() => {
    if (!isComparing || !baseline || !revised) {
      return null;
    }
    return computeDocumentDiff(baseline.markdown, revised.markdown, riskRules);
  }, [isComparing, baseline, revised, riskRules]);

  const handleLoadSample = () => {
    const now = new Date().toISOString();
    setBaseline({
      id: 'sample-v1',
      name: SAMPLE_CONTRACT_PAIR.baselineName,
      format: 'md',
      rawContent: SAMPLE_CONTRACT_PAIR.baselineContent,
      markdown: SAMPLE_CONTRACT_PAIR.baselineContent,
      updatedAt: now,
    });
    setRevised({
      id: 'sample-v2',
      name: SAMPLE_CONTRACT_PAIR.revisedName,
      format: 'md',
      rawContent: SAMPLE_CONTRACT_PAIR.revisedContent,
      markdown: SAMPLE_CONTRACT_PAIR.revisedContent,
      updatedAt: now,
    });
    setAnnotations({});
    setActiveRowId(null);
    setChangeFilter('all');
    setIsComparing(true);
    setActiveTab('diff');
  };

  const handleStartCompare = () => {
    if (!baseline?.markdown.trim() || !revised?.markdown.trim()) return;
    setAnnotations({});
    setActiveRowId(null);
    setIsComparing(true);
    setActiveTab('diff');
  };

  const handleResetDocs = () => {
    setIsComparing(false);
    setActiveRowId(null);
  };

  const handleUpdateAnnotation = (rowId: string, status: ReviewStatus, comment: string) => {
    setAnnotations((prev) => ({
      ...prev,
      [rowId]: {
        rowId,
        status,
        comment,
        updatedAt: new Date().toISOString(),
      },
    }));
  };

  const handleToggleRule = (ruleId: string) => {
    setRiskRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleAddRule = (rule: Omit<RiskRule, 'id'>) => {
    setRiskRules((prev) => [
      { ...rule, id: `custom-${Date.now()}` },
      ...prev,
    ]);
  };

  const handleDeleteRule = (ruleId: string) => {
    setRiskRules((prev) => prev.filter((r) => r.id !== ruleId));
  };

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota issues
    }
  };

  const handleExportMarkdown = () => {
    if (!diffResult || !baseline || !revised) return;
    const md = buildMarkdownReport({
      baselineName: baseline.name,
      revisedName: revised.name,
      rows: diffResult.rows,
      summary: diffResult.summary,
      annotations,
    });
    triggerFileDownload(
      '文档修订差异报告.md',
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportHtml = () => {
    if (!diffResult || !baseline || !revised) return;
    const html = buildHtmlReport({
      baselineName: baseline.name,
      revisedName: revised.name,
      rows: diffResult.rows,
      summary: diffResult.summary,
      annotations,
    });
    triggerFileDownload(
      '文档修订差异报告.html',
      html,
      'text/html;charset=utf-8'
    );
  };

  const handleSendFromConverter = (slot: 'baseline' | 'revised', doc: DocumentItem) => {
    if (slot === 'baseline') {
      setBaseline(doc);
    } else {
      setRevised(doc);
    }
    setActiveTab('diff');
  };

  return (
    <div className="flex h-screen flex-col bg-white text-[#0F172A]">
      {/* Top command header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-white px-5">
        <div className="flex items-center gap-3">
          <img
            src="./superai-icon.svg"
            alt="SuperAI 文档比对通图标"
            className="h-8 w-8 rounded-lg border border-[#E5E7EB]"
          />
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-[#0F172A]">
              SuperAI 文档比对通
            </h1>
            <p className="text-[11px] text-[#94A3B8]">离线多格式解析与条款版本差异核对</p>
          </div>
        </div>

        {/* Workspace tabs */}
        <nav
          aria-label="主功能切换"
          className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-0.5"
        >
          <button
            type="button"
            onClick={() => setActiveTab('diff')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeTab === 'diff'
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            版本差异比对
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('convert')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeTab === 'convert'
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            文档转 Markdown
          </button>
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          {isComparing && diffResult && activeTab === 'diff' && (
            <>
              <button
                type="button"
                onClick={handleResetDocs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重新选稿
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#0F172A]"
              >
                <FileText className="h-3.5 w-3.5" />
                导出 .md
              </button>
              <button
                type="button"
                onClick={handleExportHtml}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B]"
              >
                <Download className="h-3.5 w-3.5" />
                导出修订报告
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="打开设置"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A]"
          >
            <Settings className="h-3.5 w-3.5" />
            设置
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex flex-1 overflow-hidden">
        {activeTab === 'convert' ? (
          <div className="flex-1 overflow-y-auto">
            <ConverterWorkspace
              serviceBaseUrl={settings.serviceBaseUrl}
              onSendToSlot={handleSendFromConverter}
            />
          </div>
        ) : isComparing && diffResult && baseline && revised ? (
          <>
            <div className="flex-1 overflow-hidden">
              <DiffWorkspace
                baselineName={baseline.name}
                revisedName={revised.name}
                rows={diffResult.rows}
                summary={diffResult.summary}
                viewMode={viewMode}
                changeFilter={changeFilter}
                activeRowId={activeRowId}
                annotations={annotations}
                onChangeViewMode={setViewMode}
                onChangeFilter={setChangeFilter}
                onSelectRow={setActiveRowId}
                onUpdateAnnotation={handleUpdateAnnotation}
              />
            </div>
            <RiskSidebar
              rows={diffResult.rows}
              rules={riskRules}
              activeRowId={activeRowId}
              onJumpToRow={setActiveRowId}
              onToggleRule={handleToggleRule}
              onAddRule={handleAddRule}
              onDeleteRule={handleDeleteRule}
              onResetRules={() => setRiskRules(DEFAULT_RISK_RULES)}
            />
          </>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <EmptyState
              baseline={baseline}
              revised={revised}
              serviceBaseUrl={settings.serviceBaseUrl}
              onSetBaseline={setBaseline}
              onSetRevised={setRevised}
              onLoadSample={handleLoadSample}
              onStartCompare={handleStartCompare}
            />
          </div>
        )}
      </main>

      {/* Neutral compliance footer */}
      <footer className="flex shrink-0 items-center justify-between border-t border-[#E5E7EB] bg-[#F9FAFB] px-5 py-2 text-[11px] text-[#94A3B8]">
        <span>
          免责提示：本工具仅提供离线文档格式转换与文本差异辅助核对，不构成法律意见或执业建议，重要条款请以专业法务审阅为准。
        </span>
        <span className="hidden sm:inline">
          核心转换理念致敬开源项目 MarkItDown (MIT) · SuperAI 本地安全运行
        </span>
      </footer>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />
    </div>
  );
}
