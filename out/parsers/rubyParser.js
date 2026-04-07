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
exports.RubyDependencyParser = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const pathValidator_1 = require("../utils/pathValidator");
class RubyDependencyParser {
    static async parse(rootPath) {
        const tree = {
            projectName: path.basename(rootPath),
            projectType: 'ruby',
            dependencies: [],
            devDependencies: []
        };
        const gemfilePath = (0, pathValidator_1.safeTryPath)(rootPath, 'Gemfile');
        if (!gemfilePath || !fs.existsSync(gemfilePath)) { // nosemgrep: detect-non-literal-fs-filename
            return tree;
        }
        try {
            const content = fs.readFileSync(gemfilePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            let currentGroup = 'runtime';
            for (const rawLine of content.split('\n')) {
                const line = rawLine.trim();
                if (!line || line.startsWith('#')) {
                    continue;
                }
                // Group detection: group :test, :development do
                const groupMatch = line.match(/^group\s+(.*?)\s+do/);
                if (groupMatch) {
                    const groups = groupMatch[1].replace(/[:\s]/g, ' ').trim();
                    if (groups.includes('test') || groups.includes('development')) {
                        currentGroup = 'dev';
                    }
                    else {
                        currentGroup = 'runtime';
                    }
                    continue;
                }
                if (line === 'end') {
                    currentGroup = 'runtime';
                    continue;
                }
                // gem 'name', '~> 1.0'
                const gemMatch = line.match(/^gem\s+['"]([^'"]+)['"]\s*(?:,\s*['"]([^'"]+)['"])?/);
                if (gemMatch) {
                    const dep = {
                        name: gemMatch[1],
                        version: gemMatch[2] ? gemMatch[2].replace(/[~>=<!\s]/g, '').split(',')[0] : undefined,
                        versionConstraint: gemMatch[2],
                        isDev: currentGroup === 'dev',
                        sourceFile: gemfilePath
                    };
                    if (currentGroup === 'dev') {
                        tree.devDependencies.push(dep);
                    }
                    else {
                        tree.dependencies.push(dep);
                    }
                }
            }
            // Try to parse .gemspec for project name/version
            const gemspecs = this.findGemspecs(rootPath);
            for (const specPath of gemspecs) {
                try {
                    const specContent = fs.readFileSync(specPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
                    const nameMatch = specContent.match(/\.name\s*=\s*['"]([^'"]+)['"]/);
                    if (nameMatch) {
                        tree.projectName = nameMatch[1];
                    }
                    const vMatch = specContent.match(/\.version\s*=\s*['"]([^'"]+)['"]/);
                    if (vMatch) {
                        tree.projectVersion = vMatch[1];
                    }
                }
                catch {
                    // ignore
                }
            }
        }
        catch {
            // Ignore parse errors
        }
        return tree;
    }
    static findGemspecs(rootPath) {
        try {
            return fs.readdirSync(rootPath) // nosemgrep: detect-non-literal-fs-filename
                .filter(f => f.endsWith('.gemspec'))
                .map(f => (0, pathValidator_1.safeTryPath)(rootPath, f))
                .filter((f) => f !== null);
        }
        catch {
            return [];
        }
    }
    static extractImports(content) {
        const requires = new Set();
        const requireMatches = content.matchAll(/^require\s+['"]([^'"]+)['"]/gm);
        for (const m of requireMatches) {
            requires.add(m[1].split('/')[0]);
        }
        return [...requires];
    }
}
exports.RubyDependencyParser = RubyDependencyParser;
//# sourceMappingURL=rubyParser.js.map