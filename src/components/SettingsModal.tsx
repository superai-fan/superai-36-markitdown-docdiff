import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, AlertCircle, Shield } from 'lucide-react';
import type { AppSettings } from '../types/docdiff';
import { checkBridgeHealth } from '../api/bridgeClient';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [testState, setTestState] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState('');

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setTestState('idle');
      setTestMessage('');
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleTestConnection = async () => {
    if (!draft.serviceBaseUrl.trim()) {
      setTestState('error');
      setTestMessage('请先填写本地解析服务地址，留空时将默认使用纯浏览器离线引擎。');
      return;
    }
    setTestState('testing');
    setTestMessage('');
    try {
      const health = await checkBridgeHealth(draft.serviceBaseUrl);
      setTestState('ok');
      setTestMessage(`连接成功：${health.service} (${health.version})`);
    } catch (err) {
      setTestState('error');
      setTestMessage(err instanceof Error ? err.message : '无法连接到本地解析服务');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="应用设置"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E5E7EB] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A]">服务与密钥配置</h3>
            <p className="text-xs text-[#475569]">
              所有字段默认留空，不配置任何密钥即可离线使用完整文档比对与格式转换功能。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置弹窗"
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F9FAFB] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(draft);
            onClose();
          }}
          className="space-y-4 px-5 py-4"
        >
          <div>
            <label
              htmlFor="setting-service-url"
              className="mb-1 block text-xs font-medium text-[#0F172A]"
            >
              本地解析服务地址（可选）
            </label>
            <div className="flex gap-2">
              <input
                id="setting-service-url"
                type="text"
                value={draft.serviceBaseUrl}
                onChange={(e) => setDraft({ ...draft, serviceBaseUrl: e.target.value })}
                placeholder="http://127.0.0.1:11434/v1"
                className="flex-1 rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleTestConnection()}
                className="shrink-0 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs font-medium text-[#0F172A] hover:border-[#0F172A]"
              >
                {testState === 'testing' ? '检测中...' : '测试连接'}
              </button>
            </div>
            {testMessage && (
              <p
                className={`mt-1.5 inline-flex items-center gap-1 text-xs ${
                  testState === 'ok' ? 'text-[#16A34A]' : 'text-red-600'
                }`}
              >
                {testState === 'ok' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5" />
                )}
                {testMessage}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setting-ai-url"
                className="mb-1 block text-xs font-medium text-[#0F172A]"
              >
                智能摘要接口地址（可选）
              </label>
              <input
                id="setting-ai-url"
                type="text"
                value={draft.aiBaseUrl}
                onChange={(e) => setDraft({ ...draft, aiBaseUrl: e.target.value })}
                placeholder="https://api.example.com/v1"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="setting-ai-model"
                className="mb-1 block text-xs font-medium text-[#0F172A]"
              >
                模型名称（可选）
              </label>
              <input
                id="setting-ai-model"
                type="text"
                value={draft.aiModel}
                onChange={(e) => setDraft({ ...draft, aiModel: e.target.value })}
                placeholder="如 deepseek-chat / qwen-plus"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="setting-ai-key"
              className="mb-1 block text-xs font-medium text-[#0F172A]"
            >
              智能摘要访问密钥（可选）
            </label>
            <input
              id="setting-ai-key"
              type="password"
              autoComplete="off"
              value={draft.aiApiKey}
              onChange={(e) => setDraft({ ...draft, aiApiKey: e.target.value })}
              placeholder="输入密钥后仅保存在本机"
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="setting-ocr-key"
              className="mb-1 block text-xs font-medium text-[#0F172A]"
            >
              扫描件识别密钥（可选）
            </label>
            <input
              id="setting-ocr-key"
              type="password"
              autoComplete="off"
              value={draft.ocrApiKey}
              onChange={(e) => setDraft({ ...draft, ocrApiKey: e.target.value })}
              placeholder="留空则仅使用本地离线文档解析"
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F172A] focus:outline-none"
            />
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs text-[#475569]">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#0F172A]" />
            <span>
              隐私承诺：所有文档解析、差异比对与风险词匹配均在本机完成，按 Esc 键可随时关闭本窗口。
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A]"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E293B]"
            >
              保存配置
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
