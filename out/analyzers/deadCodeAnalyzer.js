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
exports.DeadCodeAnalyzer = void 0;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
class DeadCodeAnalyzer {
    constructor() {
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        this.excludePatterns = cfg.get('excludePatterns', [
            '**/node_modules/**', '**/.venv/**', '**/dist/**', '**/build/**', '**/__pycache__/**'
        ]);
    }
    async analyzeFile(document, symbols) {
        if (symbols.length === 0) {
            return [];
        }
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        if (!cfg.get('enableDeadCodeDetection', true)) {
            return [];
        }
        const fileGlob = this.getFileGlob(document.languageId);
        const files = await vscode.workspace.findFiles(fileGlob, `{${this.excludePatterns.join(',')}}`);
        // Build a text corpus of all files except the current one
        const corpusTexts = [];
        for (const fileUri of files) {
            if (fileUri.fsPath === document.uri.fsPath) {
                continue;
            }
            try {
                corpusTexts.push(fs.readFileSync(fileUri.fsPath, 'utf-8')); // nosemgrep: detect-non-literal-fs-filename
            }
            catch {
                // ignore
            }
        }
        const corpus = corpusTexts.join('\n');
        const unused = [];
        for (const symbol of symbols) {
            if (this.shouldSkipSymbol(symbol, document)) {
                continue;
            }
            const isExported = this.isSymbolExported(symbol, document.getText());
            const usageCount = this.countUsagesInCorpus(symbol.name, corpus, document.languageId);
            if (usageCount === 0) {
                // Also check within the same file (e.g., recursive calls)
                const inFileCount = this.countUsagesInFile(symbol.name, document.getText(), symbol.line, document.languageId);
                if (inFileCount === 0) {
                    unused.push({
                        symbol,
                        reason: isExported
                            ? `Exported ${symbol.kind} '${symbol.name}' has no usages in the workspace`
                            : `Private ${symbol.kind} '${symbol.name}' is never called`,
                        isExported
                    });
                }
            }
        }
        return unused;
    }
    shouldSkipSymbol(symbol, document) {
        // Skip constructors, main, __init__, etc.
        const skipNames = new Set([
            '__init__', '__str__', '__repr__', '__eq__', '__hash__',
            'constructor', 'main', 'activate', 'deactivate',
            'toString', 'hashCode', 'equals', 'compareTo',
            'setUp', 'tearDown', 'beforeEach', 'afterEach',
            'describe', 'it', 'test', 'expect'
        ]);
        if (skipNames.has(symbol.name)) {
            return true;
        }
        // Skip dunder/magic methods (Python)
        if (document.languageId === 'python' && symbol.name.startsWith('__') && symbol.name.endsWith('__')) {
            return true;
        }
        // Skip very short names (likely loop vars etc.)
        if (symbol.name.length <= 1) {
            return true;
        }
        return false;
    }
    isSymbolExported(symbol, fileContent) {
        const lines = fileContent.split('\n');
        const line = lines[symbol.line] || '';
        return line.includes('export ') || line.includes('public ');
    }
    countUsagesInCorpus(name, corpus, languageId) {
        const patterns = this.buildUsagePatterns(name, languageId);
        let count = 0;
        for (const pattern of patterns) {
            const matches = corpus.match(new RegExp(pattern.source, 'gm')); // nosemgrep: detect-non-literal-regexp
            if (matches) {
                count += matches.length;
            }
        }
        return count;
    }
    countUsagesInFile(name, content, definitionLine, languageId) {
        const lines = content.split('\n');
        const patterns = this.buildUsagePatterns(name, languageId);
        let count = 0;
        for (let i = 0; i < lines.length; i++) {
            if (i === definitionLine) {
                continue;
            }
            for (const p of patterns) {
                if (p.test(lines[i])) {
                    count++;
                    break;
                }
                p.lastIndex = 0;
            }
        }
        return count;
    }
    buildUsagePatterns(name, languageId) {
        // Symbol names are identifier-shaped strings; escaped to neutralize any regex special chars
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        switch (languageId) {
            case 'python':
                return [new RegExp(`\\b${escaped}\\s*\\(`), new RegExp(`\\b${escaped}\\b`)]; // nosemgrep: detect-non-literal-regexp
            case 'java':
                return [new RegExp(`\\b${escaped}\\s*\\(`), new RegExp(`new\\s+${escaped}`)]; // nosemgrep: detect-non-literal-regexp
            default:
                return [
                    new RegExp(`\\b${escaped}\\s*\\(`), // nosemgrep: detect-non-literal-regexp
                    new RegExp(`\\b${escaped}\\b`), // nosemgrep: detect-non-literal-regexp
                    new RegExp(`new\\s+${escaped}`) // nosemgrep: detect-non-literal-regexp
                ];
        }
    }
    getFileGlob(languageId) {
        switch (languageId) {
            case 'python': return '**/*.py';
            case 'java': return '**/*.java';
            default: return '**/*.{ts,tsx,js,jsx}';
        }
    }
}
exports.DeadCodeAnalyzer = DeadCodeAnalyzer;
//# sourceMappingURL=deadCodeAnalyzer.js.map