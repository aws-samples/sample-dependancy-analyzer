import * as vscode from 'vscode';
import { ImpactResult } from '../analyzers/impactAnalyzer';

export class ImpactDiagnosticsProvider {
  private diagnosticCollection: vscode.DiagnosticCollection;

  constructor() {
    this.diagnosticCollection = vscode.languages.createDiagnosticCollection('dependencyImpact');
  }

  updateDiagnostics(document: vscode.TextDocument, impacts: ImpactResult[]): void {
    const diagnostics: vscode.Diagnostic[] = [];

    for (const impact of impacts) {
      if (impact.impactedFiles.length === 0 && impact.changeType === 'added') {
        continue;
      }

      const line = Math.max(0, impact.symbol.line);
      const docLine = document.lineAt(Math.min(line, document.lineCount - 1));
      const range = new vscode.Range(
        new vscode.Position(line, docLine.firstNonWhitespaceCharacterIndex),
        new vscode.Position(line, docLine.text.length)
      );

      const severity = this.mapSeverity(impact.severity);
      const diagnostic = new vscode.Diagnostic(range, this.buildMessage(impact), severity);
      diagnostic.source = 'Dependency Impact';
      diagnostic.code = `impact-${impact.changeType}`;

      // Attach related information for impacted files
      if (impact.impactedFiles.length > 0) {
        diagnostic.relatedInformation = impact.impactedFiles.slice(0, 10).map(f => {
          const impactLine = Math.max(0, f.line || 0);
          return new vscode.DiagnosticRelatedInformation(
            new vscode.Location(
              vscode.Uri.file(f.filePath),
              new vscode.Position(impactLine, 0)
            ),
            f.context ? `${f.reason}: ${f.context}` : f.reason
          );
        });
      }

      diagnostics.push(diagnostic);
    }

    this.diagnosticCollection.set(document.uri, diagnostics);
  }

  clearDiagnostics(uri?: vscode.Uri): void {
    if (uri) {
      this.diagnosticCollection.delete(uri);
    } else {
      this.diagnosticCollection.clear();
    }
  }

  dispose(): void {
    this.diagnosticCollection.dispose();
  }

  private buildMessage(impact: ImpactResult): string {
    const parts = [impact.message];
    if (impact.impactedFiles.length > 0) {
      parts.push(`Impact: ${impact.impactedFiles.length} file(s) may be affected.`);
    }
    parts.push(`Suggestion: ${impact.suggestion}`);
    return parts.join('\n');
  }

  private mapSeverity(severity: 'error' | 'warning' | 'info'): vscode.DiagnosticSeverity {
    switch (severity) {
      case 'error':
        return vscode.DiagnosticSeverity.Error;
      case 'warning':
        return vscode.DiagnosticSeverity.Warning;
      default:
        return vscode.DiagnosticSeverity.Information;
    }
  }
}
