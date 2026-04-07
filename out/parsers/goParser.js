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
exports.GoDependencyParser = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const pathValidator_1 = require("../utils/pathValidator");
class GoDependencyParser {
    static async parse(rootPath) {
        const tree = {
            projectName: path.basename(rootPath),
            projectType: 'go',
            dependencies: [],
            devDependencies: []
        };
        const goModPath = (0, pathValidator_1.safeTryPath)(rootPath, 'go.mod');
        if (!goModPath || !fs.existsSync(goModPath)) { // nosemgrep: detect-non-literal-fs-filename
            return tree;
        }
        try {
            const content = fs.readFileSync(goModPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            // Extract module name
            const moduleMatch = content.match(/^module\s+(\S+)/m);
            if (moduleMatch) {
                tree.projectName = moduleMatch[1].split('/').pop() || tree.projectName;
            }
            // Extract Go version
            const goVersionMatch = content.match(/^go\s+([\d.]+)/m);
            if (goVersionMatch) {
                tree.projectVersion = goVersionMatch[1];
            }
            // Parse require block
            const requireBlockMatch = content.match(/require\s*\(([\s\S]*?)\)/g);
            if (requireBlockMatch) {
                for (const block of requireBlockMatch) {
                    const lines = block.split('\n').slice(1, -1);
                    for (const line of lines) {
                        const trimmed = line.trim();
                        if (!trimmed || trimmed.startsWith('//')) {
                            continue;
                        }
                        const dep = this.parseRequireLine(trimmed, goModPath);
                        if (dep) {
                            // indirect deps treated as dev/test
                            if (trimmed.includes('// indirect')) {
                                tree.devDependencies.push({ ...dep, isDev: true });
                            }
                            else {
                                tree.dependencies.push(dep);
                            }
                        }
                    }
                }
            }
            // Single-line require
            const singleRequires = content.matchAll(/^require\s+(\S+)\s+(v[\d.]+\S*)/gm);
            for (const m of singleRequires) {
                tree.dependencies.push({
                    name: m[1],
                    version: m[2],
                    versionConstraint: m[2],
                    sourceFile: goModPath
                });
            }
        }
        catch {
            // Ignore parse errors
        }
        return tree;
    }
    static parseRequireLine(line, sourceFile) {
        // Format: github.com/pkg/name v1.2.3 // optional comment
        const match = line.match(/^(\S+)\s+(v[\d.]+\S*)/);
        if (!match) {
            return null;
        }
        return {
            name: match[1],
            version: match[2],
            versionConstraint: match[2],
            sourceFile
        };
    }
    static extractImports(content) {
        const imports = [];
        // Single import
        const singleMatch = content.match(/^import\s+"([^"]+)"/m);
        if (singleMatch) {
            imports.push(singleMatch[1]);
        }
        // Import block
        const blockMatch = content.match(/import\s*\(([\s\S]*?)\)/);
        if (blockMatch) {
            const lines = blockMatch[1].split('\n');
            for (const line of lines) {
                const m = line.match(/"([^"]+)"/);
                if (m) {
                    imports.push(m[1]);
                }
            }
        }
        return imports;
    }
}
exports.GoDependencyParser = GoDependencyParser;
//# sourceMappingURL=goParser.js.map