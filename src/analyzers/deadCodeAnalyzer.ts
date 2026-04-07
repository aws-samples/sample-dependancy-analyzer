import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { SymbolDefinition } from './symbolAnalyzer';

export interface UnusedSymbol {
  symbol: SymbolDefinition;
  reason: string;
  isExported: boolean;
}

export class DeadCodeAnalyzer {
  private readonly excludePatterns: string[];

  constructor() {
    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    this.excludePatterns = cfg.get<string[]>('excludePatterns', [
      '**/node_modules/**', '**/.venv/**', '**/dist/**', '**/build/**', '**/__pycache__/**'
    ]);
  }

  async analyzeFile(
    document: vscode.TextDocument,
    symbols: SymbolDefinition[]
  ): Promise<UnusedSymbol[]> {
    if (symbols.length === 0) { return []; }

    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    if (!cfg.get<boolean>('enableDeadCodeDetection', true)) { return []; }

    const fileGlob = this.getFileGlob(document.languageId);
    const files = await vscode.workspace.findFiles(
      fileGlob,
      `{${this.excludePatterns.join(',')}}`
    );

    // Build a text corpus of all files except the current one
    const corpusTexts: string[] = [];
    for (const fileUri of files) {
      if (fileUri.fsPath === document.uri.fsPath) { continue; }
      try {
        corpusTexts.push(fs.readFileSync(fileUri.fsPath, 'utf-8')); // nosemgrep: detect-non-literal-fs-filename
      } catch {
        // ignore
      }
    }
    const corpus = corpusTexts.join('\n');

    const unused: UnusedSymbol[] = [];

    for (const symbol of symbols) {
      if (this.shouldSkipSymbol(symbol, document)) { continue; }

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

  private shouldSkipSymbol(symbol: SymbolDefinition, document: vscode.TextDocument): boolean {
    // Skip constructors, main, __init__, etc.
    const skipNames = new Set([
      '__init__', '__str__', '__repr__', '__eq__', '__hash__',
      'constructor', 'main', 'activate', 'deactivate',
      'toString', 'hashCode', 'equals', 'compareTo',
      'setUp', 'tearDown', 'beforeEach', 'afterEach',
      'describe', 'it', 'test', 'expect'
    ]);
    if (skipNames.has(symbol.name)) { return true; }

    // Skip dunder/magic methods (Python)
    if (document.languageId === 'python' && symbol.name.startsWith('__') && symbol.name.endsWith('__')) {
      return true;
    }

    // Skip very short names (likely loop vars etc.)
    if (symbol.name.length <= 1) { return true; }

    return false;
  }

  private isSymbolExported(symbol: SymbolDefinition, fileContent: string): boolean {
    const lines = fileContent.split('\n');
    const line = lines[symbol.line] || '';
    return line.includes('export ') || line.includes('public ');
  }

  private countUsagesInCorpus(name: string, corpus: string, languageId: string): number {
    const patterns = this.buildUsagePatterns(name, languageId);
    let count = 0;
    for (const pattern of patterns) {
      const matches = corpus.match(new RegExp(pattern.source, 'gm')); // nosemgrep: detect-non-literal-regexp
      if (matches) { count += matches.length; }
    }
    return count;
  }

  private countUsagesInFile(name: string, content: string, definitionLine: number, languageId: string): number {
    const lines = content.split('\n');
    const patterns = this.buildUsagePatterns(name, languageId);
    let count = 0;
    for (let i = 0; i < lines.length; i++) {
      if (i === definitionLine) { continue; }
      for (const p of patterns) {
        if (p.test(lines[i])) { count++; break; }
        p.lastIndex = 0;
      }
    }
    return count;
  }

  private buildUsagePatterns(name: string, languageId: string): RegExp[] {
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

  private getFileGlob(languageId: string): string {
    switch (languageId) {
      case 'python': return '**/*.py';
      case 'java': return '**/*.java';
      default: return '**/*.{ts,tsx,js,jsx}';
    }
  }
}
