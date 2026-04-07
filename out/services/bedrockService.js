"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.BedrockService = void 0;
const vscode = __importStar(require("vscode"));
const https = __importStar(require("https"));
const crypto = __importStar(require("crypto"));
class BedrockService {
    constructor(context) {
        this.context = context;
    }
    // ---- Provider detection ----
    getProvider() {
        return vscode.workspace.getConfiguration('dependencyImpact')
            .get('aiProvider', 'anthropic');
    }
    async isConfigured() {
        const provider = this.getProvider();
        if (provider === 'anthropic') {
            const key = await this.getAnthropicApiKey();
            return !!key;
        }
        const cfg = await this.getBedrockConfig();
        return cfg !== null;
    }
    // ---- Anthropic Direct API ----
    async saveAnthropicApiKey(key) {
        await this.context.secrets.store(BedrockService.ANTHROPIC_API_KEY, key);
    }
    async getAnthropicApiKey() {
        return this.context.secrets.get(BedrockService.ANTHROPIC_API_KEY);
    }
    async clearAnthropicApiKey() {
        await this.context.secrets.delete(BedrockService.ANTHROPIC_API_KEY);
    }
    // ---- Bedrock (AWS IAM) credentials ----
    async saveBedrockSecretKey(secretKey) {
        await this.context.secrets.store(BedrockService.BEDROCK_SECRET_KEY, secretKey);
    }
    async saveBedrockSessionToken(token) {
        await this.context.secrets.store(BedrockService.BEDROCK_SESSION_KEY, token);
    }
    async getBedrockSecretKey() {
        return this.context.secrets.get(BedrockService.BEDROCK_SECRET_KEY);
    }
    async getBedrockSessionToken() {
        return this.context.secrets.get(BedrockService.BEDROCK_SESSION_KEY);
    }
    async clearBedrockCredentials() {
        await this.context.secrets.delete(BedrockService.BEDROCK_SECRET_KEY);
        await this.context.secrets.delete(BedrockService.BEDROCK_SESSION_KEY);
    }
    // Legacy aliases kept for backward compatibility with existing extension.ts calls
    async saveSecretKey(secretKey) { await this.saveBedrockSecretKey(secretKey); }
    async getSecretKey() { return this.getBedrockSecretKey(); }
    async clearCredentials() { await this.clearBedrockCredentials(); }
    async getBedrockConfig() {
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        const region = cfg.get('bedrockRegion', '');
        const accessKeyId = cfg.get('bedrockAccessKeyId', '');
        const modelId = cfg.get('bedrockModelId', 'anthropic.claude-3-5-sonnet-20241022-v2:0');
        const secretAccessKey = await this.getBedrockSecretKey();
        const sessionToken = await this.getBedrockSessionToken();
        if (!region || !accessKeyId || !secretAccessKey) {
            return null;
        }
        return { region, accessKeyId, secretAccessKey, sessionToken, modelId };
    }
    getAnthropicModelId() {
        return vscode.workspace.getConfiguration('dependencyImpact')
            .get('anthropicModelId', 'claude-opus-4-6');
    }
    // ---- Credential Setup Wizards ----
    async promptAndSaveCredentials() {
        const provider = this.getProvider();
        if (provider === 'anthropic') {
            return this.promptAnthropicApiKey();
        }
        return this.promptBedrockCredentials();
    }
    async promptAnthropicApiKey() {
        const apiKey = await vscode.window.showInputBox({
            title: 'Anthropic Direct API — API Key',
            prompt: 'Enter your Anthropic API key (starts with sk-ant-…)',
            password: true,
            placeHolder: 'sk-ant-api03-…',
            ignoreFocusOut: true
        });
        if (!apiKey) {
            return false;
        }
        const modelOptions = [
            { label: 'Claude Sonnet 4.6', description: 'claude-sonnet-4-6', detail: 'Recommended — latest Sonnet' },
            { label: 'Claude Opus 4.6', description: 'claude-opus-4-6', detail: 'Most capable' },
            { label: 'Claude Haiku 4.5', description: 'claude-haiku-4-5-20251001', detail: 'Fastest and most cost-efficient' },
            { label: 'Claude 3.5 Sonnet', description: 'claude-3-5-sonnet-20241022', detail: 'Previous generation Sonnet' },
            { label: 'Claude 3.5 Haiku', description: 'claude-3-5-haiku-20241022', detail: 'Previous generation Haiku' },
        ];
        const selected = await vscode.window.showQuickPick(modelOptions, {
            title: 'Select Claude Model',
            placeHolder: 'Choose a model for AI suggestions'
        });
        if (!selected) {
            return false;
        }
        await this.saveAnthropicApiKey(apiKey);
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        await cfg.update('anthropicModelId', selected.description, vscode.ConfigurationTarget.Global);
        await cfg.update('aiProvider', 'anthropic', vscode.ConfigurationTarget.Global);
        vscode.window.showInformationMessage(`Anthropic API key saved. Using model: ${selected.label}`);
        return true;
    }
    async promptBedrockCredentials() {
        const region = await vscode.window.showInputBox({
            title: 'AWS Bedrock — Region',
            prompt: 'Enter your AWS region (e.g. us-east-1, us-west-2)',
            value: vscode.workspace.getConfiguration('dependencyImpact').get('bedrockRegion', 'us-east-1'),
            ignoreFocusOut: true
        });
        if (!region) {
            return false;
        }
        const accessKeyId = await vscode.window.showInputBox({
            title: 'AWS Bedrock — Access Key ID',
            prompt: 'Enter your AWS Access Key ID',
            ignoreFocusOut: true
        });
        if (!accessKeyId) {
            return false;
        }
        const secretAccessKey = await vscode.window.showInputBox({
            title: 'AWS Bedrock — Secret Access Key',
            prompt: 'Enter your AWS Secret Access Key (stored securely)',
            password: true,
            ignoreFocusOut: true
        });
        if (!secretAccessKey) {
            return false;
        }
        const sessionToken = await vscode.window.showInputBox({
            title: 'AWS Bedrock — Session Token (optional)',
            prompt: 'Enter Session Token if using temporary credentials, or leave blank',
            password: true,
            ignoreFocusOut: true
        });
        const modelOptions = [
            { label: 'Claude 3.5 Sonnet v2', description: 'anthropic.claude-3-5-sonnet-20241022-v2:0', detail: 'Recommended' },
            { label: 'Claude 3.5 Haiku', description: 'anthropic.claude-3-5-haiku-20241022-v1:0', detail: 'Fastest' },
            { label: 'Claude 3 Opus', description: 'anthropic.claude-3-opus-20240229-v1:0', detail: 'Most capable' },
            { label: 'Claude 3 Sonnet', description: 'anthropic.claude-3-sonnet-20240229-v1:0', detail: 'Balanced' },
            { label: 'Claude 3 Haiku', description: 'anthropic.claude-3-haiku-20240307-v1:0', detail: 'Lightweight' }
        ];
        const selectedModel = await vscode.window.showQuickPick(modelOptions, {
            title: 'AWS Bedrock — Select Claude Model',
            placeHolder: 'Choose a Claude model'
        });
        if (!selectedModel) {
            return false;
        }
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        await cfg.update('bedrockRegion', region, vscode.ConfigurationTarget.Global);
        await cfg.update('bedrockAccessKeyId', accessKeyId, vscode.ConfigurationTarget.Global);
        await cfg.update('bedrockModelId', selectedModel.description, vscode.ConfigurationTarget.Global);
        await cfg.update('aiProvider', 'bedrock', vscode.ConfigurationTarget.Global);
        await this.saveBedrockSecretKey(secretAccessKey);
        if (sessionToken) {
            await this.saveBedrockSessionToken(sessionToken);
        }
        vscode.window.showInformationMessage('AWS Bedrock credentials saved.');
        return true;
    }
    // ---- AI API Calls (provider-agnostic) ----
    async generateRefactoringSuggestions(impact, sourceCode) {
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
        if (!response) {
            return null;
        }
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
        }
        catch { /* fall through */ }
        return { symbolName: impact.symbol.name, explanation: response, suggestion: '', fixedCode: undefined };
    }
    async generatePRDescription(impacts, projectName) {
        const meaningful = impacts.filter(i => i.impactedFiles.length > 0);
        const prompt = `Write a professional pull request description for "${projectName}" in Markdown.

Changes (${meaningful.length}):
${meaningful.slice(0, 10).map(i => `- ${i.changeType.toUpperCase()} ${i.symbol.kind} \`${i.symbol.name}\` — ${i.impactedFiles.length} file(s) (${i.severity})`).join('\n')}

