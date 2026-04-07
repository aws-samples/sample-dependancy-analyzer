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
exports.CircularDependencyAnalyzer = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const pathValidator_1 = require("../utils/pathValidator");
class CircularDependencyAnalyzer {
    constructor() {
        this.importGraph = new Map();
        const cfg = vscode.workspace.getConfiguration('dependencyImpact');
        this.excludePatterns = cfg.get('excludePatterns', [
            '**/node_modules/**', '**/.venv/**', '**/dist/**', '**/build/**', '**/__pycache__/**'
        ]);
    }
    async analyze(workspaceRoot, languageId) {
        this.importGraph.clear();
        const glob = this.getFileGlob(languageId);
        const files = await vscode.workspace.findFiles(glob, `{${this.excludePatterns.join(',')}}`);
        // Build import graph
        for (const fileUri of files) {
            try {
                const content = fs.readFileSync(fileUri.fsPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
                const imports = this.extractLocalImports(content, fileUri.fsPath, workspaceRoot, languageId);
                this.importGraph.set(fileUri.fsPath, new Set(imports));
            }
            catch {
                // ignore unreadable files
            }
        }
        return this.detectCycles();
    }
    detectCycles() {
        const visited = new Set();
        const inStack = new Set();
        const cycles = [];
        const seenCycles = new Set();
        const dfs = (node, stack) => {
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
            if (visited.has(node)) {
                return;
            }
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
    extractLocalImports(content, filePath, workspaceRoot, languageId) {
        const imports = [];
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
    extractJsLocalImports(content, dir) {
        const imports = [];
        const patterns = [
            /import\s+(?:[\w*{}\s,]+\s+from\s+)?['"](\.\.?\/[^'"]+)['"]/g,
            /require\s*\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g
        ];
        for (const pattern of patterns) {
            let m;
            while ((m = pattern.exec(content)) !== null) {
                const resolved = this.resolveImport(m[1], dir);
                if (resolved) {
                    imports.push(resolved);
                }
            }
        }
        return imports;
    }
    extractPythonLocalImports(content, dir, workspaceRoot) {
        const imports = [];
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
                const resolved = (0, pathValidator_1.safeTryPath)(workspaceRoot, path.relative(workspaceRoot, base), modulePart.replace(/\./g, path.sep) + '.py'); // nosemgrep: path-join-resolve-traversal
                if (resolved && fs.existsSync(resolved)) {
                    imports.push(resolved);
                } // nosemgrep: detect-non-literal-fs-filename
            }
        }
        return imports;
    }
    resolveImport(importPath, fromDir) {
        const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rb'];
        const resolved = path.resolve(fromDir, importPath); // nosemgrep: path-join-resolve-traversal
        // Try exact path
        if (fs.existsSync(resolved)) {
            return resolved;
        } // nosemgrep: detect-non-literal-fs-filename
        // Try with extensions
        for (const ext of extensions) {
            const withExt = resolved + ext;
            if (fs.existsSync(withExt)) {
                return withExt;
            } // nosemgrep: detect-non-literal-fs-filename
        }
        // Try index files
        for (const ext of extensions) {
            const indexPath = (0, pathValidator_1.safeTryPath)(resolved, 'index' + ext);
            if (indexPath && fs.existsSync(indexPath)) {
                return indexPath;
            } // nosemgrep: detect-non-literal-fs-filename
        }
        return null;
    }
    getFileGlob(languageId) {
        switch (languageId) {
            case 'python': return '**/*.py';
            case 'java': return '**/*.java';
            default: return '**/*.{ts,tsx,js,jsx,mjs,cjs}';
        }
    }
}
exports.CircularDependencyAnalyzer = CircularDependencyAnalyzer;
//# sourceMappingURL=circularDependencyAnalyzer.js.map