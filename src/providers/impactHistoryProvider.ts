import * as vscode from 'vscode';
import * as path from 'path';
import { ImpactResult } from '../analyzers/impactAnalyzer';

export interface HistoryEntry {
  id: string;
  timestamp: string;
  filePath: string;
  impacts: SerializedImpact[];
  errorCount: number;
  warningCount: number;
  totalImpactedFiles: number;
}

interface SerializedImpact {
  symbolName: string;
  symbolKind: string;
  changeType: string;
  severity: string;
  message: string;
  impactedFileCount: number;
}

export class ImpactHistoryItem extends vscode.TreeItem {
  constructor(
    public readonly entry: HistoryEntry,
    public readonly itemType: 'entry' | 'impact',
    public readonly impact?: SerializedImpact
  ) {
    const label = itemType === 'entry'
      ? `${path.basename(entry.filePath)} — ${entry.timestamp}`
      : `${impact!.changeType.toUpperCase()}: ${impact!.symbolName}`;

    super(label, itemType === 'entry'
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None);

    if (itemType === 'entry') {
      const total = entry.errorCount + entry.warningCount;
      this.description = `${total} change(s) · ${entry.totalImpactedFiles} file(s) impacted`;
      this.iconPath = entry.errorCount > 0
        ? new vscode.ThemeIcon('error', new vscode.ThemeColor('errorForeground'))
        : entry.warningCount > 0
          ? new vscode.ThemeIcon('warning', new vscode.ThemeColor('editorWarning.foreground'))
          : new vscode.ThemeIcon('check', new vscode.ThemeColor('testing.iconPassed'));
    } else if (impact) {
      const icon = impact.severity === 'error' ? 'error' : impact.severity === 'warning' ? 'warning' : 'info';
      this.iconPath = new vscode.ThemeIcon(icon);
      this.description = `${impact.impactedFileCount} file(s) impacted`;
    }
  }
}

export class ImpactHistoryProvider implements vscode.TreeDataProvider<ImpactHistoryItem> {
  private static readonly MAX_HISTORY = 50;
  private static readonly STORAGE_KEY = 'dependencyImpact.history';

  private _onDidChangeTreeData = new vscode.EventEmitter<ImpactHistoryItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private history: HistoryEntry[] = [];

  constructor(private readonly context: vscode.ExtensionContext) {
    this.load();
  }

  private load(): void {
    const raw = this.context.workspaceState.get<HistoryEntry[]>(ImpactHistoryProvider.STORAGE_KEY, []);
    this.history = raw;
  }

  private async save(): Promise<void> {
    await this.context.workspaceState.update(ImpactHistoryProvider.STORAGE_KEY, this.history);
  }

  async recordImpacts(filePath: string, impacts: ImpactResult[]): Promise<void> {
    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    if (!cfg.get<boolean>('enableImpactHistory', true)) { return; }

    const meaningful = impacts.filter(i => i.impactedFiles.length > 0 || i.changeType !== 'added');
    if (meaningful.length === 0) { return; }

    const entry: HistoryEntry = {
      id: `${Date.now()}`,
      timestamp: new Date().toLocaleString(),
      filePath,
      impacts: meaningful.map(i => ({
        symbolName: i.symbol.name,
        symbolKind: i.symbol.kind,
        changeType: i.changeType,
        severity: i.severity,
        message: i.message,
        impactedFileCount: i.impactedFiles.length
      })),
      errorCount: meaningful.filter(i => i.severity === 'error').length,
      warningCount: meaningful.filter(i => i.severity === 'warning').length,
      totalImpactedFiles: new Set(meaningful.flatMap(i => i.impactedFiles.map(f => f.filePath))).size
    };

    this.history.unshift(entry);
    if (this.history.length > ImpactHistoryProvider.MAX_HISTORY) {
      this.history = this.history.slice(0, ImpactHistoryProvider.MAX_HISTORY);
    }

    await this.save();
    this._onDidChangeTreeData.fire();
  }

  async clearHistory(): Promise<void> {
    this.history = [];
    await this.save();
    this._onDidChangeTreeData.fire();
  }

  getHistory(): HistoryEntry[] {
    return this.history;
  }

  getTreeItem(element: ImpactHistoryItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: ImpactHistoryItem): vscode.ProviderResult<ImpactHistoryItem[]> {
    if (!element) {
      if (this.history.length === 0) {
        const empty = new vscode.TreeItem('No impact history yet');
        empty.description = 'Edit a file to start tracking';
        return [empty as ImpactHistoryItem];
      }
      return this.history.map(entry => new ImpactHistoryItem(entry, 'entry'));
    }

    if (element.itemType === 'entry') {
      return element.entry.impacts.map(
        imp => new ImpactHistoryItem(element.entry, 'impact', imp)
      );
    }

    return [];
  }
}
