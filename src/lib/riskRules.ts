import type { RiskLevel, RiskMatch, RiskRule } from '../types/docdiff';

export const DEFAULT_RISK_RULES: RiskRule[] = [
  {
    id: 'rule-penalty',
    keyword: '违约金',
    category: '违约与赔偿',
    level: 'high',
    description: '涉及违约金比例、计算基数或赔偿上限变动，需重点核对财务敞口。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-liquidated',
    keyword: '赔偿上限',
    category: '违约与赔偿',
    level: 'high',
    description: '责任上限变更直接影响双方最高赔付风险。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-unilateral-1',
    keyword: '单方解除',
    category: '单方解约',
    level: 'high',
    description: '单方解除权及前置通知期限变动可能带来履约中断风险。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-unilateral-2',
    keyword: '单方解约',
    category: '单方解约',
    level: 'high',
    description: '单方解约条件或解约成本发生调整。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-immediate-stop',
    keyword: '立即终止',
    category: '单方解约',
    level: 'high',
    description: '无宽限期直接终止条款需确认触发前提。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-exclusivity-1',
    keyword: '排他',
    category: '排他与限制',
    level: 'high',
    description: '排他性限制可能影响与其他合作方开展同类业务。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-exclusivity-2',
    keyword: '独家',
    category: '排他与限制',
    level: 'high',
    description: '独家授权或独家采购约束需确认适用范围与期限。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-auto-renew',
    keyword: '自动续约',
    category: '续约与期限',
    level: 'medium',
    description: '自动续约或默认顺延条款需留意提前不续约通知窗口。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-disclaimer',
    keyword: '免责',
    category: '免责与责任限制',
    level: 'high',
    description: '免责范围扩大或缩减会影响损失分担边界。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-no-liability',
    keyword: '概不负责',
    category: '免责与责任限制',
    level: 'high',
    description: '绝对免责措辞需核对是否显失公平或存在例外情形。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-jurisdiction',
    keyword: '管辖权',
    category: '争议管辖',
    level: 'medium',
    description: '争议解决法院或管辖地变化会显著影响维权成本。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-arbitration',
    keyword: '仲裁',
    category: '争议管辖',
    level: 'medium',
    description: '仲裁机构与仲裁地点调整需重点确认。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-payment-cycle',
    keyword: '付款周期',
    category: '付款与结算',
    level: 'medium',
    description: '账期、结算节点与开票要求变动直接影响现金流。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-payment-days',
    keyword: '工作日内',
    category: '付款与结算',
    level: 'low',
    description: '涉及具体履约、付款或验收期限数字变动。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-ip',
    keyword: '知识产权',
    category: '知识产权归属',
    level: 'high',
    description: '成果归属、源码及专利权利边界变动属核心资产风险。',
    enabled: true,
    builtin: true,
  },
  {
    id: 'rule-confidentiality',
    keyword: '保密义务',
    category: '保密与合规',
    level: 'low',
    description: '保密范围、保密期限及违约责任发生变更。',
    enabled: true,
    builtin: true,
  },
];

const RISK_PRIORITY: Record<RiskLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

export function compareRiskLevel(a: RiskLevel | null, b: RiskLevel | null): number {
  const pa = a ? RISK_PRIORITY[a] : 0;
  const pb = b ? RISK_PRIORITY[b] : 0;
  return pb - pa;
}

export function getHighestRisk(matches: RiskMatch[]): RiskLevel | null {
  if (matches.length === 0) return null;
  let best: RiskLevel = matches[0].level;
  for (const m of matches) {
    if (RISK_PRIORITY[m.level] > RISK_PRIORITY[best]) {
      best = m.level;
    }
  }
  return best;
}

export function scanRiskKeywords(textA: string, textB: string, rules: RiskRule[]): RiskMatch[] {
  const combined = `${textA}\n${textB}`.toLowerCase();
  const matches: RiskMatch[] = [];
  const seen = new Set<string>();

  for (const rule of rules) {
    if (!rule.enabled) continue;
    const kw = rule.keyword.trim();
    if (!kw) continue;
    if (combined.includes(kw.toLowerCase()) && !seen.has(rule.id)) {
      seen.add(rule.id);
      matches.push({
        ruleId: rule.id,
        keyword: rule.keyword,
        category: rule.category,
        level: rule.level,
        description: rule.description,
      });
    }
  }

  return matches.sort((a, b) => RISK_PRIORITY[b.level] - RISK_PRIORITY[a.level]);
}

export function riskLevelLabel(level: RiskLevel): string {
  switch (level) {
    case 'high':
      return '高风险';
    case 'medium':
      return '中风险';
    case 'low':
      return '关注项';
  }
}
