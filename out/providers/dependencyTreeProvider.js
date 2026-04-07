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
exports.DependencyTreeProvider = exports.DependencyTreeItem = void 0;
const vscode = __importStar(require("vscode"));
class DependencyTreeItem extends vscode.TreeItem {
    constructor(label, collapsibleState, itemType, dependency, description) {
        super(label, collapsibleState);
        this.label = label;
        this.collapsibleState = collapsibleState;
        this.itemType = itemType;
        this.dependency = dependency;
        this.description = description;
        this.tooltip = this.buildTooltip();
        this.iconPath = this.resolveIcon();
        if (description) {
            this.description = description;
        }
        if (itemType === 'dependency' && dependency) {
            this.contextValue = 'dependency';
        }
    }
    buildTooltip() {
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
    resolveIcon() {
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
exports.DependencyTreeItem = DependencyTreeItem;
class DependencyTreeProvider {
    constructor() {
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        this.dependencyTrees = new Map();
        this.categoryToProjectMap = new Map();
    }
    refresh(workspaceRoot, tree) {
        this.dependencyTrees.set(workspaceRoot, tree);
        this._onDidChangeTreeData.fire();
    }
    clear() {
        this.dependencyTrees.clear();
        this._onDidChangeTreeData.fire();
    }
    getTreeItem(element) {
        return element;
    }
    getChildren(element) {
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
    getRootItems() {
        if (this.dependencyTrees.size === 0) {
            return [
                new DependencyTreeItem('No dependencies detected', vscode.TreeItemCollapsibleState.None, 'project')
            ];
        }
        return Array.from(this.dependencyTrees.values()).map(tree => {
            const totalDeps = tree.dependencies.length + tree.devDependencies.length;
            return new DependencyTreeItem(tree.projectName, vscode.TreeItemCollapsibleState.Expanded, 'project', undefined, `${tree.projectType} · ${totalDeps} deps`);
        });
    }
    getCategoryItems(projectName) {
        const tree = this.getTreeByName(projectName);
        if (!tree) {
            return [];
        }
        const items = [];
        if (tree.dependencies.length > 0) {
            items.push(new DependencyTreeItem(`Runtime Dependencies (${tree.dependencies.length})`, vscode.TreeItemCollapsibleState.Expanded, 'category', undefined));
        }
        if (tree.devDependencies.length > 0) {
            items.push(new DependencyTreeItem(`Dev Dependencies (${tree.devDependencies.length})`, vscode.TreeItemCollapsibleState.Collapsed, 'category', undefined));
        }
        return items;
    }
    getDependencyItems(projectName, categoryLabel) {
        const tree = this.getTreeByName(projectName);
        if (!tree) {
            return [];
        }
        const isDevCategory = categoryLabel.startsWith('Dev');
        const deps = isDevCategory ? tree.devDependencies : tree.dependencies;
        return deps.map(dep => {
            const versionLabel = dep.versionConstraint || dep.version || 'any';
            return new DependencyTreeItem(dep.name, vscode.TreeItemCollapsibleState.None, 'dependency', dep, versionLabel);
        });
    }
    getProjectForCategory(categoryLabel) {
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
    getTreeByName(projectName) {
        for (const tree of this.dependencyTrees.values()) {
            if (tree.projectName === projectName) {
                return tree;
            }
        }
        return undefined;
    }
}
exports.DependencyTreeProvider = DependencyTreeProvider;
//# sourceMappingURL=dependencyTreeProvider.js.map