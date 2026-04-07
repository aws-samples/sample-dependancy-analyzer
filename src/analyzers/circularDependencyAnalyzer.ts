import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { safeTryPath } from '../utils/pathValidator';

export interface CircularDependencyChain {
  chain: string[]; // file paths forming the cycle
  severity: 'error' | 'warning';
  description: string;
}

export class CircularDependencyAnalyzer {
  private importGraph = new Map<string, Set<string>>();
  private readonly excludePatterns: string[];

  constructor() {
    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    this.excludePatterns = cfg.get<string[]>('excludePatterns', [
      '**/node_modules/**', '**/.venv/**', '**/dist/**', '**/build/**', '**/__pycache__/**'
    ]);
  }

  async analyze(workspaceRoot: string, languageId: string): Promise<CircularDependencyChain[]> {
    this.importGraph.clear();

    const glob = this.getFileGlob(languageId);
    const files = await vscode.workspace.findFiles(
      glob,
      `{${this.excludePatterns.join(',')}}`
    );

    // Build import graph
    for (const fileUri of files) {
      try {
        const content = fs.readFileSync(fileUri.fsPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
        const imports = this.extractLocalImports(content, fileUri.fsPath, workspaceRoot, languageId);
        this.importGraph.set(fileUri.fsPath, new Set(imports));
      } catch {
        // ignore unreadable files
      }
    }

    return this.detectCycles();
  }

  private detectCycles(): CircularDependencyChain[] {
    const visited = new Set<string>();
    const inStack = new Set<string>();
    const cycles: CircularDependencyChain[] = [];
    const seenCycles = new Set<string>();

    const dfs = (node: string, stack: string[]) => {
      if (inStack.has(node)) {
        // Found a cycle — extract it
        const cycleStart = stack.indexOf(node);
        const chain = [...stack.slice(cycleStart), node];
        const key = chain.map(f => path.basename(f)).sort().join('->');
        if (!seenCycles.has(key)) {
          seenCycles.add(key);
          cycles.push({
            chain,
            severity: 'warning',
            description: `Circular dependency: ${chain.map(f => path.basename(f)).join(' → ')}`
          });
        }
        return;
      }
      if (visited.has(node)) { return; }

      visited.add(node);
      inStack.add(node);
      stack.push(node);

      for (const dep of this.importGraph.get(node) || []) {
        dfs(dep, stack);
      }

      stack.pop();
      inStack.delete(node);
    };

    for (const node of this.importGraph.keys()) {
      if (!visited.has(node)) {
        dfs(node, []);
      }
    }

    // Mark tight cycles (length 2) as errors — direct mutual imports
    for (const cycle of cycles) {
      if (cycle.chain.length <= 3) {
        cycle.severity = 'error';
      }
    }

    return cycles;
  }

  private extractLocalImports(
    content: string,
    filePath: string,
    workspaceRoot: string,
    languageId: string
  ): string[] {
    const imports: string[] = [];
    const dir = path.dirname(filePath);

    switch (languageId) {
      case 'python':
        return this.extractPythonLocalImports(content, dir, workspaceRoot);
      case 'java':
        return []; // Java packages aren't file-relative
      default:
        return this.extractJsLocalImports(content, dir);
    }
  }

  private extractJsLocalImports(content: string, dir: string): string[] {
    const imports: string[] = [];
    const patterns = [
      /import\s+(?:[\w*{}\s,]+\s+from\s+)?['"](\.\.?\/[^'"]+)['"]/g,
      /require\s*\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g
    ];

    for (const pattern of patterns) {
      let m: RegExpExecArray | null;
      while ((m = pattern.exec(content)) !== null) {
        const resolved = this.resolveImport(m[1], dir);
        if (resolved) { imports.push(resolved); }
      }
    }
    return imports;
  }

  private extractPythonLocalImports(content: string, dir: string, workspaceRoot: string): string[] {
    const imports: string[] = [];
    // from . import x  or  from .module import x
    const relImports = content.matchAll(/^from\s+(\.+\w*)\s+import/gm);
    for (const m of relImports) {
      const relPart = m[1];
      const levels = (relPart.match(/\./g) || []).length;
      const modulePart = relPart.replace(/^\.+/, '');
      let base = dir;
      for (let i = 1; i < levels; i++) {
        base = path.dirname(base);
      }
      if (modulePart) {
        const resolved = safeTryPath(workspaceRoot, path.relative(workspaceRoot, base), modulePart.replace(/\./g, path.sep) + '.py'); // nosemgrep: path-join-resolve-traversal
        if (resolved && fs.existsSync(resolved)) { imports.push(resolved); } // nosemgrep: detect-non-literal-fs-filename
      }
    }
    return imports;
  }

  private resolveImport(importPath: string, fromDir: string): string | null {
    const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rb'];
    const resolved = path.resolve(fromDir, importPath); // nosemgrep: path-join-resolve-traversal

    // Try exact path
    if (fs.existsSync(resolved)) { return resolved; } // nosemgrep: detect-non-literal-fs-filename

    // Try with extensions
    for (const ext of extensions) {
      const withExt = resolved + ext;
      if (fs.existsSync(withExt)) { return withExt; } // nosemgrep: detect-non-literal-fs-filename
    }

    // Try index files
    for (const ext of extensions) {
      const indexPath = safeTryPath(resolved, 'index' + ext);
      if (indexPath && fs.existsSync(indexPath)) { return indexPath; } // nosemgrep: detect-non-literal-fs-filename
    }

    return null;
  }

  private getFileGlob(languageId: string): string {
    switch (languageId) {
      case 'python': return '**/*.py';
      case 'java': return '**/*.java';
      default: return '**/*.{ts,tsx,js,jsx,mjs,cjs}';
    }
  }
}
