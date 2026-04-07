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
exports.ImpactCodeLensProvider = void 0;
const vscode = __importStar(require("vscode"));
class ImpactCodeLensProvider {
    constructor() {
        this._onDidChangeCodeLenses = new vscode.EventEmitter();
        this.onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;
        this.impactCache = new Map();
    }
    updateImpacts(filePath, impacts) {
        this.impactCache.set(filePath, impacts);
        this._onDidChangeCodeLenses.fire();
    }
    clearFile(filePath) {
        this.impactCache.delete(filePath);
        this._onDidChangeCodeLenses.fire();
    }
    provideCodeLenses(document, token) {
        const config = vscode.workspace.getConfiguration('dependencyImpact');
        if (!config.get('showCodeLens', true)) {
            return [];
        }
        const impacts = this.impactCache.get(document.uri.fsPath) || [];
        const lenses = [];
        for (const impact of impacts) {
            if (impact.changeType === 'added') {
                continue;
            }
            const line = Math.min(impact.symbol.line, document.lineCount - 1);
            const range = new vscode.Range(line, 0, line, 0);
            const label = this.buildLabel(impact);
            lenses.push(new vscode.CodeLens(range, {
                title: label,
                command: 'dependencyImpact.showImpactDetails',
                arguments: [impact]
            }));
        }
        return lenses;
    }
    buildLabel(impact) {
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
exports.ImpactCodeLensProvider = ImpactCodeLensProvider;
//# sourceMappingURL=impactCodeLensProvider.js.map