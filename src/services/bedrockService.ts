import * as vscode from 'vscode';
import * as https from 'https';
import * as crypto from 'crypto';
import { ImpactResult } from '../analyzers/impactAnalyzer';

export type AIProvider = 'bedrock' | 'anthropic';

export interface BedrockConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  modelId: string;
}

export interface AnthropicConfig {
  apiKey: string;
  modelId: string;
}

export interface AIRefactoringSuggestion {
  symbolName: string;
  suggestion: string;
  fixedCode?: string;
  explanation: string;
}

export class BedrockService {
  // Bedrock (AWS IAM) secrets
  private static readonly BEDROCK_SECRET_KEY  = 'dependencyImpact.bedrockSecretKey';
  private static readonly BEDROCK_SESSION_KEY = 'dependencyImpact.bedrockSessionToken';
  // Anthropic Direct API key
  private static readonly ANTHROPIC_API_KEY   = 'dependencyImpact.anthropicApiKey';

  constructor(private readonly context: vscode.ExtensionContext) {}

  // ---- Provider detection ----

  getProvider(): AIProvider {
    return vscode.workspace.getConfiguration('dependencyImpact')
      .get<AIProvider>('aiProvider', 'anthropic');
  }

  async isConfigured(): Promise<boolean> {
    const provider = this.getProvider();
    if (provider === 'anthropic') {
      const key = await this.getAnthropicApiKey();
      return !!key;
    }
    const cfg = await this.getBedrockConfig();
    return cfg !== null;
  }

  // ---- Anthropic Direct API ----

  async saveAnthropicApiKey(key: string): Promise<void> {
    await this.context.secrets.store(BedrockService.ANTHROPIC_API_KEY, key);
  }

  async getAnthropicApiKey(): Promise<string | undefined> {
    return this.context.secrets.get(BedrockService.ANTHROPIC_API_KEY);
  }

  async clearAnthropicApiKey(): Promise<void> {
    await this.context.secrets.delete(BedrockService.ANTHROPIC_API_KEY);
  }

  // ---- Bedrock (AWS IAM) credentials ----

  async saveBedrockSecretKey(secretKey: string): Promise<void> {
    await this.context.secrets.store(BedrockService.BEDROCK_SECRET_KEY, secretKey);
  }

  async saveBedrockSessionToken(token: string): Promise<void> {
    await this.context.secrets.store(BedrockService.BEDROCK_SESSION_KEY, token);
  }

  async getBedrockSecretKey(): Promise<string | undefined> {
    return this.context.secrets.get(BedrockService.BEDROCK_SECRET_KEY);
  }

  async getBedrockSessionToken(): Promise<string | undefined> {
    return this.context.secrets.get(BedrockService.BEDROCK_SESSION_KEY);
  }

  async clearBedrockCredentials(): Promise<void> {
    await this.context.secrets.delete(BedrockService.BEDROCK_SECRET_KEY);
    await this.context.secrets.delete(BedrockService.BEDROCK_SESSION_KEY);
  }

  // Legacy aliases kept for backward compatibility with existing extension.ts calls
  async saveSecretKey(secretKey: string): Promise<void> { await this.saveBedrockSecretKey(secretKey); }
  async getSecretKey(): Promise<string | undefined>     { return this.getBedrockSecretKey(); }
  async clearCredentials(): Promise<void>               { await this.clearBedrockCredentials(); }

  async getBedrockConfig(): Promise<BedrockConfig | null> {
    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    const region      = cfg.get<string>('bedrockRegion', '');
    const accessKeyId = cfg.get<string>('bedrockAccessKeyId', '');
    const modelId     = cfg.get<string>('bedrockModelId', 'anthropic.claude-3-5-sonnet-20241022-v2:0');
    const secretAccessKey = await this.getBedrockSecretKey();
    const sessionToken    = await this.getBedrockSessionToken();

    if (!region || !accessKeyId || !secretAccessKey) { return null; }
    return { region, accessKeyId, secretAccessKey, sessionToken, modelId };
  }

  getAnthropicModelId(): string {
    return vscode.workspace.getConfiguration('dependencyImpact')
      .get<string>('anthropicModelId', 'claude-opus-4-6');
  }

