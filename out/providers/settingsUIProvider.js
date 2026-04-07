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
exports.SettingsUIProvider = void 0;
const vscode = __importStar(require("vscode"));
const bedrockService_1 = require("../services/bedrockService");
class SettingsUIProvider {
    static async createOrShow(context) {
        if (SettingsUIProvider.currentPanel) {
            SettingsUIProvider.currentPanel.reveal();
            return;
        }
        const panel = vscode.window.createWebviewPanel('dependencyImpactSettings', 'Dependency Impact — Settings', vscode.ViewColumn.One, { enableScripts: true });
        const bedrockService = new bedrockService_1.BedrockService(context);
        const isBedrockConfigured = await bedrockService.isConfigured();
        panel.webview.html = SettingsUIProvider.getHtml(isBedrockConfigured);
        SettingsUIProvider.currentPanel = panel;
        panel.onDidDispose(() => {
            SettingsUIProvider.currentPanel = undefined;
        });
        panel.webview.onDidReceiveMessage(async (msg) => {
            switch (msg.command) {
                case 'saveSettings': {
                    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
                    const settings = msg.settings;
                    for (const [key, value] of Object.entries(settings)) {
                        await cfg.update(key, value, vscode.ConfigurationTarget.Global);
                    }
                    vscode.window.showInformationMessage('Settings saved.');
                    break;
                }
                case 'setupAnthropicKey': {
                    const service = new bedrockService_1.BedrockService(context);
                    const ok = await service.promptAnthropicApiKey();
                    if (ok) {
                        panel.webview.postMessage({ command: 'aiConfigured', value: true, provider: 'anthropic' });
                    }
                    break;
                }
                case 'setupBedrock': {
                    const service = new bedrockService_1.BedrockService(context);
                    const ok = await service.promptBedrockCredentials();
                    if (ok) {
                        panel.webview.postMessage({ command: 'aiConfigured', value: true, provider: 'bedrock' });
                    }
                    break;
                }
                case 'clearCredentials': {
                    const service = new bedrockService_1.BedrockService(context);
                    await service.clearAnthropicApiKey();
                    await service.clearBedrockCredentials();
                    const cfgc = vscode.workspace.getConfiguration('dependencyImpact');
                    await cfgc.update('bedrockAccessKeyId', '', vscode.ConfigurationTarget.Global);
                    vscode.window.showInformationMessage('AI credentials cleared.');
                    panel.webview.postMessage({ command: 'aiConfigured', value: false, provider: 'none' });
                    break;
                }
                // legacy alias
                case 'clearBedrockCredentials': {
                    const service = new bedrockService_1.BedrockService(context);
                    await service.clearBedrockCredentials();
                    const cfgc = vscode.workspace.getConfiguration('dependencyImpact');
                    await cfgc.update('bedrockAccessKeyId', '', vscode.ConfigurationTarget.Global);
                    vscode.window.showInformationMessage('Bedrock credentials cleared.');
                    panel.webview.postMessage({ command: 'aiConfigured', value: false, provider: 'none' });
                    break;
                }
                case 'getSettings': {
                    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
                    const svc = new bedrockService_1.BedrockService(context);
                    const provider = svc.getProvider();
                    const isConfigured = await svc.isConfigured();
                    panel.webview.postMessage({
                        command: 'currentSettings',
                        settings: {
                            enableRealTimeAnalysis: cfg.get('enableRealTimeAnalysis', true),
                            analysisDelay: cfg.get('analysisDelay', 1000),
                            showCodeLens: cfg.get('showCodeLens', true),
                            maxSearchDepth: cfg.get('maxSearchDepth', 3),
                            enableAISuggestions: cfg.get('enableAISuggestions', false),
                            aiProvider: provider,
                            anthropicModelId: cfg.get('anthropicModelId', 'claude-sonnet-4-6'),
                            enableGitDiffAnalysis: cfg.get('enableGitDiffAnalysis', false),
                            enableTransitiveAnalysis: cfg.get('enableTransitiveAnalysis', true),
                            maxTransitiveDepth: cfg.get('maxTransitiveDepth', 2),
                            enableCircularDependencyCheck: cfg.get('enableCircularDependencyCheck', true),
                            enableDeadCodeDetection: cfg.get('enableDeadCodeDetection', true),
                            enableSecurityAudit: cfg.get('enableSecurityAudit', true),
                            enableImpactHistory: cfg.get('enableImpactHistory', true),
                            reportOutputDir: cfg.get('reportOutputDir', ''),
                            bedrockRegion: cfg.get('bedrockRegion', 'us-east-1'),
                            bedrockAccessKeyId: cfg.get('bedrockAccessKeyId', ''),
                            bedrockModelId: cfg.get('bedrockModelId', 'anthropic.claude-3-5-sonnet-20241022-v2:0'),
                            excludePatterns: cfg.get('excludePatterns', []),
                            aiConfigured: isConfigured
                        }
                    });
                    break;
                }
                case 'openJsonSettings': {
                    vscode.commands.executeCommand('workbench.action.openSettings', 'dependencyImpact');
                    break;
                }
            }
        });
    }
    static getHtml(_isBedrockConfigured) {
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Dependency Impact Settings</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    padding: 20px 32px;
    max-width: 760px;
  }
  h1 { font-size: 1.3em; font-weight: 600; margin-bottom: 4px; }
  .subtitle { color: var(--vscode-descriptionForeground); font-size: 0.85em; margin-bottom: 24px; }
  .section {
    margin-bottom: 28px;
    background: var(--vscode-panel-background);
    border: 1px solid var(--vscode-panel-border);
    border-radius: 6px;
    overflow: hidden;
  }
  .section-header {
    background: var(--vscode-sideBarSectionHeader-background);
    padding: 8px 14px;
    font-weight: 600;
    font-size: 0.9em;
    border-bottom: 1px solid var(--vscode-panel-border);
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .settings-rows { padding: 4px 0; }
  .row {
    display: flex;
    align-items: center;
    padding: 8px 14px;
    gap: 12px;
    border-bottom: 1px solid var(--vscode-panel-border);
  }
  .row:last-child { border-bottom: none; }
  .row-label { flex: 1; }
  .row-label .name { font-size: 0.9em; font-weight: 500; }
  .row-label .desc { font-size: 0.78em; color: var(--vscode-descriptionForeground); margin-top: 2px; }
  input[type="checkbox"] { accent-color: var(--vscode-checkbox-background); width: 16px; height: 16px; cursor: pointer; }
  input[type="number"], input[type="text"], select {
    background: var(--vscode-input-background);
    color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border);
    border-radius: 3px;
    padding: 4px 8px;
    font-size: 0.85em;
    width: 180px;
  }
  .badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 10px;
    font-size: 0.72em;
    font-weight: 700;
  }
  .badge.configured { background: var(--vscode-testing-iconPassed, #4a4); color: #fff; }
  .badge.not-configured { background: var(--vscode-inputValidation-warningBackground); color: var(--vscode-inputValidation-warningForeground, #fa0); }
  .btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
  button {
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border: none;
    border-radius: 3px;
    padding: 5px 14px;
    cursor: pointer;
    font-size: 0.85em;
  }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button.secondary {
    background: var(--vscode-button-secondaryBackground);
    color: var(--vscode-button-secondaryForeground);
  }
  button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
  .footer {
    display: flex;
    gap: 10px;
    margin-top: 12px;
    flex-wrap: wrap;
    align-items: center;
  }
  .save-btn {
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border: none;
    border-radius: 4px;
    padding: 7px 20px;
    cursor: pointer;
    font-size: 0.9em;
    font-weight: 600;
  }
  .save-btn:hover { background: var(--vscode-button-hoverBackground); }
  #save-status { font-size: 0.82em; color: var(--vscode-testing-iconPassed, #4a4); display: none; }
</style>
</head>
<body>
<h1>Dependency Impact Analyzer — Settings</h1>
<p class="subtitle">Configure features, performance, and AI integration.</p>

<div class="section">
  <div class="section-header">Core Analysis</div>
  <div class="settings-rows">
    <div class="row">
      <div class="row-label"><div class="name">Real-time Analysis</div><div class="desc">Analyze impact as you type (with debounce delay)</div></div>
      <input type="checkbox" id="enableRealTimeAnalysis">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Analysis Delay (ms)</div><div class="desc">Debounce delay before running analysis</div></div>
      <input type="number" id="analysisDelay" min="200" max="10000" step="100">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Show Code Lens</div><div class="desc">Show inline impact hints above functions</div></div>
      <input type="checkbox" id="showCodeLens">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Max Search Depth</div><div class="desc">Number of levels deep to search for usages</div></div>
      <input type="number" id="maxSearchDepth" min="1" max="10">
    </div>
  </div>
</div>

<div class="section">
  <div class="section-header">Advanced Features</div>
  <div class="settings-rows">
    <div class="row">
      <div class="row-label"><div class="name">Git Diff Analysis</div><div class="desc">Use git diff against HEAD for more accurate change detection</div></div>
      <input type="checkbox" id="enableGitDiffAnalysis">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Transitive Impact Analysis</div><div class="desc">Find indirect impacts (A→B→C chains)</div></div>
      <input type="checkbox" id="enableTransitiveAnalysis">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Max Transitive Depth</div><div class="desc">How many levels deep to trace transitive impacts</div></div>
      <input type="number" id="maxTransitiveDepth" min="1" max="5">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Circular Dependency Check</div><div class="desc">Detect import cycles in your codebase</div></div>
      <input type="checkbox" id="enableCircularDependencyCheck">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Dead Code Detection</div><div class="desc">Find unused symbols and functions</div></div>
      <input type="checkbox" id="enableDeadCodeDetection">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Security Audit on Load</div><div class="desc">Run npm audit / pip-audit when opening a project</div></div>
      <input type="checkbox" id="enableSecurityAudit">
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Impact History Tracking</div><div class="desc">Keep a log of past impact analysis results</div></div>
      <input type="checkbox" id="enableImpactHistory">
    </div>
  </div>
</div>

<div class="section">
  <div class="section-header">AI Suggestions (Claude)</div>
  <div class="settings-rows">
    <div class="row">
      <div class="row-label">
        <div class="name">AI Status</div>
        <div class="desc">Claude AI for refactoring suggestions and PR descriptions</div>
      </div>
      <span id="ai-badge" class="badge not-configured">Not Configured</span>
    </div>
    <div class="row">
      <div class="row-label"><div class="name">Enable AI Suggestions</div><div class="desc">Show Claude-generated refactoring suggestions for breaking changes</div></div>
      <input type="checkbox" id="enableAISuggestions">
    </div>
    <div class="row">
      <div class="row-label">
        <div class="name">Provider</div>
        <div class="desc">Choose how to authenticate with Claude</div>
      </div>
      <select id="aiProvider" onchange="onProviderChange(this.value)">
        <option value="anthropic">Anthropic Direct API (API Key)</option>
        <option value="bedrock">Amazon Bedrock (AWS Credentials)</option>
      </select>
    </div>

    <!-- Anthropic Direct section -->
    <div id="anthropic-section">
      <div class="row">
        <div class="row-label">
          <div class="name">Claude Model</div>
          <div class="desc">Model to use for AI suggestions</div>
        </div>
        <select id="anthropicModelId">
          <option value="claude-sonnet-4-6">Claude Sonnet 4.6 (Recommended)</option>
          <option value="claude-opus-4-6">Claude Opus 4.6 (Most Capable)</option>
          <option value="claude-haiku-4-5-20251001">Claude Haiku 4.5 (Fastest)</option>
          <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
          <option value="claude-3-5-haiku-20241022">Claude 3.5 Haiku</option>
        </select>
      </div>
      <div class="row">
        <div class="row-label">
          <div class="name">Anthropic API Key</div>
          <div class="desc">Stored securely in VS Code SecretStorage. Get yours at console.anthropic.com</div>
        </div>
        <div class="btn-row">
          <button onclick="setupAnthropicKey()">Set / Update API Key</button>
          <button class="secondary" onclick="clearAllCredentials()">Clear</button>
        </div>
      </div>
    </div>

    <!-- Bedrock section -->
    <div id="bedrock-section" style="display:none">
      <div class="row">
        <div class="row-label">
          <div class="name">AWS Region</div>
          <div class="desc">Region where Bedrock is available (e.g. us-east-1)</div>
        </div>
        <input type="text" id="bedrockRegion" placeholder="us-east-1">
      </div>
      <div class="row">
        <div class="row-label">
          <div class="name">AWS Access Key ID</div>
          <div class="desc">Stored in VS Code settings</div>
        </div>
        <input type="text" id="bedrockAccessKeyId" placeholder="AKIA…">
      </div>
      <div class="row">
        <div class="row-label">
          <div class="name">Bedrock Model</div>
          <div class="desc">Claude model ID on Amazon Bedrock</div>
        </div>
        <select id="bedrockModelId">
          <option value="anthropic.claude-3-5-sonnet-20241022-v2:0">Claude 3.5 Sonnet v2 (Recommended)</option>
          <option value="anthropic.claude-3-5-haiku-20241022-v1:0">Claude 3.5 Haiku (Fastest)</option>
          <option value="anthropic.claude-3-opus-20240229-v1:0">Claude 3 Opus (Most Capable)</option>
          <option value="anthropic.claude-3-sonnet-20240229-v1:0">Claude 3 Sonnet</option>
          <option value="anthropic.claude-3-haiku-20240307-v1:0">Claude 3 Haiku</option>
        </select>
      </div>
      <div class="row">
        <div class="row-label">
          <div class="name">Secret Access Key</div>
          <div class="desc">Stored securely in VS Code SecretStorage</div>
        </div>
        <div class="btn-row">
          <button onclick="setupBedrock()">Set / Update AWS Key</button>
          <button class="secondary" onclick="clearAllCredentials()">Clear</button>
        </div>
      </div>
    </div>
  </div>
</div>

<div class="section">
  <div class="section-header">Reports</div>
  <div class="settings-rows">
    <div class="row">
      <div class="row-label"><div class="name">Report Output Directory</div><div class="desc">Default folder for exported reports (leave empty to always prompt)</div></div>
      <input type="text" id="reportOutputDir" placeholder="/path/to/reports">
    </div>
  </div>
</div>

<div class="footer">
  <button class="save-btn" onclick="saveAll()">Save Settings</button>
  <button class="secondary" onclick="openJsonSettings()">Edit JSON Settings</button>
  <span id="save-status">✓ Saved</span>
</div>

<script>
  const vscode = acquireVsCodeApi();

  window.addEventListener('message', e => {
    const msg = e.data;
    if (msg.command === 'currentSettings') {
      const s = msg.settings;
      setVal('enableRealTimeAnalysis', s.enableRealTimeAnalysis);
      setVal('analysisDelay', s.analysisDelay);
      setVal('showCodeLens', s.showCodeLens);
      setVal('maxSearchDepth', s.maxSearchDepth);
      setVal('enableAISuggestions', s.enableAISuggestions);
      setVal('aiProvider', s.aiProvider || 'anthropic');
      setVal('anthropicModelId', s.anthropicModelId);
      setVal('enableGitDiffAnalysis', s.enableGitDiffAnalysis);
      setVal('enableTransitiveAnalysis', s.enableTransitiveAnalysis);
      setVal('maxTransitiveDepth', s.maxTransitiveDepth);
      setVal('enableCircularDependencyCheck', s.enableCircularDependencyCheck);
      setVal('enableDeadCodeDetection', s.enableDeadCodeDetection);
      setVal('enableSecurityAudit', s.enableSecurityAudit);
      setVal('enableImpactHistory', s.enableImpactHistory);
      setVal('reportOutputDir', s.reportOutputDir);
      setVal('bedrockRegion', s.bedrockRegion);
      setVal('bedrockAccessKeyId', s.bedrockAccessKeyId);
      setVal('bedrockModelId', s.bedrockModelId);
      onProviderChange(s.aiProvider || 'anthropic');
      updateAiBadge(s.aiConfigured, s.aiProvider || 'anthropic');
    }
    if (msg.command === 'aiConfigured') {
      updateAiBadge(msg.value, msg.provider);
    }
    // legacy
    if (msg.command === 'bedrockConfigured') {
      updateAiBadge(msg.value, 'bedrock');
    }
  });

  function updateAiBadge(configured, provider) {
    const badge = document.getElementById('ai-badge');
    if (!badge) return;
    if (configured) {
      badge.className = 'badge configured';
      badge.textContent = provider === 'anthropic' ? 'Anthropic API Key Set' : 'AWS Credentials Set';
    } else {
      badge.className = 'badge not-configured';
      badge.textContent = 'Not Configured';
    }
  }

  function onProviderChange(val) {
    const anthropicSection = document.getElementById('anthropic-section');
    const bedrockSection = document.getElementById('bedrock-section');
    if (anthropicSection) anthropicSection.style.display = val === 'anthropic' ? '' : 'none';
    if (bedrockSection) bedrockSection.style.display = val === 'bedrock' ? '' : 'none';
  }

  function setVal(id, val) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!val;
    else el.value = val ?? '';
  }

  function getVal(id) {
    const el = document.getElementById(id);
    if (!el) return undefined;
    if (el.type === 'checkbox') return el.checked;
    if (el.type === 'number') return Number(el.value);
    return el.value;
  }

  function saveAll() {
    vscode.postMessage({
      command: 'saveSettings',
      settings: {
        enableRealTimeAnalysis: getVal('enableRealTimeAnalysis'),
        analysisDelay: getVal('analysisDelay'),
        showCodeLens: getVal('showCodeLens'),
        maxSearchDepth: getVal('maxSearchDepth'),
        enableAISuggestions: getVal('enableAISuggestions'),
        aiProvider: getVal('aiProvider'),
        anthropicModelId: getVal('anthropicModelId'),
        enableGitDiffAnalysis: getVal('enableGitDiffAnalysis'),
        enableTransitiveAnalysis: getVal('enableTransitiveAnalysis'),
        maxTransitiveDepth: getVal('maxTransitiveDepth'),
        enableCircularDependencyCheck: getVal('enableCircularDependencyCheck'),
        enableDeadCodeDetection: getVal('enableDeadCodeDetection'),
        enableSecurityAudit: getVal('enableSecurityAudit'),
        enableImpactHistory: getVal('enableImpactHistory'),
        reportOutputDir: getVal('reportOutputDir'),
        bedrockRegion: getVal('bedrockRegion'),
        bedrockAccessKeyId: getVal('bedrockAccessKeyId'),
        bedrockModelId: getVal('bedrockModelId')
      }
    });
    const s = document.getElementById('save-status');
    s.style.display = 'inline';
    setTimeout(() => { s.style.display = 'none'; }, 2500);
  }

  function setupAnthropicKey() {
    vscode.postMessage({ command: 'setupAnthropicKey' });
  }

  function setupBedrock() {
    vscode.postMessage({ command: 'setupBedrock' });
  }

  function clearAllCredentials() {
    vscode.postMessage({ command: 'clearCredentials' });
  }

  function openJsonSettings() {
    vscode.postMessage({ command: 'openJsonSettings' });
  }

  // Load current settings
  vscode.postMessage({ command: 'getSettings' });
</script>
</body>
</html>`;
    }
}
exports.SettingsUIProvider = SettingsUIProvider;
//# sourceMappingURL=settingsUIProvider.js.map