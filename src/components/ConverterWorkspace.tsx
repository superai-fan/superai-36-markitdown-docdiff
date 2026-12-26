import React, { useRef, useState } from 'react';
import {
  Upload,
  Copy,
  Check,
  Download,
  ArrowRightLeft,
  FileCode2,
} from 'lucide-react';
import type { DocumentItem, SupportedFormat } from '../types/docdiff';
import {
  convertDocxBufferToMarkdown,
  convertTextToMarkdown,
  detectFormatFromFilename,
} from '../lib/docConverter';
import { triggerFileDownload } from '../lib/reportExport';
import { convertViaBridge } from '../api/bridgeClient';

interface ConverterWorkspaceProps {
  serviceBaseUrl: string;
  onSendToSlot: (slot: 'baseline' | 'revised', doc: DocumentItem) => void;
}

function arrayBufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export const ConverterWorkspace: React.FC<ConverterWorkspaceProps> = ({
  serviceBaseUrl,
  onSendToSlot,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [sourceFormat, setSourceFormat] = useState<SupportedFormat>('html');
  const [filename, setFilename] = useState('未命名文档.html');
  const [sourceText, setSourceText] = useState('');
  const [markdownOutput, setMarkdownOutput] = useState('');
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleConvertText = (text: string, fmt: SupportedFormat, name: string) => {
    setSourceText(text);
    setErrorMsg('');
    if (!text.trim()) {
      setMarkdownOutput('');
      return;
    }
    setMarkdownOutput(convertTextToMarkdown(text, fmt, name));
  };

  const handleFileUpload = async (file: File) => {
    setErrorMsg('');
    const fmt = detectFormatFromFilename(file.name);
    setSourceFormat(fmt);
    setFilename(file.name);

    try {
      if (fmt === 'docx') {
        const buffer = await file.arrayBuffer();
        let md = '';
        if (serviceBaseUrl.trim()) {
          try {
            const resp = await convertViaBridge({
              baseUrl: serviceBaseUrl,
              filename: file.name,
              format: 'docx',
              contentHex: arrayBufferToHex(buffer),
            });
            md = resp.markdown;
          } catch {
            md = await convertDocxBufferToMarkdown(buffer);
          }
        } else {
          md = await convertDocxBufferToMarkdown(buffer);
        }
        setSourceText(`（已加载 Word 文档：${file.name}）`);
        setMarkdownOutput(md);
      } else {
        const text = await file.text();
        setSourceText(text);
        setMarkdownOutput(convertTextToMarkdown(text, fmt, file.name));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '转换失败，请检查文件内容。');
    }
  };

  const handleCopy = async () => {
    if (!markdownOutput) return;
    try {
      await navigator.clipboard.writeText(markdownOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in headless environments
    }
  };

  const sendConverted = (slot: 'baseline' | 'revised') => {
    if (!markdownOutput.trim()) return;
    onSendToSlot(slot, {
      id: `conv-${Date.now()}`,
      name: filename.replace(/\.[^.]+$/, '') + '.md',
      format: sourceFormat,
      rawContent: sourceText,
      markdown: markdownOutput,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col px-6 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">多格式文档转 Markdown</h2>
          <p className="text-xs text-[#475569]">
            将 Word (.docx)、网页 HTML、表格 CSV 或结构化 JSON 清洗为标准 Markdown，可直接送入版本比对。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="选择源格式"
            value={sourceFormat}
            onChange={(e) => {
              const nextFmt = e.target.value as SupportedFormat;
              setSourceFormat(nextFmt);
              setFilename(`未命名文档.${nextFmt}`);
              if (sourceText.trim() && nextFmt !== 'docx') {
                setMarkdownOutput(convertTextToMarkdown(sourceText, nextFmt));
              }
            }}
            className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#0F172A] focus:outline-none"
          >
            <option value="html">HTML 网页片段</option>
            <option value="csv">CSV 表格数据</option>
            <option value="json">JSON 结构数据</option>
            <option value="txt">纯文本 TXT</option>
            <option value="md">Markdown 原文</option>
            <option value="docx">Word 文档 (.docx)</option>
          </select>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B]"
          >
            <Upload className="h-3.5 w-3.5" />
            导入文件转换
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".docx,.html,.htm,.csv,.json,.txt,.md,.markdown"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileUpload(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {errorMsg && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-2 min-h-[420px]">
        <div className="flex flex-col rounded-xl border border-[#E5E7EB] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#0F172A]">
              <FileCode2 className="h-3.5 w-3.5" />
              原始文档内容（{filename}）
            </span>
            <span className="text-[#94A3B8]">支持直接粘贴或上传</span>
          </div>
          <textarea
            aria-label="原始文档内容"
            value={sourceText}
            onChange={(e) => handleConvertText(e.target.value, sourceFormat, filename)}
            placeholder="在此粘贴 HTML / CSV / JSON / 文本内容，或点击右上角“导入文件转换”解析 .docx 文件..."
            className="flex-1 resize-none p-4 font-mono text-xs leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
          />
        </div>

        <div className="flex flex-col rounded-xl border border-[#E5E7EB] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2 text-xs">
            <span className="font-medium text-[#0F172A]">
              标准化 Markdown 输出
              {markdownOutput && (
                <span className="ml-2 font-normal text-[#16A34A]">
                  {markdownOutput.length} 字 / {markdownOutput.split('\n').length} 行
                </span>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!markdownOutput}
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A] disabled:opacity-40"
              >
                {copied ? <Check className="h-3 w-3 text-[#16A34A]" /> : <Copy className="h-3 w-3" />}
                {copied ? '已复制' : '复制'}
              </button>
              <button
                type="button"
                disabled={!markdownOutput}
                onClick={() =>
                  triggerFileDownload(
                    `${filename.replace(/\.[^.]+$/, '')}.md`,
                    markdownOutput,
                    'text/markdown;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A] disabled:opacity-40"
              >
                <Download className="h-3 w-3" />
                下载 .md
              </button>
            </div>
          </div>

          <textarea
            aria-label="标准化 Markdown 输出"
            readOnly
            value={markdownOutput}
            placeholder="转换后的标准化 Markdown 将实时展示在此处..."
            className="flex-1 resize-none bg-white p-4 font-mono text-xs leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
          />

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2.5">
            <button
              type="button"
              disabled={!markdownOutput}
              onClick={() => sendConverted('baseline')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#0F172A] disabled:opacity-40"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              设为基准文档（旧版）
            </button>
            <button
              type="button"
              disabled={!markdownOutput}
              onClick={() => sendConverted('revised')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B] disabled:opacity-40"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              设为修订文档（新版）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