  // ---- Credential Setup Wizards ----

  async promptAndSaveCredentials(): Promise<boolean> {
    const provider = this.getProvider();
    if (provider === 'anthropic') {
      return this.promptAnthropicApiKey();
    }
    return this.promptBedrockCredentials();
  }

  async promptAnthropicApiKey(): Promise<boolean> {
    const apiKey = await vscode.window.showInputBox({
      title: 'Anthropic Direct API — API Key',
      prompt: 'Enter your Anthropic API key (starts with sk-ant-…)',
      password: true,
      placeHolder: 'sk-ant-api03-…',
      ignoreFocusOut: true
    });
    if (!apiKey) { return false; }

    const modelOptions: vscode.QuickPickItem[] = [
      { label: 'Claude Sonnet 4.6',  description: 'claude-sonnet-4-6',  detail: 'Recommended — latest Sonnet' },
      { label: 'Claude Opus 4.6',    description: 'claude-opus-4-6',    detail: 'Most capable' },
      { label: 'Claude Haiku 4.5',   description: 'claude-haiku-4-5-20251001', detail: 'Fastest and most cost-efficient' },
      { label: 'Claude 3.5 Sonnet',  description: 'claude-3-5-sonnet-20241022', detail: 'Previous generation Sonnet' },
      { label: 'Claude 3.5 Haiku',   description: 'claude-3-5-haiku-20241022', detail: 'Previous generation Haiku' },
    ];

    const selected = await vscode.window.showQuickPick(modelOptions, {
      title: 'Select Claude Model',
      placeHolder: 'Choose a model for AI suggestions'
    });
    if (!selected) { return false; }

    await this.saveAnthropicApiKey(apiKey);

    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    await cfg.update('anthropicModelId', selected.description, vscode.ConfigurationTarget.Global);
    await cfg.update('aiProvider', 'anthropic', vscode.ConfigurationTarget.Global);

    vscode.window.showInformationMessage(`Anthropic API key saved. Using model: ${selected.label}`);
    return true;
  }

  async promptBedrockCredentials(): Promise<boolean> {
    const region = await vscode.window.showInputBox({
      title: 'AWS Bedrock — Region',
      prompt: 'Enter your AWS region (e.g. us-east-1, us-west-2)',
      value: vscode.workspace.getConfiguration('dependencyImpact').get<string>('bedrockRegion', 'us-east-1'),
      ignoreFocusOut: true
    });
    if (!region) { return false; }

    const accessKeyId = await vscode.window.showInputBox({
      title: 'AWS Bedrock — Access Key ID',
      prompt: 'Enter your AWS Access Key ID',
      ignoreFocusOut: true
    });
    if (!accessKeyId) { return false; }

    const secretAccessKey = await vscode.window.showInputBox({
      title: 'AWS Bedrock — Secret Access Key',
      prompt: 'Enter your AWS Secret Access Key (stored securely)',
      password: true,
      ignoreFocusOut: true
    });
    if (!secretAccessKey) { return false; }

    const sessionToken = await vscode.window.showInputBox({
      title: 'AWS Bedrock — Session Token (optional)',
      prompt: 'Enter Session Token if using temporary credentials, or leave blank',
      password: true,
      ignoreFocusOut: true
    });

    const modelOptions: vscode.QuickPickItem[] = [
      { label: 'Claude 3.5 Sonnet v2', description: 'anthropic.claude-3-5-sonnet-20241022-v2:0', detail: 'Recommended' },
      { label: 'Claude 3.5 Haiku',     description: 'anthropic.claude-3-5-haiku-20241022-v1:0',  detail: 'Fastest' },
      { label: 'Claude 3 Opus',        description: 'anthropic.claude-3-opus-20240229-v1:0',      detail: 'Most capable' },
      { label: 'Claude 3 Sonnet',      description: 'anthropic.claude-3-sonnet-20240229-v1:0',    detail: 'Balanced' },
      { label: 'Claude 3 Haiku',       description: 'anthropic.claude-3-haiku-20240307-v1:0',     detail: 'Lightweight' }
    ];

    const selectedModel = await vscode.window.showQuickPick(modelOptions, {
      title: 'AWS Bedrock — Select Claude Model',
      placeHolder: 'Choose a Claude model'
    });
    if (!selectedModel) { return false; }

    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    await cfg.update('bedrockRegion', region, vscode.ConfigurationTarget.Global);
    await cfg.update('bedrockAccessKeyId', accessKeyId, vscode.ConfigurationTarget.Global);
    await cfg.update('bedrockModelId', selectedModel.description, vscode.ConfigurationTarget.Global);
    await cfg.update('aiProvider', 'bedrock', vscode.ConfigurationTarget.Global);
    await this.saveBedrockSecretKey(secretAccessKey);
    if (sessionToken) { await this.saveBedrockSessionToken(sessionToken); }

    vscode.window.showInformationMessage('AWS Bedrock credentials saved.');
    return true;
  }

