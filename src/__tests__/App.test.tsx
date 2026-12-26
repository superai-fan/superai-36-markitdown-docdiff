import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from '../App';

describe('SuperAI 文档比对通 App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts in an elegant empty state with no pre-seeded documents', () => {
    render(<App />);
    expect(screen.getByText('SuperAI 文档比对通')).toBeInTheDocument();
    expect(screen.getByText('拖入或粘贴新旧版本文档，立即核对逐字差异')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /载入示例合同对比/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /开始比对差异/ })).toBeDisabled();
  });

  it('loads sample contract on click, renders diff, switches view modes, and supports annotations', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /载入示例合同对比/ }));

    expect(screen.getByText(/共 \d+ 处变更/)).toBeInTheDocument();
    expect(screen.getByText(/基准文档（旧版）：企业软件技术服务合同_V1基准稿\.md/)).toBeInTheDocument();

    // Switch to unified view
    fireEvent.click(screen.getByRole('button', { name: /统一修订/ }));
    expect(screen.getByText(/统一行内修订视图/)).toBeInTheDocument();

    // Filter to high risk only
    fireEvent.click(screen.getByRole('button', { name: '高风险变更' }));
    expect(screen.getAllByText('高风险').length).toBeGreaterThan(0);

    // Add a review annotation
    const commentButtons = screen.getAllByRole('button', { name: /批注/ });
    fireEvent.click(commentButtons[0]);
    const input = screen.getByPlaceholderText('填写核对意见或需沟通事项...');
    fireEvent.change(input, { target: { value: '请把违约金比例降回 10% 以内' } });
    fireEvent.click(screen.getByRole('button', { name: '保存批注' }));
    expect(screen.getByText(/请把违约金比例降回 10% 以内/)).toBeInTheDocument();
  });

  it('supports adding custom risk keywords in the rule library', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /载入示例合同对比/ }));
    fireEvent.click(screen.getByRole('button', { name: /风险词库/ }));

    const kwInput = screen.getByPlaceholderText(/输入关键词/);
    fireEvent.change(kwInput, { target: { value: '渗透整改' } });
    fireEvent.click(screen.getByRole('button', { name: /添加到规则库/ }));

    expect(screen.getByText('渗透整改')).toBeInTheDocument();
  });

  it('supports multi-format converter workspace', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /文档转 Markdown/ }));

    const sourceArea = screen.getByLabelText('原始文档内容');
    fireEvent.change(sourceArea, {
      target: { value: '<h2>付款条款</h2><p>按季度结算</p>' },
    });

    const outputArea = screen.getByLabelText('标准化 Markdown 输出') as HTMLTextAreaElement;
    expect(outputArea.value).toContain('## 付款条款');
    expect(outputArea.value).toContain('按季度结算');
  });

  it('opens Settings modal with empty credentials, masked password fields, allowed placeholders, and closes on Escape', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /打开设置/ }));

    const dialog = screen.getByRole('dialog', { name: '应用设置' });
    expect(dialog).toBeInTheDocument();

    const serviceUrl = screen.getByLabelText(/本地解析服务地址/) as HTMLInputElement;
    const aiUrl = screen.getByLabelText(/智能摘要接口地址/) as HTMLInputElement;
    const aiKey = screen.getByLabelText(/智能摘要访问密钥/) as HTMLInputElement;
    const ocrKey = screen.getByLabelText(/扫描件识别密钥/) as HTMLInputElement;

    expect(serviceUrl.value).toBe('');
    expect(aiUrl.value).toBe('');
    expect(aiKey.value).toBe('');
    expect(ocrKey.value).toBe('');

    expect(aiKey.type).toBe('password');
    expect(ocrKey.type).toBe('password');
    expect(serviceUrl.placeholder).toBe('http://127.0.0.1:11434/v1');
    expect(aiUrl.placeholder).toBe('https://api.example.com/v1');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
