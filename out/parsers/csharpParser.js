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
exports.CSharpDependencyParser = void 0;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const pathValidator_1 = require("../utils/pathValidator");
class CSharpDependencyParser {
    static async parse(rootPath) {
        const tree = {
            projectName: path.basename(rootPath),
            projectType: 'csharp',
            dependencies: [],
            devDependencies: []
        };
        const csprojFiles = await this.findCsprojFiles(rootPath);
        if (csprojFiles.length === 0) {
            return tree;
        }
        tree.projectName = path.basename(csprojFiles[0], '.csproj');
        for (const csprojPath of csprojFiles) {
            try {
                const content = fs.readFileSync(csprojPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
                const versionMatch = content.match(/<Version>([^<]+)<\/Version>/);
                if (versionMatch && !tree.projectVersion) {
                    tree.projectVersion = versionMatch[1];
                }
                // Single-line PackageReference: <PackageReference Include="Pkg" Version="1.0" />
                const pkgRefRegex = /<PackageReference\s+Include="([^"]+)"\s+Version="([^"]+)"/g;
                let m;
                while ((m = pkgRefRegex.exec(content)) !== null) {
                    const name = m[1];
                    const version = m[2];
                    const isTest = this.isTestPackage(name);
                    const dep = {
                        name,
                        version,
                        versionConstraint: version,
                        isDev: isTest,
                        sourceFile: csprojPath
                    };
                    if (isTest) {
                        tree.devDependencies.push(dep);
                    }
                    else {
                        tree.dependencies.push(dep);
                    }
                }
                // Multi-line PackageReference
                const multilineRegex = /<PackageReference\s+Include="([^"]+)">([\s\S]*?)<\/PackageReference>/g;
                while ((m = multilineRegex.exec(content)) !== null) {
                    const name = m[1];
                    const versionInner = m[2].match(/<Version>([^<]+)<\/Version>/);
                    if (versionInner) {
                        const isTest = this.isTestPackage(name);
                        const dep = {
                            name,
                            version: versionInner[1],
                            versionConstraint: versionInner[1],
                            isDev: isTest,
                            sourceFile: csprojPath
                        };
                        if (isTest) {
                            tree.devDependencies.push(dep);
                        }
                        else {
                            tree.dependencies.push(dep);
                        }
                    }
                }
            }
            catch {
                // Ignore parse errors
            }
        }
        return tree;
    }
    static isTestPackage(name) {
        const testPkgs = ['xunit', 'nunit', 'mstest', 'moq', 'fluentassertions', 'shouldly', 'specflow', 'coverlet'];
        return testPkgs.some(t => name.toLowerCase().includes(t));
    }
    static async findCsprojFiles(rootPath) {
        try {
            // Use vscode workspace API (respects excludePatterns)
            const uris = await vscode.workspace.findFiles(new vscode.RelativePattern(rootPath, '**/*.csproj'), '{**/node_modules/**,**/bin/**,**/obj/**}', 10);
            return uris.map(u => u.fsPath);
        }
        catch {
            // Fallback: scan root directory only
            try {
                return fs.readdirSync(rootPath) // nosemgrep: detect-non-literal-fs-filename
                    .filter((f) => f.endsWith('.csproj'))
                    .map((f) => (0, pathValidator_1.safeTryPath)(rootPath, f))
                    .filter((f) => f !== null);
            }
            catch {
                return [];
            }
        }
    }
    static extractImports(content) {
        const usings = new Set();
        const usingMatches = content.matchAll(/^using\s+([A-Za-z][A-Za-z0-9.]*)\s*;/gm);
        for (const m of usingMatches) {
            usings.add(m[1].split('.')[0]);
        }
        return [...usings];
    }
}
exports.CSharpDependencyParser = CSharpDependencyParser;
//# sourceMappingURL=csharpParser.js.map