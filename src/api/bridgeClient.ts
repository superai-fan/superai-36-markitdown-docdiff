import type { RiskRule, SupportedFormat } from '../types/docdiff';

export interface BridgeHealthResponse {
  status: string;
  service: string;
  version: string;
  active_jobs: number;
  supported_formats: string[];
}

export interface BridgeConvertResponse {
  filename: string;
  format: string;
  markdown: string;
  char_count: number;
  line_count: number;
}

export interface BridgePreset {
  id: string;
  name: string;
  description: string;
  rules: RiskRule[];
}

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed;
}

export async function checkBridgeHealth(baseUrl: string): Promise<BridgeHealthResponse> {
  const root = normalizeBaseUrl(baseUrl);
  if (!root) {
    throw new Error('未配置本地解析服务地址');
  }
  const resp = await fetch(`${root}/api/health`, { method: 'GET' });
  if (!resp.ok) {
    throw new Error(`服务响应异常 (${resp.status})`);
  }
  return (await resp.json()) as BridgeHealthResponse;
}

export async function convertViaBridge(params: {
  baseUrl: string;
  filename: string;
  format: SupportedFormat;
  content?: string;
  contentHex?: string;
}): Promise<BridgeConvertResponse> {
  const root = normalizeBaseUrl(params.baseUrl);
  const resp = await fetch(`${root}/api/convert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: params.filename,
      format: params.format,
      content: params.content ?? '',
      content_hex: params.contentHex ?? '',
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(errText || `文档转换失败 (${resp.status})`);
  }
  return (await resp.json()) as BridgeConvertResponse;
}

export async function listBridgePresets(baseUrl: string): Promise<BridgePreset[]> {
  const root = normalizeBaseUrl(baseUrl);
  const resp = await fetch(`${root}/api/presets`, { method: 'GET' });
  if (!resp.ok) {
    throw new Error(`获取规则预设失败 (${resp.status})`);
  }
  const data = (await resp.json()) as { presets: BridgePreset[] };
  return data.presets;
}
