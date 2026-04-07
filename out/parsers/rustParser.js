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
exports.RustDependencyParser = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const pathValidator_1 = require("../utils/pathValidator");
class RustDependencyParser {
    static async parse(rootPath) {
        const tree = {
            projectName: path.basename(rootPath),
            projectType: 'rust',
            dependencies: [],
            devDependencies: []
        };
        const cargoPath = (0, pathValidator_1.safeTryPath)(rootPath, 'Cargo.toml');
        if (!cargoPath || !fs.existsSync(cargoPath)) { // nosemgrep: detect-non-literal-fs-filename
            return tree;
        }
        try {
            const content = fs.readFileSync(cargoPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            // Extract package name
            const nameMatch = content.match(/^\[package\][\s\S]*?name\s*=\s*"([^"]+)"/m);
            if (nameMatch) {
                tree.projectName = nameMatch[1];
            }
            // Extract version
            const versionMatch = content.match(/^\[package\][\s\S]*?version\s*=\s*"([^"]+)"/m);
            if (versionMatch) {
                tree.projectVersion = versionMatch[1];
            }
            // Parse [dependencies]
            const depsSection = this.extractSection(content, 'dependencies');
            for (const dep of this.parseDepsSection(depsSection, cargoPath, false)) {
                tree.dependencies.push(dep);
            }
            // Parse [dev-dependencies]
            const devDepsSection = this.extractSection(content, 'dev-dependencies');
            for (const dep of this.parseDepsSection(devDepsSection, cargoPath, true)) {
                tree.devDependencies.push(dep);
            }
            // Parse [build-dependencies]
            const buildDepsSection = this.extractSection(content, 'build-dependencies');
            for (const dep of this.parseDepsSection(buildDepsSection, cargoPath, true)) {
                tree.devDependencies.push({ ...dep, scope: 'build' });
            }
        }
        catch {
            // Ignore parse errors
        }
        return tree;
    }
    static extractSection(content, section) {
        const regex = new RegExp(`\\[${section}\\]([\\s\\S]*?)(?=\\[|$)`, 'i'); // nosemgrep: detect-non-literal-regexp
        const match = content.match(regex);
        return match ? match[1] : '';
    }
    static parseDepsSection(section, sourceFile, isDev) {
        const deps = [];
        for (const line of section.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('[')) {
                continue;
            }
            // Simple: name = "version"
            const simpleMatch = trimmed.match(/^([a-zA-Z0-9_-]+)\s*=\s*"([^"]+)"/);
            if (simpleMatch) {
                deps.push({
                    name: simpleMatch[1],
                    version: simpleMatch[2],
                    versionConstraint: simpleMatch[2],
                    isDev,
                    sourceFile
                });
                continue;
            }
            // Inline table: name = { version = "...", ... }
            const tableMatch = trimmed.match(/^([a-zA-Z0-9_-]+)\s*=\s*\{[^}]*version\s*=\s*"([^"]+)"/);
            if (tableMatch) {
                deps.push({
                    name: tableMatch[1],
                    version: tableMatch[2],
                    versionConstraint: tableMatch[2],
                    isDev,
                    sourceFile
                });
            }
        }
        return deps;
    }
    static extractImports(content) {
        const imports = [];
        // use pkg::module;  or  extern crate pkg;
        const useMatches = content.matchAll(/^use\s+([a-zA-Z0-9_]+)/gm);
        for (const m of useMatches) {
            if (!['std', 'core', 'alloc', 'super', 'self', 'crate'].includes(m[1])) {
                imports.push(m[1]);
            }
        }
        const externMatches = content.matchAll(/^extern\s+crate\s+([a-zA-Z0-9_]+)/gm);
        for (const m of externMatches) {
            imports.push(m[1]);
        }
        return [...new Set(imports)];
    }
}
exports.RustDependencyParser = RustDependencyParser;
//# sourceMappingURL=rustParser.js.map