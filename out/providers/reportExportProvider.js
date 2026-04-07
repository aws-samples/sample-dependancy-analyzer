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
exports.ReportExportProvider = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
class ReportExportProvider {
    async exportReport(data, format) {
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        const outputDir = cfg.get('reportOutputDir', '');
        const defaultUri = outputDir
            ? vscode.Uri.file(path.join(outputDir, this.getFileName(data.projectName, format))) // nosemgrep: path-join-resolve-traversal
            : undefined;
        const saveUri = await vscode.window.showSaveDialog({
            defaultUri,
            filters: this.getFilters(format),
            title: `Export Impact Report as ${format.toUpperCase()}`
        });
        if (!saveUri) {
            return;
        }
        const content = this.generateReport(data, format);
        fs.writeFileSync(saveUri.fsPath, content, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
        const action = await vscode.window.showInformationMessage(`Report exported: ${path.basename(saveUri.fsPath)}`, 'Open Report');
        if (action === 'Open Report') {
            if (format === 'html') {
                vscode.env.openExternal(saveUri);
            }
            else {
                vscode.window.showTextDocument(await vscode.workspace.openTextDocument(saveUri));
            }
        }
    }
    async generateAndCopyPRDescription(data) {
        const md = this.generateMarkdownReport(data);
        await vscode.env.clipboard.writeText(md);
        return md;
    }
    generateReport(data, format) {
        switch (format) {
            case 'html': return this.generateHtmlReport(data);
            case 'markdown': return this.generateMarkdownReport(data);
            case 'json': return this.generateJsonReport(data);
        }
    }
    generateJsonReport(data) {
        const report = {
            metadata: {
                projectName: data.projectName,
                generatedAt: data.generatedAt,
                format: 'dependency-impact-report-v1'
            },
            summary: {
                totalImpacts: data.impacts.length,
                errors: data.impacts.filter(i => i.severity === 'error').length,
                warnings: data.impacts.filter(i => i.severity === 'warning').length,
                impactedFiles: new Set(data.impacts.flatMap(i => i.impactedFiles.map(f => f.filePath))).size,
                vulnerabilities: data.auditResult?.totalCount || 0,
                unusedSymbols: data.unusedSymbols?.length || 0,
                circularDeps: data.circularDeps?.length || 0
            },
            impacts: data.impacts.map(i => ({
                symbol: i.symbol.name,
                kind: i.symbol.kind,
                changeType: i.changeType,
                severity: i.severity,
                message: i.message,
                suggestion: i.suggestion,
                impactedFiles: i.impactedFiles.map(f => ({
                    file: f.filePath,
                    line: f.line,
                    context: f.context,
                    reason: f.reason
                }))
            })),
            vulnerabilities: data.auditResult?.vulnerabilities || [],
            unusedSymbols: (data.unusedSymbols || []).map(u => ({
                name: u.symbol.name,
                kind: u.symbol.kind,
                file: u.symbol.filePath,
                line: u.symbol.line,
                exported: u.isExported,
                reason: u.reason
            })),
            circularDependencies: data.circularDeps || []
        };
        return JSON.stringify(report, null, 2);
    }
    generateMarkdownReport(data) {
        const meaningful = data.impacts.filter(i => i.impactedFiles.length > 0);
        const errors = meaningful.filter(i => i.severity === 'error');
        const warnings = meaningful.filter(i => i.severity === 'warning');
        const totalFiles = new Set(meaningful.flatMap(i => i.impactedFiles.map(f => f.filePath))).size;
        let md = `# Dependency Impact Report: ${data.projectName}\n\n`;
        md += `> Generated: ${data.generatedAt}\n\n`;
        md += `## Summary\n\n`;
        md += `| Metric | Count |\n|--------|-------|\n`;
        md += `| Breaking changes (errors) | ${errors.length} |\n`;
        md += `| Signature changes (warnings) | ${warnings.length} |\n`;
        md += `| Files at risk | ${totalFiles} |\n`;
        if (data.auditResult) {
            md += `| Security vulnerabilities | ${data.auditResult.totalCount} |\n`;
        }
        if (data.unusedSymbols) {
            md += `| Unused symbols | ${data.unusedSymbols.length} |\n`;
        }
        if (data.circularDeps) {
            md += `| Circular dependencies | ${data.circularDeps.length} |\n`;
        }
        md += '\n';
        if (meaningful.length > 0) {
            md += `## What Changed\n\n`;
            for (const impact of meaningful) {
                const icon = impact.severity === 'error' ? '🔴' : impact.severity === 'warning' ? '🟡' : '🔵';
                md += `### ${icon} ${impact.changeType.toUpperCase()}: \`${impact.symbol.name}\` (${impact.symbol.kind})\n\n`;
                if (impact.symbol.signature) {
                    md += `**Signature:** \`${impact.symbol.signature}\`\n\n`;
                }
                md += `**Message:** ${impact.message}\n\n`;
                if (impact.impactedFiles.length > 0) {
                    md += `**Impacted files (${impact.impactedFiles.length}):**\n`;
                    for (const f of impact.impactedFiles.slice(0, 10)) {
                        const shortPath = f.filePath.split('/').slice(-2).join('/');
                        const lineRef = f.line !== undefined ? `:${f.line + 1}` : '';
                        md += `- \`${shortPath}${lineRef}\` — ${f.reason}\n`;
                    }
                    md += '\n';
                }
                md += `> **Suggestion:** ${impact.suggestion}\n\n`;
                md += '---\n\n';
            }
        }
        if (data.auditResult && data.auditResult.vulnerabilities.length > 0) {
            md += `## Security Vulnerabilities (${data.auditResult.auditTool})\n\n`;
            md += `| Package | Severity | Title | Fix |\n|---------|----------|-------|-----|\n`;
            for (const v of data.auditResult.vulnerabilities) {
                md += `| ${v.packageName} | ${v.severity.toUpperCase()} | ${v.title} | ${v.fixedIn || 'No fix yet'} |\n`;
            }
            md += '\n';
        }
        if (data.unusedSymbols && data.unusedSymbols.length > 0) {
            md += `## Unused Symbols (Dead Code)\n\n`;
            for (const u of data.unusedSymbols) {
                const relPath = u.symbol.filePath.split('/').slice(-2).join('/');
                md += `- \`${u.symbol.kind}\` **${u.symbol.name}** in \`${relPath}:${u.symbol.line + 1}\`\n`;
                md += `  > ${u.reason}\n\n`;
            }
        }
        if (data.circularDeps && data.circularDeps.length > 0) {
            md += `## Circular Dependencies\n\n`;
            for (const c of data.circularDeps) {
                md += `- ⚠️ ${c.description}\n`;
            }
            md += '\n';
        }
        md += `## Testing Checklist\n\n`;
        md += `- [ ] Run unit tests for all impacted files\n`;
        md += `- [ ] Run integration tests\n`;
        if (errors.length > 0) {
            md += `- [ ] Fix ${errors.length} breaking change(s) before merging\n`;
        }
        if (data.auditResult && data.auditResult.criticalCount > 0) {
            md += `- [ ] Address ${data.auditResult.criticalCount} critical security vulnerability(ies)\n`;
        }
        md += `- [ ] Review signature changes with API consumers\n`;
        return md;
    }
    generateHtmlReport(data) {
        const mdContent = this.generateMarkdownReport(data);
        // Simple HTML wrapping of markdown content
        const meaningful = data.impacts.filter(i => i.impactedFiles.length > 0);
        const errors = meaningful.filter(i => i.severity === 'error').length;
        const warnings = meaningful.filter(i => i.severity === 'warning').length;
        // nosemgrep: html-in-template-string
        const auditCard = data.auditResult ? `<div class="stat-card"><div class="number" style="color:${data.auditResult.criticalCount > 0 ? '#b91c1c' : '#111827'}">${data.auditResult.totalCount}</div><div class="label">Vulnerabilities</div></div>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const unusedCard = data.unusedSymbols ? `<div class="stat-card"><div class="number">${data.unusedSymbols.length}</div><div class="label">Unused Symbols</div></div>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const circularCard = data.circularDeps ? `<div class="stat-card"><div class="number" style="color:${data.circularDeps.length > 0 ? '#f59e0b' : '#111827'}">${data.circularDeps.length}</div><div class="label">Circular Deps</div></div>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const impactCards = meaningful.map(impact => {
            const cls = impact.severity === 'error' ? 'error' : impact.severity === 'warning' ? 'warning' : 'info';
            const icon = impact.severity === 'error' ? '🔴' : impact.severity === 'warning' ? '🟡' : '🔵';
            // nosemgrep: html-in-template-string
            const signatureLine = impact.symbol.signature ? `<p><strong>Signature:</strong> <code>${this.esc(impact.symbol.signature)}</code></p>` : ''; // nosemgrep: html-in-template-string
            // nosemgrep: html-in-template-string
            const fileItems = impact.impactedFiles.slice(0, 10).map(f => {
                const shortPath = f.filePath.split('/').slice(-2).join('/');
                const lineRef = f.line !== undefined ? `:${f.line + 1}` : '';
                return `<li><code>${this.esc(shortPath)}${lineRef}</code> — ${this.esc(f.reason)}</li>`; // nosemgrep: html-in-template-string
            }).join('');
            // nosemgrep: html-in-template-string
            const filesSection = impact.impactedFiles.length > 0 ? `
  <p><strong>Impacted files (${impact.impactedFiles.length}):</strong></p>
  <ul>
    ${fileItems}
  </ul>` : ''; // nosemgrep: html-in-template-string
            // nosemgrep: html-in-template-string
            return `<div class="card ${cls}">
  <h3>${icon} ${impact.changeType.toUpperCase()}: <code>${this.esc(impact.symbol.name)}</code> <small>(${impact.symbol.kind})</small></h3>
  ${signatureLine}
  <p>${this.esc(impact.message)}</p>
  ${filesSection}
  <blockquote><strong>Suggestion:</strong> ${this.esc(impact.suggestion).replace(/\n/g, '<br>')}</blockquote>
</div>`; // nosemgrep: html-in-template-string
        }).join('');
        // nosemgrep: html-in-template-string
        const changedSection = meaningful.length > 0 ? `
<h2>What Changed</h2>
${impactCards}` : '<p>No breaking changes detected.</p>'; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const vulnRows = data.auditResult ? data.auditResult.vulnerabilities.map(v => {
            // nosemgrep: html-in-template-string
            const fixCell = v.fixedIn ? `<code>${this.esc(v.fixedIn)}</code>` : 'None available'; // nosemgrep: html-in-template-string
            // nosemgrep: html-in-template-string
            return `<tr>
      <td><code>${this.esc(v.packageName)}</code></td>
      <td><span class="badge ${v.severity}">${v.severity.toUpperCase()}</span></td>
      <td>${this.esc(v.title)}</td>
      <td>${fixCell}</td>
    </tr>`; // nosemgrep: html-in-template-string
        }).join('') : '';
        // nosemgrep: html-in-template-string
        const vulnSection = data.auditResult && data.auditResult.vulnerabilities.length > 0 ? `
<h2>Security Vulnerabilities (${this.esc(data.auditResult.auditTool)})</h2>
<table>
  <tr><th>Package</th><th>Severity</th><th>Title</th><th>Fix Available</th></tr>
  ${vulnRows}
</table>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const unusedItems = data.unusedSymbols ? data.unusedSymbols.map(u => {
            const relPath = u.symbol.filePath.split('/').slice(-2).join('/');
            return `<li><code>${u.symbol.kind}</code> <strong>${this.esc(u.symbol.name)}</strong> in <code>${this.esc(relPath)}:${u.symbol.line + 1}</code> — ${this.esc(u.reason)}</li>`; // nosemgrep: html-in-template-string
        }).join('') : '';
        // nosemgrep: html-in-template-string
        const unusedSection = data.unusedSymbols && data.unusedSymbols.length > 0 ? `
<h2>Unused Symbols (Dead Code)</h2>
<ul>
  ${unusedItems}
</ul>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const circularItems = data.circularDeps ? data.circularDeps.map(c => `<li>${this.esc(c.description)}</li>`).join('') : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const circularSection = data.circularDeps && data.circularDeps.length > 0 ? `
<h2>Circular Dependencies</h2>
<ul>
  ${circularItems}
</ul>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const checklistErrors = errors > 0 ? `<li>Fix ${errors} breaking change(s) before merging</li>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        const checklistVulns = data.auditResult && data.auditResult.criticalCount > 0 ? `<li>Address ${data.auditResult.criticalCount} critical security vulnerability(ies)</li>` : ''; // nosemgrep: html-in-template-string
        // nosemgrep: html-in-template-string
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Impact Report — ${this.esc(data.projectName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 960px; margin: 0 auto; padding: 24px; color: #1f2937; line-height: 1.6; }
  h1 { color: #111827; border-bottom: 2px solid #e5e7eb; padding-bottom: 12px; }
  h2 { color: #374151; margin-top: 32px; }
  h3 { color: #4b5563; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; }
  th, td { border: 1px solid #e5e7eb; padding: 8px 12px; text-align: left; }
  th { background: #f9fafb; font-weight: 600; }
  .card { border-left: 4px solid #6b7280; background: #f9fafb; padding: 12px 16px; border-radius: 0 6px 6px 0; margin: 12px 0; }
  .card.error { border-color: #ef4444; background: #fef2f2; }
  .card.warning { border-color: #f59e0b; background: #fffbeb; }
  .card.info { border-color: #3b82f6; background: #eff6ff; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 0.75em; font-weight: 700; }
  .badge.critical { background: #fee2e2; color: #b91c1c; }
  .badge.high { background: #fef3c7; color: #b45309; }
  .badge.moderate { background: #dbeafe; color: #1d4ed8; }
  .badge.low { background: #f0fdf4; color: #15803d; }
  code { background: #f3f4f6; padding: 1px 6px; border-radius: 3px; font-family: 'SF Mono', 'Fira Code', monospace; font-size: 0.88em; }
  .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin: 16px 0; }
  .stat-card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; text-align: center; }
  .stat-card .number { font-size: 2em; font-weight: 700; color: #111827; }
  .stat-card .label { font-size: 0.8em; color: #6b7280; margin-top: 4px; }
  blockquote { border-left: 3px solid #d1d5db; margin: 8px 0; padding-left: 12px; color: #6b7280; font-style: italic; }
  hr { border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0; }
  .timestamp { color: #9ca3af; font-size: 0.85em; }
  ul { padding-left: 20px; }
  li { margin: 4px 0; }
  .checklist li { list-style: none; padding-left: 4px; }
  .checklist li::before { content: '☐ '; }
</style>
</head>
<body>
<h1>Dependency Impact Report</h1>
<p class="timestamp">Project: <strong>${this.esc(data.projectName)}</strong> &nbsp;|&nbsp; Generated: ${this.esc(data.generatedAt)}</p>

<h2>Summary</h2>
<div class="summary-grid">
  <div class="stat-card"><div class="number" style="color:#ef4444">${errors}</div><div class="label">Breaking Changes</div></div>
  <div class="stat-card"><div class="number" style="color:#f59e0b">${warnings}</div><div class="label">Signature Changes</div></div>
  <div class="stat-card"><div class="number">${new Set(meaningful.flatMap(i => i.impactedFiles.map(f => f.filePath))).size}</div><div class="label">Files at Risk</div></div>
  ${auditCard}
  ${unusedCard}
  ${circularCard}
</div>

${changedSection}

${vulnSection}

${unusedSection}

${circularSection}

<h2>Testing Checklist</h2>
<ul class="checklist">
  <li>Run unit tests for all impacted files</li>
  <li>Run integration tests</li>
  ${checklistErrors}
  ${checklistVulns}
  <li>Review signature changes with API consumers</li>
</ul>

</body>
</html>`;
    }
    getFileName(project, format) {
        const date = new Date().toISOString().slice(0, 10);
        const safe = project.replace(/[^a-zA-Z0-9_-]/g, '-');
        return `impact-report-${safe}-${date}.${format === 'markdown' ? 'md' : format}`;
    }
    getFilters(format) {
        switch (format) {
            case 'html': return { 'HTML Report': ['html'] };
            case 'markdown': return { 'Markdown Report': ['md'] };
            case 'json': return { 'JSON Report': ['json'] };
        }
    }
    esc(s) {
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
}
exports.ReportExportProvider = ReportExportProvider;
//# sourceMappingURL=reportExportProvider.js.map