  // ---- AI API Calls (provider-agnostic) ----

  async generateRefactoringSuggestions(
    impact: ImpactResult,
    sourceCode: string
  ): Promise<AIRefactoringSuggestion | null> {
    const prompt = `You are an expert software engineer analyzing code impact. A ${impact.symbol.kind} named "${impact.symbol.name}" was ${impact.changeType}.

Signature: ${impact.symbol.signature || '(removed)'}
Impacted files (${impact.impactedFiles.length}):
${impact.impactedFiles.slice(0, 5).map(f => `- ${f.filePath.split('/').slice(-2).join('/')}:${(f.line || 0) + 1}: ${f.context || f.reason}`).join('\n')}

Source context:
\`\`\`
${sourceCode.slice(0, 1500)}
\`\`\`

Provide a JSON response:
{
  "explanation": "Why this breaks callers",
  "suggestion": "How to fix impacted files",
  "fixedCode": "Code snippet showing the fix"
}`;

    const response = await this.invokeModel(prompt);
    if (!response) { return null; }

    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      if (parsed) {
        return {
          symbolName: impact.symbol.name,
          explanation: parsed.explanation || '',
          suggestion: parsed.suggestion || '',
          fixedCode: parsed.fixedCode
        };
      }
    } catch { /* fall through */ }

    return { symbolName: impact.symbol.name, explanation: response, suggestion: '', fixedCode: undefined };
  }

  async generatePRDescription(impacts: ImpactResult[], projectName: string): Promise<string | null> {
    const meaningful = impacts.filter(i => i.impactedFiles.length > 0);
    const prompt = `Write a professional pull request description for "${projectName}" in Markdown.

Changes (${meaningful.length}):
${meaningful.slice(0, 10).map(i =>
  `- ${i.changeType.toUpperCase()} ${i.symbol.kind} \`${i.symbol.name}\` — ${i.impactedFiles.length} file(s) (${i.severity})`
).join('\n')}

Include: summary title, what changed, impact analysis, testing checklist, migration notes.`;

    return this.invokeModel(prompt);
  }

  async explainImpact(impact: ImpactResult): Promise<string | null> {
    const prompt = `In 2-3 plain English sentences, explain why changing ${impact.symbol.kind} "${impact.symbol.name}" (${impact.changeType}) impacts ${impact.impactedFiles.length} file(s). Be concise.`;
    return this.invokeModel(prompt);
  }

  async generateDeadCodeReport(
    unusedSymbols: Array<{ name: string; kind: string; file: string; line: number }>,
    projectName: string
  ): Promise<string | null> {
    const prompt = `Analyze unused symbols in "${projectName}" and provide recommendations in Markdown:

${unusedSymbols.slice(0, 20).map(s => `- ${s.kind} \`${s.name}\` in ${s.file.split('/').slice(-2).join('/')}:${s.line + 1}`).join('\n')}

