import * as vscode from 'vscode';
import * as path from 'path';
import { DependencyTree, Dependency } from '../parsers/index';

export class DependencyTreeItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'project' | 'category' | 'dependency',
    public readonly dependency?: Dependency,
    public readonly description?: string
  ) {
    super(label, collapsibleState);
    this.tooltip = this.buildTooltip();
    this.iconPath = this.resolveIcon();
    if (description) {
      this.description = description;
    }
    if (itemType === 'dependency' && dependency) {
      this.contextValue = 'dependency';
    }
  }

  private buildTooltip(): string {
    if (!this.dependency) {
      return this.label;
    }
    const parts = [`Package: ${this.dependency.name}`];
    if (this.dependency.version) {
      parts.push(`Version: ${this.dependency.version}`);
    }
    if (this.dependency.versionConstraint) {
      parts.push(`Constraint: ${this.dependency.versionConstraint}`);
    }
    if (this.dependency.scope) {
      parts.push(`Scope: ${this.dependency.scope}`);
    }
    if (this.dependency.isDev) {
      parts.push('Type: Development');
    }
    if (this.dependency.isPeer) {
      parts.push('Type: Peer');
    }
    return parts.join('\n');
  }

  private resolveIcon(): vscode.ThemeIcon {
    switch (this.itemType) {
      case 'project':
        return new vscode.ThemeIcon('package', new vscode.ThemeColor('charts.blue'));
      case 'category':
        return new vscode.ThemeIcon('folder', new vscode.ThemeColor('charts.yellow'));
      case 'dependency':
        return this.dependency?.isDev
          ? new vscode.ThemeIcon('tools', new vscode.ThemeColor('charts.gray'))
          : new vscode.ThemeIcon('library', new vscode.ThemeColor('charts.green'));
      default:
        return new vscode.ThemeIcon('circle-outline');
    }
  }
}

export class DependencyTreeProvider implements vscode.TreeDataProvider<DependencyTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<DependencyTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private dependencyTrees: Map<string, DependencyTree> = new Map();

  refresh(workspaceRoot: string, tree: DependencyTree): void {
    this.dependencyTrees.set(workspaceRoot, tree);
    this._onDidChangeTreeData.fire();
  }

  clear(): void {
    this.dependencyTrees.clear();
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: DependencyTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: DependencyTreeItem): vscode.ProviderResult<DependencyTreeItem[]> {
    if (!element) {
      return this.getRootItems();
    }

    if (element.itemType === 'project') {
      return this.getCategoryItems(element.label);
    }

    if (element.itemType === 'category') {
      const projectLabel = this.getProjectForCategory(element.label);
      if (projectLabel) {
        return this.getDependencyItems(projectLabel, element.label);
      }
    }

    return [];
  }

  private getRootItems(): DependencyTreeItem[] {
    if (this.dependencyTrees.size === 0) {
      return [
        new DependencyTreeItem(
          'No dependencies detected',
          vscode.TreeItemCollapsibleState.None,
          'project'
        )
      ];
    }

    return Array.from(this.dependencyTrees.values()).map(tree => {
      const totalDeps = tree.dependencies.length + tree.devDependencies.length;
      return new DependencyTreeItem(
        tree.projectName,
        vscode.TreeItemCollapsibleState.Expanded,
        'project',
        undefined,
        `${tree.projectType} · ${totalDeps} deps`
      );
    });
  }

  private getCategoryItems(projectName: string): DependencyTreeItem[] {
    const tree = this.getTreeByName(projectName);
    if (!tree) {
      return [];
    }

    const items: DependencyTreeItem[] = [];
    if (tree.dependencies.length > 0) {
      items.push(new DependencyTreeItem(
        `Runtime Dependencies (${tree.dependencies.length})`,
        vscode.TreeItemCollapsibleState.Expanded,
        'category',
        undefined
      ));
    }
    if (tree.devDependencies.length > 0) {
      items.push(new DependencyTreeItem(
        `Dev Dependencies (${tree.devDependencies.length})`,
        vscode.TreeItemCollapsibleState.Collapsed,
        'category',
        undefined
      ));
    }
    return items;
  }

  private categoryToProjectMap = new Map<string, string>();

  private getDependencyItems(projectName: string, categoryLabel: string): DependencyTreeItem[] {
    const tree = this.getTreeByName(projectName);
    if (!tree) {
      return [];
    }

    const isDevCategory = categoryLabel.startsWith('Dev');
    const deps = isDevCategory ? tree.devDependencies : tree.dependencies;

    return deps.map(dep => {
      const versionLabel = dep.versionConstraint || dep.version || 'any';
      return new DependencyTreeItem(
        dep.name,
        vscode.TreeItemCollapsibleState.None,
        'dependency',
        dep,
        versionLabel
      );
    });
  }

  private getProjectForCategory(categoryLabel: string): string | undefined {
    // Walk through trees to find the project that owns this category
    for (const tree of this.dependencyTrees.values()) {
      const hasRuntime = categoryLabel.startsWith('Runtime') && tree.dependencies.length > 0;
      const hasDev = categoryLabel.startsWith('Dev') && tree.devDependencies.length > 0;
      if (hasRuntime || hasDev) {
        return tree.projectName;
      }
    }
    return undefined;
  }

  private getTreeByName(projectName: string): DependencyTree | undefined {
    for (const tree of this.dependencyTrees.values()) {
      if (tree.projectName === projectName) {
        return tree;
      }
    }
    return undefined;
  }
}
