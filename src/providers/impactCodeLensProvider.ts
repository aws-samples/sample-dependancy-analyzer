import * as vscode from 'vscode';
import { ImpactResult } from '../analyzers/impactAnalyzer';

export class ImpactCodeLensProvider implements vscode.CodeLensProvider {
  private _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;

  private impactCache = new Map<string, ImpactResult[]>();

  updateImpacts(filePath: string, impacts: ImpactResult[]): void {
    this.impactCache.set(filePath, impacts);
    this._onDidChangeCodeLenses.fire();
  }

  clearFile(filePath: string): void {
    this.impactCache.delete(filePath);
    this._onDidChangeCodeLenses.fire();
  }

  provideCodeLenses(
    document: vscode.TextDocument,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.CodeLens[]> {
    const config = vscode.workspace.getConfiguration('dependencyImpact');
    if (!config.get<boolean>('showCodeLens', true)) {
      return [];
    }

    const impacts = this.impactCache.get(document.uri.fsPath) || [];
    const lenses: vscode.CodeLens[] = [];

    for (const impact of impacts) {
      if (impact.changeType === 'added') {
        continue;
      }

      const line = Math.min(impact.symbol.line, document.lineCount - 1);
      const range = new vscode.Range(line, 0, line, 0);

      const label = this.buildLabel(impact);
      lenses.push(
        new vscode.CodeLens(range, {
          title: label,
          command: 'dependencyImpact.showImpactDetails',
          arguments: [impact]
        })
      );
    }

    return lenses;
  }

  private buildLabel(impact: ImpactResult): string {
    const icon = impact.severity === 'error' ? '$(error)' : impact.severity === 'warning' ? '$(warning)' : '$(info)';
    const count = impact.impactedFiles.length;
    const countLabel = count > 0 ? ` · ${count} file${count !== 1 ? 's' : ''} impacted` : '';

    switch (impact.changeType) {
      case 'removed':
        return `${icon} REMOVED${countLabel}`;
      case 'modified':
        return `${icon} SIGNATURE CHANGED${countLabel}`;
      default:
        return `${icon} Impact: ${impact.message}${countLabel}`;
    }
  }
}
