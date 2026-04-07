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
exports.ProjectDetector = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const pathValidator_1 = require("./utils/pathValidator");
class ProjectDetector {
    static async detectProject(workspaceRoot) {
        const foundFiles = [];
        for (const [type, fileNames] of Object.entries(this.DEPENDENCY_FILES)) {
            if (type === 'unknown') {
                continue;
            }
            const existing = [];
            for (const fileName of fileNames) {
                const filePath = (0, pathValidator_1.safeTryPath)(workspaceRoot, fileName);
                if (filePath && fs.existsSync(filePath)) {
                    existing.push(filePath);
                } // nosemgrep: detect-non-literal-fs-filename
            }
            if (existing.length > 0) {
                foundFiles.push({ type: type, files: existing });
            }
        }
        // C# detection: look for .csproj files
        try {
            const entries = fs.readdirSync(workspaceRoot); // nosemgrep: detect-non-literal-fs-filename
            const csprojFiles = entries
                .filter((f) => f.endsWith('.csproj'))
                .map((f) => (0, pathValidator_1.safeTryPath)(workspaceRoot, f))
                .filter((f) => f !== null);
            if (csprojFiles.length > 0) {
                foundFiles.push({ type: 'csharp', files: csprojFiles });
            }
        }
        catch {
            // ignore
        }
        if (foundFiles.length === 0) {
            return { type: 'unknown', rootPath: workspaceRoot, dependencyFiles: [] };
        }
        foundFiles.sort((a, b) => b.files.length - a.files.length);
        const primary = foundFiles[0];
        return { type: primary.type, rootPath: workspaceRoot, dependencyFiles: primary.files };
    }
    static detectFromFile(filePath) {
        const ext = path.extname(filePath).toLowerCase();
        const basename = path.basename(filePath).toLowerCase();
        if (ext === '.py') {
            return 'python';
        }
        if (ext === '.java') {
            return 'java';
        }
        if (ext === '.js' || ext === '.ts' || ext === '.jsx' || ext === '.tsx' || basename === 'package.json') {
            return 'nodejs';
        }
        if (ext === '.go' || basename === 'go.mod') {
            return 'go';
        }
        if (ext === '.rs' || basename === 'cargo.toml') {
            return 'rust';
        }
        if (ext === '.cs' || ext === '.csproj') {
            return 'csharp';
        }
        if (ext === '.rb' || basename === 'gemfile') {
            return 'ruby';
        }
        if (basename === 'pom.xml' || basename === 'build.gradle' || basename === 'build.gradle.kts') {
            return 'java';
        }
        if (basename === 'requirements.txt' || basename === 'pipfile' || basename === 'pyproject.toml') {
            return 'python';
        }
        return 'unknown';
    }
    static async findWorkspaceRoot(filePath) {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) {
            return undefined;
        }
        for (const folder of workspaceFolders) {
            if (filePath.startsWith(folder.uri.fsPath)) {
                return folder.uri.fsPath;
            }
        }
        return workspaceFolders[0]?.uri.fsPath;
    }
    static getLanguageIdForType(type) {
        switch (type) {
            case 'python': return ['python'];
            case 'java': return ['java'];
            case 'nodejs': return ['javascript', 'typescript', 'javascriptreact', 'typescriptreact'];
            case 'go': return ['go'];
            case 'rust': return ['rust'];
            case 'csharp': return ['csharp'];
            case 'ruby': return ['ruby'];
            default: return [];
        }
    }
}
exports.ProjectDetector = ProjectDetector;
ProjectDetector.DEPENDENCY_FILES = {
    python: ['requirements.txt', 'Pipfile', 'pyproject.toml', 'setup.py', 'setup.cfg'],
    java: ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle'],
    nodejs: ['package.json'],
    go: ['go.mod'],
    rust: ['Cargo.toml'],
    csharp: [], // detected via glob for *.csproj
    ruby: ['Gemfile'],
    unknown: []
};
//# sourceMappingURL=projectDetector.js.map