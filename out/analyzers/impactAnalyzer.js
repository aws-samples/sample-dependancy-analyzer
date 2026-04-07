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
exports.ImpactAnalyzer = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
class ImpactAnalyzer {
    constructor() {
        const config = vscode.workspace.getConfiguration('dependencyImpact');
        this.excludePatterns = config.get('excludePatterns', [
            '**/node_modules/**', '**/.venv/**', '**/dist/**', '**/build/**', '**/__pycache__/**'
        ]);
    }
    async analyzeChanges(changes, document, dependencyTree) {
        const results = [];
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        const enableTransitive = cfg.get('enableTransitiveAnalysis', true);
        const maxTransitiveDepth = cfg.get('maxTransitiveDepth', 2);
        for (const change of changes) {
            if (change.changeType === 'added') {
                results.push({
                    symbol: change.symbol,
                    changeType: 'added',
                    impactedFiles: [],
                    severity: 'info',
                    message: `New ${change.symbol.kind} '${change.symbol.name}' added`,
                    suggestion: `Ensure '${change.symbol.name}' is properly exported/documented if it is part of the public API.`
                });
                continue;
            }
            // Direct usages
            const usages = await this.findUsages(change.symbol.name, document.uri.fsPath, document.languageId);
            // Transitive analysis
            let transitiveChain;
            if (enableTransitive && usages.length > 0) {
                transitiveChain = await this.findTransitiveImpact(usages, change.symbol.name, document.languageId, maxTransitiveDepth);
            }
            if (change.changeType === 'removed') {
                results.push({
                    symbol: change.symbol,
                    changeType: 'removed',
                    impactedFiles: usages,
                    severity: usages.length > 0 ? 'error' : 'warning',
                    message: `${change.symbol.kind} '${change.symbol.name}' was removed`,
                    suggestion: usages.length > 0
                        ? `${usages.length} file(s) reference '${change.symbol.name}'. Update or remove those references before deleting.`
                        : `Verify '${change.symbol.name}' is not used by external consumers.`,
                    transitiveChain
                });
            }
            else if (change.changeType === 'modified') {
                const signatureChanged = change.oldSignature !== change.newSignature;
                results.push({
                    symbol: change.symbol,
                    changeType: 'modified',
                    impactedFiles: usages,
                    severity: signatureChanged && usages.length > 0 ? 'warning' : 'info',
                    message: signatureChanged
                        ? `Signature of ${change.symbol.kind} '${change.symbol.name}' changed`
                        : `${change.symbol.kind} '${change.symbol.name}' was modified`,
                    suggestion: usages.length > 0
                        ? `${usages.length} file(s) call '${change.symbol.name}'. Review the signature change:\n  Before: ${change.oldSignature}\n  After:  ${change.newSignature}`
                        : `No direct usages found in workspace. Verify external callers if this is a public API.`,
                    transitiveChain
                });
            }
        }
        return results;
    }
    /**
     * Find transitive callers: files that call callers of the changed symbol.
     * Returns a deduplicated list of file paths at risk.
     */
    async findTransitiveImpact(directUsages, symbolName, languageId, maxDepth) {
        const chain = new Set();
        const queue = [...directUsages.map(u => u.filePath)];
        const visited = new Set([symbolName]);
        for (let depth = 0; depth < maxDepth && queue.length > 0; depth++) {
            const currentBatch = [...queue];
            queue.length = 0;
            for (const filePath of currentBatch) {
                if (visited.has(filePath)) {
                    continue;
                }
                visited.add(filePath);
                // Extract exported symbols from this file
                const exportedSymbols = this.extractExportedNames(filePath, languageId);
                for (const exported of exportedSymbols) {
                    if (visited.has(exported)) {
                        continue;
                    }
                    const usages = await this.findUsages(exported, filePath, languageId);
                    for (const u of usages) {
                        if (!visited.has(u.filePath)) {
                            chain.add(u.filePath);
                            queue.push(u.filePath);
                        }
                    }
                }
            }
        }
        return [...chain];
    }
    extractExportedNames(filePath, languageId) {
        const names = [];
        try {
            const content = fs.readFileSync(filePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            const lines = content.split('\n');
            for (const line of lines) {
                let m;
                switch (languageId) {
                    case 'python':
                        m = line.match(/^(?:def|class)\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
                        if (m && !m[1].startsWith('_')) {
                            names.push(m[1]);
                        }
                        break;
                    case 'java':
                        m = line.match(/public\s+(?:static\s+)?(?:class|interface|enum|\w+)\s+([A-Za-z_][A-Za-z0-9_]*)/);
                        if (m) {
                            names.push(m[1]);
                        }
                        break;
                    default:
                        m = line.match(/^export\s+(?:(?:async|default)\s+)?(?:function|class|const|let|var)\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
                        if (m) {
                            names.push(m[1]);
                        }
                }
            }
        }
        catch {
            // ignore
        }
        return names;
    }
    async findUsages(symbolName, excludeFile, languageId) {
        const config = vscode.workspace.getConfiguration('dependencyImpact');
        const maxDepth = config.get('maxSearchDepth', 3);
        const patterns = this.buildSearchPatterns(symbolName, languageId);
        const usages = [];
        const seen = new Set();
        try {
            const results = await vscode.workspace.findFiles(this.getFileGlob(languageId), `{${this.excludePatterns.join(',')}}`);
            for (const fileUri of results) {
                if (fileUri.fsPath === excludeFile) {
                    continue;
                }
                const doc = await vscode.workspace.openTextDocument(fileUri);
                const text = doc.getText();
                const lines = text.split('\n');
                for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
                    for (const pattern of patterns) {
                        if (pattern.test(lines[lineIdx])) {
                            const key = `${fileUri.fsPath}:${lineIdx}`;
                            if (!seen.has(key)) {
                                seen.add(key);
                                usages.push({
                                    filePath: fileUri.fsPath,
                                    line: lineIdx,
                                    context: lines[lineIdx].trim(),
                                    reason: `References '${symbolName}'`
                                });
                            }
                        }
                        pattern.lastIndex = 0;
                    }
                }
                if (usages.length >= maxDepth * 10) {
                    break;
                }
            }
        }
        catch {
            // Ignore search errors
        }
        return usages;
    }
    buildSearchPatterns(symbolName, languageId) {
        // Symbol names are identifier-shaped strings; escaped to neutralize any regex special chars
        const escaped = symbolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const patterns = [];
        // nosemgrep: detect-non-literal-regexp — escaped symbol names are safe for RegExp construction
        switch (languageId) {
            case 'python':
                patterns.push(new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\bimport\\s+${escaped}\\b`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\.${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\bfrom\\s+\\S+\\s+import\\s+(?:[\\w,\\s]*\\b${escaped}\\b)`) // nosemgrep: detect-non-literal-regexp
                );
                break;
            case 'java':
                patterns.push(new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`new\\s+${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\bextends\\s+${escaped}\\b`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\bimplements\\s+(?:[\\w,\\s]*\\b${escaped}\\b)`) // nosemgrep: detect-non-literal-regexp
                );
                break;
            case 'go':
                patterns.push(new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\.${escaped}\\s*\\(`) // nosemgrep: detect-non-literal-regexp
                );
                break;
            case 'rust':
                patterns.push(new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`use\\s+.*::${escaped}`) // nosemgrep: detect-non-literal-regexp
                );
                break;
            case 'csharp':
                patterns.push(new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`new\\s+${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`:\\s*${escaped}\\b`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\boverride\\s+\\S+\\s+${escaped}`) // nosemgrep: detect-non-literal-regexp
                );
                break;
            case 'ruby':
                patterns.push(new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\.${escaped}\\b`) // nosemgrep: detect-non-literal-regexp
                );
                break;
            default: // javascript/typescript
                patterns.push(new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\bimport\\s+.*\\b${escaped}\\b`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\bnew\\s+${escaped}\\b`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`\\.${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`:\\s*${escaped}\\b`), // nosemgrep: detect-non-literal-regexp
                new RegExp(`extends\\s+${escaped}\\b`) // nosemgrep: detect-non-literal-regexp
                );
        }
        return patterns;
    }
    getFileGlob(languageId) {
        switch (languageId) {
            case 'python': return '**/*.py';
            case 'java': return '**/*.java';
            case 'go': return '**/*.go';
            case 'rust': return '**/*.rs';
            case 'csharp': return '**/*.cs';
            case 'ruby': return '**/*.rb';
            default: return '**/*.{js,ts,jsx,tsx,mjs,cjs}';
        }
    }
    async analyzeDependencyFileChange(document, dependencyTree) {
        const results = [];
        const basename = path.basename(document.uri.fsPath);
        results.push({
            symbol: {
                name: basename,
                kind: 'variable',
                line: 0,
                signature: basename,
                filePath: document.uri.fsPath
            },
            changeType: 'modified',
            impactedFiles: [],
            severity: 'info',
            message: `Dependency manifest '${basename}' was modified`,
            suggestion: [
                `Project has ${dependencyTree.dependencies.length} runtime and ${dependencyTree.devDependencies.length} dev dependencies.`,
                `Run your package manager (${this.getInstallCommand(dependencyTree.projectType)}) to sync dependencies.`,
                `Check for breaking changes in updated packages (e.g., CHANGELOG, release notes).`,
                `Verify environment-specific configs (CI/CD, Docker) also reflect dependency changes.`
            ].join('\n')
        });
        return results;
    }
    getInstallCommand(projectType) {
        switch (projectType) {
            case 'python': return 'pip install -r requirements.txt';
            case 'java': return 'mvn install / gradle build';
            case 'nodejs': return 'npm install / yarn / pnpm install';
            case 'go': return 'go mod tidy';
            case 'rust': return 'cargo build';
            case 'csharp': return 'dotnet restore';
            case 'ruby': return 'bundle install';
            default: return 'your package manager';
        }
    }
}
exports.ImpactAnalyzer = ImpactAnalyzer;
//# sourceMappingURL=impactAnalyzer.js.map