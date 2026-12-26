import React, { useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Sparkles,
  ShieldCheck,
  GitCompareArrows,
  FileCheck2,
  X,
} from 'lucide-react';
import type { DocumentItem, SupportedFormat } from '../types/docdiff';
import {
  convertDocxBufferToMarkdown,
  convertTextToMarkdown,
  detectFormatFromFilename,
} from '../lib/docConverter';
import { convertViaBridge } from '../api/bridgeClient';

interface EmptyStateProps {
  baseline: DocumentItem | null;
  revised: DocumentItem | null;
  serviceBaseUrl: string;
  onSetBaseline: (doc: DocumentItem | null) => void;
  onSetRevised: (doc: DocumentItem | null) => void;
  onLoadSample: () => void;
  onStartCompare: () => void;
}

const ACCEPT_ATTR = '.md,.markdown,.txt,.html,.htm,.csv,.json,.docx';

function arrayBufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

interface DocSlotCardProps {
  title: string;
  subtitle: string;
  badge: string;
  doc: DocumentItem | null;
  serviceBaseUrl: string;
  onChange: (doc: DocumentItem | null) => void;
}

const DocSlotCard: React.FC<DocSlotCardProps> = ({
  title,
  subtitle,
  badge,
  doc,
  serviceBaseUrl,
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isParsing, setIsParsing] = useState(false);

  const handleFile = async (file: File) => {
    setErrorMsg('');
    setIsParsing(true);
    try {
      const format: SupportedFormat = detectFormatFromFilename(file.name);
      let rawContent = '';
      let markdown = '';

      if (format === 'docx') {
        const buffer = await file.arrayBuffer();
        if (serviceBaseUrl.trim()) {
          try {
            const resp = await convertViaBridge({
              baseUrl: serviceBaseUrl,
              filename: file.name,
              format: 'docx',
              contentHex: arrayBufferToHex(buffer),
            });
            markdown = resp.markdown;
            rawContent = resp.markdown;
          } catch {
            markdown = await convertDocxBufferToMarkdown(buffer);
            rawContent = markdown;
          }
        } else {
          markdown = await convertDocxBufferToMarkdown(buffer);
          rawContent = markdown;
        }
      } else {
        rawContent = await file.text();
        markdown = convertTextToMarkdown(rawContent, format, file.name);
      }

      onChange({
        id: `${badge}-${Date.now()}`,
        name: file.name,
        format,
        rawContent,
        markdown,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '文档读取失败，请检查文件格式。');
    } finally {
      setIsParsing(false);
    }
  };

  const handlePasteChange = (value: string) => {
    setErrorMsg('');
    if (!value.trim()) {
      onChange(null);
      return;
    }
    onChange({
      id: doc?.id || `${badge}-paste`,
      name: doc?.name || `${title}_粘贴文本.md`,
      format: 'md',
      rawContent: value,
      markdown: value,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div
      className={`flex flex-col rounded-xl border bg-white transition-colors ${
        isDragging ? 'border-[#0F172A] bg-[#F9FAFB]' : 'border-[#E5E7EB]'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) {
          void handleFile(file);
        }
      }}
    >
      <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 rounded-t-xl">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-6 items-center rounded-md bg-[#0F172A] px-2 text-xs font-medium text-white">
            {badge}
          </span>
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">{title}</h3>
            <p className="text-xs text-[#94A3B8]">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {doc && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-xs text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A]"
              title="清空此文档"
            >
              <X className="h-3.5 w-3.5" />
              清空
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:border-[#0F172A] hover:bg-[#F9FAFB]"
          >
            <Upload className="h-3.5 w-3.5" />
            选择文件
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col gap-3">
        {doc && (
          <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-[#0F172A] shrink-0" />
              <span className="truncate font-medium text-[#0F172A]">{doc.name}</span>
              <span className="rounded bg-white border border-[#E5E7EB] px-1.5 py-0.5 text-[11px] uppercase text-[#475569]">
                {doc.format}
              </span>
            </div>
            <span className="text-[#16A34A] font-medium shrink-0 ml-2">
              {doc.markdown.split('\n').length} 行
            </span>
          </div>
        )}

        <textarea
          aria-label={`${title}内容输入框`}
          value={doc?.markdown ?? ''}
          onChange={(e) => handlePasteChange(e.target.value)}
          placeholder={`将 .docx / .md / .txt / .html / .csv / .json 文件拖入此处，或直接粘贴${title}正文...`}
          className="h-52 w-full resize-none rounded-lg border border-[#E5E7EB] bg-white p-3 text-sm leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
        />

        {isParsing && (
          <p className="text-xs text-[#475569]">正在离线解析文档并标准化为 Markdown...</p>
        )}
        {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
      </div>
    </div>
  );
};

export const EmptyState: React.FC<EmptyStateProps> = ({
  baseline,
  revised,
  serviceBaseUrl,
  onSetBaseline,
  onSetRevised,
  onLoadSample,
  onStartCompare,
}) => {
  const canCompare = Boolean(baseline?.markdown.trim() && revised?.markdown.trim());

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col px-6 py-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            拖入或粘贴新旧版本文档，立即核对逐字差异
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            支持 Word (.docx)、Markdown、HTML、CSV、JSON 与纯文本自动标准化转写，全程在本地离线完成比对。
          </p>
        </div>
        <button
          type="button"
          onClick={onLoadSample}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] shadow-sm transition hover:border-[#0F172A] hover:bg-[#F9FAFB]"
        >
          <Sparkles className="h-4 w-4 text-[#0F172A]" />
          载入示例合同对比
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DocSlotCard
          title="基准文档（旧版）"
          subtitle="作为比对参照的原始版本或我方基准稿"
          badge="旧版 V1"
          doc={baseline}
          serviceBaseUrl={serviceBaseUrl}
          onChange={onSetBaseline}
        />
        <DocSlotCard
          title="修订文档（新版）"
          subtitle="对方回传修改稿或待核验的新版本"
          badge="新版 V2"
          doc={revised}
          serviceBaseUrl={serviceBaseUrl}
          onChange={onSetRevised}
        />
      </div>

      <div className="mt-6 flex flex-col items-center justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-5 py-4 sm:flex-row">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#475569]">
          <span className="inline-flex items-center gap-1.5">
            <GitCompareArrows className="h-4 w-4 text-[#0F172A]" />
            行级与逐字精细差异定位
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#0F172A]" />
            内置商业合同风险词自动高亮
          </span>
          <span className="inline-flex items-center gap-1.5">
            <FileCheck2 className="h-4 w-4 text-[#0F172A]" />
            支持审阅批注与一键导出报告
          </span>
        </div>

        <button
          type="button"
          disabled={!canCompare}
          onClick={onStartCompare}
          className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium transition ${
            canCompare
              ? 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
              : 'cursor-not-allowed bg-[#E5E7EB] text-[#94A3B8]'
          }`}
        >
          <GitCompareArrows className="h-4 w-4" />
          开始比对差异
        </button>
      </div>
    </div>
  );
};
