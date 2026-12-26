export type SupportedFormat = 'md' | 'txt' | 'html' | 'csv' | 'json' | 'docx';

export type DiffViewMode = 'split' | 'unified';

export type WorkspaceTab = 'diff' | 'convert';

export type ChangeFilter = 'all' | 'changes_only' | 'high_risk' | 'added' | 'removed_or_modified';

export type RiskLevel = 'high' | 'medium' | 'low';

export type ReviewStatus = 'pending' | 'approved' | 'flagged';

export interface DocumentItem {
  id: string;
  name: string;
  format: SupportedFormat;
  rawContent: string;
  markdown: string;
  updatedAt: string;
}

export interface InlineToken {
  type: 'equal' | 'insert' | 'delete';
  text: string;
}

export interface RiskRule {
  id: string;
  keyword: string;
  category: string;
  level: RiskLevel;
  description: string;
  enabled: boolean;
  builtin?: boolean;
}

export interface RiskMatch {
  ruleId: string;
  keyword: string;
  category: string;
  level: RiskLevel;
  description: string;
}

export interface DiffRow {
  id: string;
  type: 'equal' | 'insert' | 'delete' | 'modify';
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
  leftTokens?: InlineToken[];
  rightTokens?: InlineToken[];
  risks: RiskMatch[];
  highestRisk: RiskLevel | null;
}

export interface DiffSummary {
  totalRows: number;
  equalCount: number;
  insertCount: number;
  deleteCount: number;
  modifyCount: number;
  changeCount: number;
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
}

export interface ReviewAnnotation {
  rowId: string;
  status: ReviewStatus;
  comment: string;
  updatedAt: string;
}

export interface AppSettings {
  serviceBaseUrl: string;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  ocrApiKey: string;
}
