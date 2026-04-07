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
exports.ImpactPreviewPanel = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
class ImpactPreviewPanel {
    constructor() {
        this._currentFile = '';
        this._isAnalyzing = false;
    }
    resolveWebviewView(webviewView, _context, _token) {
        this._view = webviewView;
        webviewView.webview.options = { enableScripts: true };
        webviewView.webview.html = this.getIdleHtml('Open a Python, Java, or Node.js file to see live impact preview.');
        webviewView.webview.onDidReceiveMessage(msg => {
            if (msg.command === 'openFile') {
                const uri = vscode.Uri.file(msg.filePath);
                vscode.workspace.openTextDocument(uri).then(doc => {
                    const line = Math.max(0, (msg.line || 0));
                    vscode.window.showTextDocument(doc, {
                        selection: new vscode.Range(line, 0, line, 0),
                        preserveFocus: false
                    });
                });
            }
        });
    }
    showAnalyzing(filePath) {
        this._currentFile = path.basename(filePath);
        this._isAnalyzing = true;
        if (this._view) {
            this._view.webview.html = this.getAnalyzingHtml(this._currentFile);
        }
    }
    showImpacts(filePath, impacts) {
        this._currentFile = path.basename(filePath);
        this._isAnalyzing = false;
        if (this._view) {
            this._view.webview.html = this.getImpactsHtml(filePath, impacts);
        }
    }
    showIdle(message) {
        this._isAnalyzing = false;
        if (this._view) {
            this._view.webview.html = this.getIdleHtml(message || 'No changes detected.');
        }
    }
    reveal() {
        if (this._view) {
            this._view.show(true);
        }
    }
    // ---- HTML generators ----
    getIdleHtml(message) {
        // nosemgrep: html-in-template-string
        return this.wrapHtml(`
      <div class="idle">
        <div class="idle-icon">$(shield)</div>
        <p>${this.esc(message)}</p>
      </div>
    `);
    }
    getAnalyzingHtml(filename) {
        // nosemgrep: html-in-template-string
        return this.wrapHtml(`
      <div class="analyzing">
        <div class="spinner"></div>
        <p>Analyzing impact of changes in <strong>${this.esc(filename)}</strong>…</p>
      </div>
    `);
    }
    getImpactsHtml(filePath, impacts) {
        const filename = path.basename(filePath);
        const meaningful = impacts.filter(i => i.changeType !== 'added' || i.impactedFiles.length > 0);
        const totalImpacted = new Set(meaningful.flatMap(i => i.impactedFiles.map(f => f.filePath))).size;
        const errors = meaningful.filter(i => i.severity === 'error').length;
        const warnings = meaningful.filter(i => i.severity === 'warning').length;
        if (meaningful.length === 0) {
            // nosemgrep: html-in-template-string
            return this.wrapHtml(`
        <div class="header">
          <span class="filename">${this.esc(filename)}</span>
          <span class="badge safe">No impact detected</span>
        </div>
        <div class="idle"><p>All changes appear safe — no callers affected.</p></div>
      `);
        }
        const summaryBadges = [
            errors > 0 ? `<span class="badge error">${errors} error${errors !== 1 ? 's' : ''}</span>` : '', // nosemgrep: html-in-template-string
            warnings > 0 ? `<span class="badge warn">${warnings} warning${warnings !== 1 ? 's' : ''}</span>` : '', // nosemgrep: html-in-template-string
            totalImpacted > 0 ? `<span class="badge info">${totalImpacted} file${totalImpacted !== 1 ? 's' : ''} at risk</span>` : '' // nosemgrep: html-in-template-string
        ].filter(Boolean).join(' ');
        const cards = meaningful.map(impact => this.renderImpactCard(impact)).join('');
        // nosemgrep: html-in-template-string
        return this.wrapHtml(`
      <div class="header">
        <span class="filename">${this.esc(filename)}</span>
        <div class="badges">${summaryBadges}</div>
      </div>
      <div class="subtitle">Live preview — changes not yet saved</div>
      <div class="cards">${cards}</div>
    `);
    }
    renderImpactCard(impact) {
        const severityClass = impact.severity === 'error' ? 'card-error' : impact.severity === 'warning' ? 'card-warn' : 'card-info';
        const icon = impact.severity === 'error' ? '✖' : impact.severity === 'warning' ? '⚠' : 'ℹ';
        const changeLabel = impact.changeType === 'removed' ? 'REMOVED' : impact.changeType === 'modified' ? 'MODIFIED' : 'ADDED';
        const changeCls = impact.changeType === 'removed' ? 'tag-removed' : impact.changeType === 'modified' ? 'tag-modified' : 'tag-added';
        const sigBlock = (impact.symbol.signature)
            ? `<div class="signature"><code>${this.esc(impact.symbol.signature)}</code></div>` // nosemgrep: html-in-template-string
            : '';
        const moreItem = impact.impactedFiles.length > 8 ? `<li class="more">+ ${impact.impactedFiles.length - 8} more…</li>` : ''; // nosemgrep: html-in-template-string
        let filesBlock = '<div class="no-files">No direct callers found in workspace.</div>';
        if (impact.impactedFiles.length > 0) {
            const fileCount = impact.impactedFiles.length;
            const plural = fileCount !== 1 ? 's' : '';
            const fileItems = impact.impactedFiles.slice(0, 8).map(f => this.renderFileItem(f)).join('');
            filesBlock = `<div class="files-header">${fileCount} file${plural} reference this symbol:</div><ul class="file-list">${fileItems}${moreItem}</ul>`; // nosemgrep: html-in-template-string
        }
        const suggestion = impact.suggestion
            ? `<div class="suggestion"><span class="suggestion-label">Suggestion:</span> ${this.esc(impact.suggestion).replace(/\n/g, '<br>')}</div>` // nosemgrep: html-in-template-string
            : '';
        return `
      <div class="card ${severityClass}">
        <div class="card-title">
          <span class="icon">${icon}</span>
          <span class="symbol-kind">${impact.symbol.kind}</span>
          <span class="symbol-name">${this.esc(impact.symbol.name)}</span>
          <span class="tag ${changeCls}">${changeLabel}</span>
        </div>
        ${sigBlock}
        ${filesBlock}
        ${suggestion}
      </div>
    `;
    }
    renderFileItem(f) {
        const shortPath = f.filePath.split('/').slice(-2).join('/');
        const lineLabel = f.line !== undefined ? `:${f.line + 1}` : '';
        const ctx = f.context ? `<span class="ctx">${this.esc(f.context.trim())}</span>` : ''; // nosemgrep: html-in-template-string
        const dataLine = f.line !== undefined ? `data-line="${f.line}"` : '';
        return `
      <li class="file-item" data-path="${this.esc(f.filePath)}" ${dataLine} onclick="openFile(this)">
        <span class="file-path">${this.esc(shortPath)}${lineLabel}</span>
        ${ctx}
      </li>`;
    }
    esc(s) {
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    getNonce() {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let nonce = '';
        for (let i = 0; i < 32; i++) {
            nonce += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return nonce;
    }
    wrapHtml(body) {
        const nonce = this.getNonce();
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    color: var(--vscode-foreground);
    background: var(--vscode-panel-background);
    padding: 8px;
    line-height: 1.5;
  }

  .header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 0 4px;
    border-bottom: 1px solid var(--vscode-panel-border);
    margin-bottom: 6px;
    flex-wrap: wrap;
  }
  .filename {
    font-weight: 600;
    color: var(--vscode-textLink-foreground);
    font-size: 0.95em;
  }
  .badges { display: flex; gap: 4px; flex-wrap: wrap; }
  .subtitle {
    font-size: 0.78em;
    color: var(--vscode-descriptionForeground);
    margin-bottom: 8px;
    font-style: italic;
  }

  .badge {
    display: inline-block;
    padding: 1px 7px;
    border-radius: 10px;
    font-size: 0.75em;
    font-weight: 600;
    white-space: nowrap;
  }
  .badge.error  { background: var(--vscode-inputValidation-errorBackground);  color: var(--vscode-inputValidation-errorForeground, #f44); border: 1px solid var(--vscode-inputValidation-errorBorder, #f44); }
  .badge.warn   { background: var(--vscode-inputValidation-warningBackground); color: var(--vscode-inputValidation-warningForeground, #fc0); border: 1px solid var(--vscode-inputValidation-warningBorder, #fc0); }
  .badge.info   { background: var(--vscode-badge-background);  color: var(--vscode-badge-foreground); }
  .badge.safe   { background: var(--vscode-testing-iconPassed, #4c4); color: #fff; }

  .idle, .analyzing {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 32px 16px;
    color: var(--vscode-descriptionForeground);
    text-align: center;
    gap: 10px;
  }
  .idle-icon { font-size: 2em; }

  .spinner {
    width: 22px; height: 22px;
    border: 3px solid var(--vscode-progressBar-background, #666);
    border-top-color: var(--vscode-textLink-foreground, #4af);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }

  .cards { display: flex; flex-direction: column; gap: 8px; }

  .card {
    border-left: 3px solid transparent;
    background: var(--vscode-editor-background);
    border-radius: 4px;
    padding: 8px 10px;
    font-size: 0.88em;
  }
  .card-error  { border-color: var(--vscode-editorError-foreground, #f44); }
  .card-warn   { border-color: var(--vscode-editorWarning-foreground, #fa0); }
  .card-info   { border-color: var(--vscode-editorInfo-foreground, #4af); }

  .card-title {
    display: flex;
    align-items: center;
    gap: 5px;
    font-weight: 600;
    margin-bottom: 5px;
    flex-wrap: wrap;
  }
  .icon { font-size: 1em; }
  .card-error .icon  { color: var(--vscode-editorError-foreground, #f44); }
  .card-warn  .icon  { color: var(--vscode-editorWarning-foreground, #fa0); }
  .card-info  .icon  { color: var(--vscode-editorInfo-foreground, #4af); }

  .symbol-kind {
    font-size: 0.75em;
    text-transform: uppercase;
    color: var(--vscode-descriptionForeground);
    background: var(--vscode-badge-background);
    padding: 1px 5px;
    border-radius: 3px;
  }
  .symbol-name { color: var(--vscode-symbolIcon-functionForeground, #ddd); }

  .tag {
    font-size: 0.72em;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 3px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .tag-removed  { background: #5a1a1a; color: #ff8080; }
  .tag-modified { background: #3a3000; color: #ffc040; }
  .tag-added    { background: #0d2d0d; color: #60d060; }

  .signature {
    margin: 4px 0 6px;
  }
  .signature code {
    display: block;
    background: var(--vscode-textCodeBlock-background);
    border-radius: 3px;
    padding: 3px 7px;
    font-family: var(--vscode-editor-font-family);
    font-size: 0.9em;
    white-space: pre-wrap;
    word-break: break-all;
    color: var(--vscode-editor-foreground);
  }

  .files-header {
    font-size: 0.8em;
    color: var(--vscode-descriptionForeground);
    margin-bottom: 3px;
    font-weight: 600;
  }
  .no-files {
    font-size: 0.8em;
    color: var(--vscode-descriptionForeground);
    font-style: italic;
    margin: 3px 0;
  }

  .file-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: 5px;
  }
  .file-item {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 3px 6px;
    border-radius: 3px;
    cursor: pointer;
    transition: background 0.1s;
    flex-wrap: wrap;
  }
  .file-item:hover {
    background: var(--vscode-list-hoverBackground);
  }
  .file-path {
    font-family: var(--vscode-editor-font-family);
    font-size: 0.88em;
    color: var(--vscode-textLink-foreground);
    white-space: nowrap;
  }
  .ctx {
    font-family: var(--vscode-editor-font-family);
    font-size: 0.82em;
    color: var(--vscode-descriptionForeground);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 240px;
  }
  .more {
    font-size: 0.8em;
    color: var(--vscode-descriptionForeground);
    padding: 2px 6px;
    font-style: italic;
  }

  .suggestion {
    margin-top: 5px;
    padding: 4px 7px;
    background: var(--vscode-textBlockQuote-background);
    border-left: 2px solid var(--vscode-textBlockQuote-border);
    border-radius: 0 3px 3px 0;
    font-size: 0.82em;
    color: var(--vscode-foreground);
    line-height: 1.5;
  }
  .suggestion-label {
    font-weight: 700;
    color: var(--vscode-textLink-foreground);
  }
</style>
</head>
<body>
${body}
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  function openFile(el) {
    const filePath = el.dataset.path;
    const line = el.dataset.line !== undefined ? parseInt(el.dataset.line) : 0;
    if (filePath) {
      vscode.postMessage({ command: 'openFile', filePath, line });
    }
  }
</script>
</body>
</html>`;
    }
}
exports.ImpactPreviewPanel = ImpactPreviewPanel;
ImpactPreviewPanel.viewId = 'dependencyImpactPreview';
//# sourceMappingURL=impactPreviewPanel.js.map