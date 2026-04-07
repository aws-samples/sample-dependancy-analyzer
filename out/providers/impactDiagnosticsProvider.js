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
exports.ImpactDiagnosticsProvider = void 0;
const vscode = __importStar(require("vscode"));
class ImpactDiagnosticsProvider {
    constructor() {
        this.diagnosticCollection = vscode.languages.createDiagnosticCollection('dependencyImpact');
    }
    updateDiagnostics(document, impacts) {
        const diagnostics = [];
        for (const impact of impacts) {
            if (impact.impactedFiles.length === 0 && impact.changeType === 'added') {
                continue;
            }
            const line = Math.max(0, impact.symbol.line);
            const docLine = document.lineAt(Math.min(line, document.lineCount - 1));
            const range = new vscode.Range(new vscode.Position(line, docLine.firstNonWhitespaceCharacterIndex), new vscode.Position(line, docLine.text.length));
            const severity = this.mapSeverity(impact.severity);
            const diagnostic = new vscode.Diagnostic(range, this.buildMessage(impact), severity);
            diagnostic.source = 'Dependency Impact';
            diagnostic.code = `impact-${impact.changeType}`;
            // Attach related information for impacted files
            if (impact.impactedFiles.length > 0) {
                diagnostic.relatedInformation = impact.impactedFiles.slice(0, 10).map(f => {
                    const impactLine = Math.max(0, f.line || 0);
                    return new vscode.DiagnosticRelatedInformation(new vscode.Location(vscode.Uri.file(f.filePath), new vscode.Position(impactLine, 0)), f.context ? `${f.reason}: ${f.context}` : f.reason);
                });
            }
            diagnostics.push(diagnostic);
        }
        this.diagnosticCollection.set(document.uri, diagnostics);
    }
    clearDiagnostics(uri) {
        if (uri) {
            this.diagnosticCollection.delete(uri);
        }
        else {
            this.diagnosticCollection.clear();
        }
    }
    dispose() {
        this.diagnosticCollection.dispose();
    }
    buildMessage(impact) {
        const parts = [impact.message];
        if (impact.impactedFiles.length > 0) {
            parts.push(`Impact: ${impact.impactedFiles.length} file(s) may be affected.`);
        }
        parts.push(`Suggestion: ${impact.suggestion}`);
        return parts.join('\n');
    }
    mapSeverity(severity) {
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
exports.ImpactDiagnosticsProvider = ImpactDiagnosticsProvider;
//# sourceMappingURL=impactDiagnosticsProvider.js.map