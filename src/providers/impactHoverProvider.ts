import * as vscode from 'vscode';
import { ImpactResult } from '../analyzers/impactAnalyzer';
import { DependencyTree, Dependency } from '../parsers/index';

export class ImpactHoverProvider implements vscode.HoverProvider {
  private impactCache = new Map<string, ImpactResult[]>();
  private dependencyTree: DependencyTree | null = null;

  updateImpacts(filePath: string, impacts: ImpactResult[]): void {
    this.impactCache.set(filePath, impacts);
  }

  updateDependencyTree(tree: DependencyTree): void {
    this.dependencyTree = tree;
  }

  clearFile(filePath: string): void {
    this.impactCache.delete(filePath);
  }

  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.Hover> {
    const impacts = this.impactCache.get(document.uri.fsPath) || [];

    // Find an impact result that matches the hovered line
    const lineImpact = impacts.find(i => i.symbol.line === position.line);
    if (lineImpact) {
      return this.buildImpactHover(lineImpact);
    }

    // Provide hover for import statements showing dependency info
    const depHover = this.buildDependencyHover(document, position);
    if (depHover) {
      return depHover;
    }

    return null;
  }

  private buildImpactHover(impact: ImpactResult): vscode.Hover {
    const md = new vscode.MarkdownString('', true);
    md.isTrusted = true;

    const severityIcon = impact.severity === 'error' ? '$(error)' : impact.severity === 'warning' ? '$(warning)' : '$(info)';
    md.appendMarkdown(`### ${severityIcon} Impact Analysis: \`${impact.symbol.name}\`\n\n`);
    md.appendMarkdown(`**Change:** ${this.formatChangeType(impact.changeType)}\n\n`);

    if (impact.symbol.signature) {
      md.appendMarkdown(`**Signature:**\n\`\`\`\n${impact.symbol.signature}\n\`\`\`\n`);
    }

    if (impact.impactedFiles.length > 0) {
      md.appendMarkdown(`**Impacted Files (${impact.impactedFiles.length}):**\n`);
      for (const f of impact.impactedFiles.slice(0, 5)) {
        const shortPath = f.filePath.split('/').slice(-2).join('/');
        const lineRef = f.line !== undefined ? `:${f.line + 1}` : '';
        md.appendMarkdown(`- \`${shortPath}${lineRef}\` — ${f.reason}\n`);
        if (f.context) {
          md.appendMarkdown(`  \`${f.context}\`\n`);
        }
      }
      if (impact.impactedFiles.length > 5) {
        md.appendMarkdown(`- *...and ${impact.impactedFiles.length - 5} more*\n`);
      }
      md.appendMarkdown('\n');
    }

    md.appendMarkdown(`**Suggestion:** ${impact.suggestion}`);
    return new vscode.Hover(md);
  }

  private buildDependencyHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | null {
    if (!this.dependencyTree) {
      return null;
    }

    const line = document.lineAt(position.line).text;
    const lang = document.languageId;

    let importedPackage: string | null = null;

    if (lang === 'python') {
      // match: import pkg or from pkg import x
      const match = line.match(/^(?:import|from)\s+([\w.]+)/) ;
      if (match) {
        importedPackage = match[1].split('.')[0];
      }
    } else if (lang === 'java') {
      // match: import com.example.something;
      const match = line.match(/^import\s+([\w.]+);/);
      if (match) {
        // Try to find matching dep
        const importParts = match[1].split('.');
        importedPackage = importParts.slice(0, 2).join(':');
      }
    } else {
      // JS/TS
      const match = line.match(/(?:import|require)\s*[\w{}\s,*]*\s*(?:from\s+)?['"]([^'"./][^'"]*)['"]/);
      if (match) {
        const pkg = match[1];
        importedPackage = pkg.startsWith('@')
          ? pkg.split('/').slice(0, 2).join('/')
          : pkg.split('/')[0];
      }
    }

    if (!importedPackage) {
      return null;
    }

    const dep = this.findDependency(importedPackage);
    if (!dep) {
      return null;
    }

    return this.buildDepInfoHover(dep);
  }

  private buildDepInfoHover(dep: Dependency): vscode.Hover {
    const md = new vscode.MarkdownString('', true);
    md.isTrusted = true;
    md.appendMarkdown(`### $(library) Dependency: \`${dep.name}\`\n\n`);

    if (dep.version || dep.versionConstraint) {
      md.appendMarkdown(`**Version:** \`${dep.versionConstraint || dep.version}\`\n\n`);
    }
    if (dep.scope) {
      md.appendMarkdown(`**Scope:** ${dep.scope}\n\n`);
    }

    const tags: string[] = [];
    if (dep.isDev) {
      tags.push('Dev dependency');
    }
    if (dep.isPeer) {
      tags.push('Peer dependency');
    }
    if (tags.length > 0) {
      md.appendMarkdown(`**Tags:** ${tags.join(', ')}\n\n`);
    }

    md.appendMarkdown(`*Source: \`${dep.sourceFile.split('/').pop()}\`*`);
    return new vscode.Hover(md);
  }

  private findDependency(packageName: string): Dependency | null {
    if (!this.dependencyTree) {
      return null;
    }
    const allDeps = [...this.dependencyTree.dependencies, ...this.dependencyTree.devDependencies];
    return allDeps.find(d => d.name === packageName || d.name.endsWith(`:${packageName}`) || d.name.startsWith(`${packageName}:`)) || null;
  }

  private formatChangeType(changeType: 'added' | 'removed' | 'modified'): string {
    switch (changeType) {
      case 'added':
        return '$(add) Added (new symbol)';
      case 'removed':
        return '$(trash) Removed — may break callers';
      case 'modified':
        return '$(edit) Signature modified — review callers';
    }
  }
}
