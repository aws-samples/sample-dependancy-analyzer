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
exports.NodeDependencyParser = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const pathValidator_1 = require("../utils/pathValidator");
class NodeDependencyParser {
    static async parse(rootPath) {
        const tree = {
            projectName: path.basename(rootPath),
            projectType: 'nodejs',
            dependencies: [],
            devDependencies: []
        };
        const packageJsonPath = (0, pathValidator_1.safeTryPath)(rootPath, 'package.json');
        if (!packageJsonPath || !fs.existsSync(packageJsonPath)) { // nosemgrep: detect-non-literal-fs-filename
            return tree;
        }
        try {
            const content = fs.readFileSync(packageJsonPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            const pkg = JSON.parse(content);
            tree.projectName = pkg.name || tree.projectName;
            tree.projectVersion = pkg.version;
            // Runtime dependencies
            for (const [name, version] of Object.entries(pkg.dependencies || {})) {
                tree.dependencies.push(this.buildDep(name, version, packageJsonPath, false));
            }
            // Peer dependencies
            for (const [name, version] of Object.entries(pkg.peerDependencies || {})) {
                tree.dependencies.push(this.buildDep(name, version, packageJsonPath, false, true));
            }
            // Dev dependencies
            for (const [name, version] of Object.entries(pkg.devDependencies || {})) {
                tree.devDependencies.push(this.buildDep(name, version, packageJsonPath, true));
            }
        }
        catch {
            // Ignore parse errors
        }
        return tree;
    }
    static buildDep(name, version, sourceFile, isDev, isPeer = false) {
        const cleanVersion = version.replace(/^[^0-9]*/, '');
        return {
            name,
            version: cleanVersion || undefined,
            versionConstraint: version,
            isDev,
            isPeer,
            sourceFile
        };
    }
    static parseImportsFromFile(content) {
        const imports = [];
        // ESM: import x from 'pkg'  /  import { x } from 'pkg'
        const esmRegex = /import\s+(?:[\w*{}\s,]+\s+from\s+)?['"]([^'"./][^'"]*)['"]/g;
        let m;
        while ((m = esmRegex.exec(content)) !== null) {
            imports.push(m[1].split('/')[0].replace(/^@/, '@').split('/').slice(0, m[1].startsWith('@') ? 2 : 1).join('/'));
        }
        // CJS: require('pkg')
        const cjsRegex = /require\s*\(\s*['"]([^'"./][^'"]*)['"]\s*\)/g;
        while ((m = cjsRegex.exec(content)) !== null) {
            const pkg = m[1].startsWith('@')
                ? m[1].split('/').slice(0, 2).join('/')
                : m[1].split('/')[0];
            imports.push(pkg);
        }
        return [...new Set(imports)];
    }
}
exports.NodeDependencyParser = NodeDependencyParser;
//# sourceMappingURL=nodeParser.js.map