For each symbol type, give: why it might be there, recommended action, and risk level of removing it.`;
    return this.invokeModel(prompt);
  }

  // ---- Internal: route to the right provider ----

  private async invokeModel(prompt: string): Promise<string | null> {
    const provider = this.getProvider();
    if (provider === 'anthropic') {
      return this.invokeAnthropicDirect(prompt);
    }
    const config = await this.getBedrockConfig();
    if (!config) { return null; }
    return this.invokeBedrockModel(config, prompt);
  }

  // ---- Anthropic Direct API (api.anthropic.com) ----

  private async invokeAnthropicDirect(prompt: string): Promise<string | null> {
    const apiKey = await this.getAnthropicApiKey();
    if (!apiKey) { return null; }

    const modelId = this.getAnthropicModelId();
    const body = JSON.stringify({
      model: modelId,
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3
    });

    return new Promise((resolve) => {
      const options: https.RequestOptions = {
        hostname: 'api.anthropic.com',
        path: '/v1/messages',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Length': Buffer.byteLength(body)
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.content?.[0]?.text) {
              resolve(parsed.content[0].text);
            } else if (parsed.error) {
              vscode.window.showErrorMessage(`Anthropic API error: ${parsed.error.message}`);
              resolve(null);
            } else {
              resolve(null);
            }
          } catch {
            resolve(null);
          }
        });
      });

      req.on('error', (err) => {
        vscode.window.showErrorMessage(`Anthropic API request failed: ${err.message}`);
        resolve(null);
      });

      req.setTimeout(30000, () => {
        req.destroy();
        vscode.window.showErrorMessage('Anthropic API request timed out.');
        resolve(null);
      });

      req.write(body);
      req.end();
    });
  }

  // ---- AWS Bedrock (SigV4 signed) ----

  private async invokeBedrockModel(config: BedrockConfig, prompt: string): Promise<string | null> {
    const body = JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3
    });

    const host   = `bedrock-runtime.${config.region}.amazonaws.com`;
    const path   = `/model/${encodeURIComponent(config.modelId)}/invoke`;
    const method = 'POST';

    const now         = new Date();
    const amzDate     = this.formatAmzDate(now);
    const dateStamp   = amzDate.slice(0, 8);
    const payloadHash = this.sha256Hex(body);

    // Build headers as sorted tuple array for stable key ordering (SigV4 requirement)
    const headerEntries: [string, string][] = [
      ['content-type', 'application/json'],
      ['host', host],
      ['x-amz-content-sha256', payloadHash],
      ['x-amz-date', amzDate]
    ];
    if (config.sessionToken) {
      headerEntries.push(['x-amz-security-token', config.sessionToken]);
    }
    headerEntries.sort((a, b) => a[0].localeCompare(b[0]));

    const headers: Record<string, string> = Object.fromEntries(headerEntries);
    const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v}\n`).join('');
    const signedHeaders    = headerEntries.map(([k]) => k).join(';');

    const canonicalRequest = [method, path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');

    const service        = 'bedrock';
    const credentialScope = `${dateStamp}/${config.region}/${service}/aws4_request`;
    const stringToSign   = ['AWS4-HMAC-SHA256', amzDate, credentialScope, this.sha256Hex(canonicalRequest)].join('\n');

    const signingKey = this.deriveSigningKey(config.secretAccessKey, dateStamp, config.region, service);
    const signature  = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    const authHeader = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const requestHeaders = { ...headers, 'Authorization': authHeader };

    return new Promise((resolve) => {
      const req = https.request({ hostname: host, path, method, headers: requestHeaders }, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.content?.[0]?.text) {
              resolve(parsed.content[0].text);
            } else if (parsed.message) {
              vscode.window.showErrorMessage(`Bedrock error: ${parsed.message}`);
              resolve(null);
            } else {
              resolve(null);
            }
          } catch { resolve(null); }
        });
      });

      req.on('error', (err) => {
        vscode.window.showErrorMessage(`Bedrock request failed: ${err.message}`);
        resolve(null);
      });

      req.setTimeout(30000, () => { req.destroy(); resolve(null); });
      req.write(body);
      req.end();
    });
  }

  // ---- AWS SigV4 helpers ----

  private sha256Hex(data: string): string {
    return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
  }

  private hmacSha256(key: Buffer | string, data: string): Buffer {
    return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
  }

  private deriveSigningKey(secret: string, date: string, region: string, service: string): Buffer {
    const kDate    = this.hmacSha256(`AWS4${secret}`, date);
    const kRegion  = this.hmacSha256(kDate, region);
    const kService = this.hmacSha256(kRegion, service);
    return this.hmacSha256(kService, 'aws4_request');
  }

  private formatAmzDate(date: Date): string {
    return date.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z';
  }
}
