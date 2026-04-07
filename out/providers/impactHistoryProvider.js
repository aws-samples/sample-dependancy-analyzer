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
exports.ImpactHistoryProvider = exports.ImpactHistoryItem = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
class ImpactHistoryItem extends vscode.TreeItem {
    constructor(entry, itemType, impact) {
        const label = itemType === 'entry'
            ? `${path.basename(entry.filePath)} — ${entry.timestamp}`
            : `${impact.changeType.toUpperCase()}: ${impact.symbolName}`;
        super(label, itemType === 'entry'
            ? vscode.TreeItemCollapsibleState.Collapsed
            : vscode.TreeItemCollapsibleState.None);
        this.entry = entry;
        this.itemType = itemType;
        this.impact = impact;
        if (itemType === 'entry') {
            const total = entry.errorCount + entry.warningCount;
            this.description = `${total} change(s) · ${entry.totalImpactedFiles} file(s) impacted`;
            this.iconPath = entry.errorCount > 0
                ? new vscode.ThemeIcon('error', new vscode.ThemeColor('errorForeground'))
                : entry.warningCount > 0
                    ? new vscode.ThemeIcon('warning', new vscode.ThemeColor('editorWarning.foreground'))
                    : new vscode.ThemeIcon('check', new vscode.ThemeColor('testing.iconPassed'));
        }
        else if (impact) {
            const icon = impact.severity === 'error' ? 'error' : impact.severity === 'warning' ? 'warning' : 'info';
            this.iconPath = new vscode.ThemeIcon(icon);
            this.description = `${impact.impactedFileCount} file(s) impacted`;
        }
    }
}
exports.ImpactHistoryItem = ImpactHistoryItem;
class ImpactHistoryProvider {
    constructor(context) {
        this.context = context;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        this.history = [];
        this.load();
    }
    load() {
        const raw = this.context.workspaceState.get(ImpactHistoryProvider.STORAGE_KEY, []);
        this.history = raw;
    }
    async save() {
        await this.context.workspaceState.update(ImpactHistoryProvider.STORAGE_KEY, this.history);
    }
    async recordImpacts(filePath, impacts) {
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        if (!cfg.get('enableImpactHistory', true)) {
            return;
        }
        const meaningful = impacts.filter(i => i.impactedFiles.length > 0 || i.changeType !== 'added');
        if (meaningful.length === 0) {
            return;
        }
        const entry = {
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
    async clearHistory() {
        this.history = [];
        await this.save();
        this._onDidChangeTreeData.fire();
    }
    getHistory() {
        return this.history;
    }
    getTreeItem(element) {
        return element;
    }
    getChildren(element) {
        if (!element) {
            if (this.history.length === 0) {
                const empty = new vscode.TreeItem('No impact history yet');
                empty.description = 'Edit a file to start tracking';
                return [empty];
            }
            return this.history.map(entry => new ImpactHistoryItem(entry, 'entry'));
        }
        if (element.itemType === 'entry') {
            return element.entry.impacts.map(imp => new ImpactHistoryItem(element.entry, 'impact', imp));
        }
        return [];
    }
}
exports.ImpactHistoryProvider = ImpactHistoryProvider;
ImpactHistoryProvider.MAX_HISTORY = 50;
ImpactHistoryProvider.STORAGE_KEY = 'dependencyImpact.history';
//# sourceMappingURL=impactHistoryProvider.js.map