Include: summary title, what changed, impact analysis, testing checklist, migration notes.`;
        return this.invokeModel(prompt);
    }
    async explainImpact(impact) {
        const prompt = `In 2-3 plain English sentences, explain why changing ${impact.symbol.kind} "${impact.symbol.name}" (${impact.changeType}) impacts ${impact.impactedFiles.length} file(s). Be concise.`;
        return this.invokeModel(prompt);
    }
    async generateDeadCodeReport(unusedSymbols, projectName) {
        const prompt = `Analyze unused symbols in "${projectName}" and provide recommendations in Markdown:

${unusedSymbols.slice(0, 20).map(s => `- ${s.kind} \`${s.name}\` in ${s.file.split('/').slice(-2).join('/')}:${s.line + 1}`).join('\n')}

For each symbol type, give: why it might be there, recommended action, and risk level of removing it.`;
        return this.invokeModel(prompt);
    }
    // ---- Internal: route to the right provider ----
    async invokeModel(prompt) {
        const provider = this.getProvider();
        if (provider === 'anthropic') {
            return this.invokeAnthropicDirect(prompt);
        }
        const config = await this.getBedrockConfig();
        if (!config) {
            return null;
        }
        return this.invokeBedrockModel(config, prompt);
    }
    // ---- Anthropic Direct API (api.anthropic.com) ----
    async invokeAnthropicDirect(prompt) {
        const apiKey = await this.getAnthropicApiKey();
        if (!apiKey) {
            return null;
        }
        const modelId = this.getAnthropicModelId();
        const body = JSON.stringify({
            model: modelId,
            max_tokens: 2048,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3
        });
        return new Promise((resolve) => {
            const options = {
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
                        }
                        else if (parsed.error) {
                            vscode.window.showErrorMessage(`Anthropic API error: ${parsed.error.message}`);
                            resolve(null);
                        }
                        else {
                            resolve(null);
                        }
                    }
                    catch {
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
    async invokeBedrockModel(config, prompt) {
        const body = JSON.stringify({
            anthropic_version: 'bedrock-2023-05-31',
            max_tokens: 2048,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3
        });
        const host = `bedrock-runtime.${config.region}.amazonaws.com`;
        const path = `/model/${encodeURIComponent(config.modelId)}/invoke`;
        const method = 'POST';
        const now = new Date();
        const amzDate = this.formatAmzDate(now);
        const dateStamp = amzDate.slice(0, 8);
        const payloadHash = this.sha256Hex(body);
        // Build headers as sorted tuple array for stable key ordering (SigV4 requirement)
        const headerEntries = [
            ['content-type', 'application/json'],
            ['host', host],
            ['x-amz-content-sha256', payloadHash],
            ['x-amz-date', amzDate]
        ];
        if (config.sessionToken) {
            headerEntries.push(['x-amz-security-token', config.sessionToken]);
        }
        headerEntries.sort((a, b) => a[0].localeCompare(b[0]));
        const headers = Object.fromEntries(headerEntries);
        const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v}\n`).join('');
        const signedHeaders = headerEntries.map(([k]) => k).join(';');
        const canonicalRequest = [method, path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
        const service = 'bedrock';
        const credentialScope = `${dateStamp}/${config.region}/${service}/aws4_request`;
        const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, this.sha256Hex(canonicalRequest)].join('\n');
        const signingKey = this.deriveSigningKey(config.secretAccessKey, dateStamp, config.region, service);
        const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');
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
                        }
                        else if (parsed.message) {
                            vscode.window.showErrorMessage(`Bedrock error: ${parsed.message}`);
                            resolve(null);
                        }
                        else {
                            resolve(null);
                        }
                    }
                    catch {
                        resolve(null);
                    }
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
    sha256Hex(data) {
        return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
    }
    hmacSha256(key, data) {
        return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
    }
    deriveSigningKey(secret, date, region, service) {
        const kDate = this.hmacSha256(`AWS4${secret}`, date);
        const kRegion = this.hmacSha256(kDate, region);
        const kService = this.hmacSha256(kRegion, service);
        return this.hmacSha256(kService, 'aws4_request');
    }
    formatAmzDate(date) {
        return date.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z';
    }
}
exports.BedrockService = BedrockService;
// Bedrock (AWS IAM) secrets
BedrockService.BEDROCK_SECRET_KEY = 'dependencyImpact.bedrockSecretKey';
BedrockService.BEDROCK_SESSION_KEY = 'dependencyImpact.bedrockSessionToken';
// Anthropic Direct API key
BedrockService.ANTHROPIC_API_KEY = 'dependencyImpact.anthropicApiKey';
//# sourceMappingURL=bedrockService.js.map