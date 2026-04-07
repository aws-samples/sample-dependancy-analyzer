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
exports.PythonDependencyParser = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const pathValidator_1 = require("../utils/pathValidator");
class PythonDependencyParser {
    static async parse(rootPath) {
        const tree = {
            projectName: path.basename(rootPath),
            projectType: 'python',
            dependencies: [],
            devDependencies: []
        };
        // Try pyproject.toml first (modern Python projects)
        const pyprojectPath = (0, pathValidator_1.safeTryPath)(rootPath, 'pyproject.toml');
        if (pyprojectPath && fs.existsSync(pyprojectPath)) { // nosemgrep: detect-non-literal-fs-filename
            const parsed = this.parsePyproject(pyprojectPath);
            tree.dependencies.push(...parsed.deps);
            tree.devDependencies.push(...parsed.devDeps);
            tree.projectName = parsed.name || tree.projectName;
            tree.projectVersion = parsed.version;
            return tree;
        }
        // Try requirements.txt
        const requirementsPath = (0, pathValidator_1.safeTryPath)(rootPath, 'requirements.txt');
        if (requirementsPath && fs.existsSync(requirementsPath)) { // nosemgrep: detect-non-literal-fs-filename
            tree.dependencies.push(...this.parseRequirements(requirementsPath));
        }
        // Try dev requirements
        const devRequirementsFiles = ['requirements-dev.txt', 'requirements_dev.txt', 'dev-requirements.txt'];
        for (const fname of devRequirementsFiles) {
            const devPath = (0, pathValidator_1.safeTryPath)(rootPath, fname);
            if (devPath && fs.existsSync(devPath)) { // nosemgrep: detect-non-literal-fs-filename
                const devDeps = this.parseRequirements(devPath).map(d => ({ ...d, isDev: true }));
                tree.devDependencies.push(...devDeps);
                break;
            }
        }
        // Try Pipfile
        const pipfilePath = (0, pathValidator_1.safeTryPath)(rootPath, 'Pipfile');
        if (pipfilePath && fs.existsSync(pipfilePath) && tree.dependencies.length === 0) { // nosemgrep: detect-non-literal-fs-filename
            const parsed = this.parsePipfile(pipfilePath);
            tree.dependencies.push(...parsed.deps);
            tree.devDependencies.push(...parsed.devDeps);
        }
        // Try setup.py / setup.cfg
        const setupPyPath = (0, pathValidator_1.safeTryPath)(rootPath, 'setup.py');
        if (setupPyPath && fs.existsSync(setupPyPath) && tree.dependencies.length === 0) { // nosemgrep: detect-non-literal-fs-filename
            tree.dependencies.push(...this.parseSetupPy(setupPyPath));
        }
        return tree;
    }
    static parseRequirements(filePath) {
        const deps = [];
        try {
            const content = fs.readFileSync(filePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            for (const rawLine of content.split('\n')) {
                const line = rawLine.trim();
                if (!line || line.startsWith('#') || line.startsWith('-r') || line.startsWith('--')) {
                    continue;
                }
                // Handle environment markers (e.g., package==1.0 ; python_version >= "3.6")
                const cleanLine = line.split(';')[0].trim();
                const dep = this.parseRequirementLine(cleanLine, filePath);
                if (dep) {
                    deps.push(dep);
                }
            }
        }
        catch {
            // Ignore parse errors
        }
        return deps;
    }
    static parseRequirementLine(line, sourceFile) {
        // Match: package_name[extras]==1.2.3, package>=1.0,<2.0, package~=1.4
        const match = line.match(/^([A-Za-z0-9_.\-]+)(\[.*?\])?\s*([><=!~^*].+)?$/);
        if (!match) {
            return null;
        }
        const name = match[1].trim();
        const constraint = match[3]?.trim();
        const versionMatch = constraint?.match(/[=!<>~^]+\s*([\d.*]+)/);
        return {
            name,
            version: versionMatch ? versionMatch[1] : undefined,
            versionConstraint: constraint,
            sourceFile
        };
    }
    static parsePyproject(filePath) {
        const deps = [];
        const devDeps = [];
        let name;
        let version;
        try {
            const content = fs.readFileSync(filePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            // Extract project name
            const nameMatch = content.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
            if (nameMatch) {
                name = nameMatch[1];
            }
            // Extract project version
            const versionMatch = content.match(/^\s*version\s*=\s*["']([^"']+)["']/m);
            if (versionMatch) {
                version = versionMatch[1];
            }
            // Extract dependencies section
            const depsMatch = content.match(/\[project\].*?dependencies\s*=\s*\[(.*?)\]/s);
            if (depsMatch) {
                const depsBlock = depsMatch[1];
                for (const line of depsBlock.split('\n')) {
                    const clean = line.replace(/['"]/g, '').trim().replace(/,$/, '');
                    if (clean && !clean.startsWith('#')) {
                        const dep = this.parseRequirementLine(clean, filePath);
                        if (dep) {
                            deps.push(dep);
                        }
                    }
                }
            }
            // Extract optional/dev dependencies
            const devDepsMatch = content.match(/\[project\.optional-dependencies\].*?dev\s*=\s*\[(.*?)\]/s) ||
                content.match(/\[tool\.poetry\.dev-dependencies\](.*?)\[/s);
            if (devDepsMatch) {
                const devBlock = devDepsMatch[1];
                for (const line of devBlock.split('\n')) {
                    const clean = line.replace(/['"]/g, '').trim().replace(/,$/, '');
                    if (clean && !clean.startsWith('#') && !clean.startsWith('[')) {
                        const dep = this.parseRequirementLine(clean, filePath);
                        if (dep) {
                            devDeps.push({ ...dep, isDev: true });
                        }
                    }
                }
            }
        }
        catch {
            // Ignore parse errors
        }
        return { deps, devDeps, name, version };
    }
    static parsePipfile(filePath) {
        const deps = [];
        const devDeps = [];
        try {
            const content = fs.readFileSync(filePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            let inDevPackages = false;
            let inPackages = false;
            for (const rawLine of content.split('\n')) {
                const line = rawLine.trim();
                if (line === '[packages]') {
                    inPackages = true;
                    inDevPackages = false;
                    continue;
                }
                if (line === '[dev-packages]') {
                    inDevPackages = true;
                    inPackages = false;
                    continue;
                }
                if (line.startsWith('[')) {
                    inPackages = false;
                    inDevPackages = false;
                    continue;
                }
                if ((inPackages || inDevPackages) && line && !line.startsWith('#')) {
                    const match = line.match(/^([A-Za-z0-9_.\-]+)\s*=\s*["']?([^"'\s]+)["']?/);
                    if (match) {
                        const dep = {
                            name: match[1],
                            version: match[2] !== '*' ? match[2].replace(/[><=!~]/g, '') : undefined,
                            versionConstraint: match[2] !== '*' ? match[2] : undefined,
                            isDev: inDevPackages,
                            sourceFile: filePath
                        };
                        if (inDevPackages) {
                            devDeps.push(dep);
                        }
                        else {
                            deps.push(dep);
                        }
                    }
                }
            }
        }
        catch {
            // Ignore parse errors
        }
        return { deps, devDeps };
    }
    static parseSetupPy(filePath) {
        const deps = [];
        try {
            const content = fs.readFileSync(filePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
            const match = content.match(/install_requires\s*=\s*\[(.*?)\]/s);
            if (match) {
                const block = match[1];
                for (const rawItem of block.split(',')) {
                    const item = rawItem.replace(/['"]/g, '').trim();
                    if (item && !item.startsWith('#')) {
                        const dep = this.parseRequirementLine(item, filePath);
                        if (dep) {
                            deps.push(dep);
                        }
                    }
                }
            }
        }
        catch {
            // Ignore parse errors
        }
        return deps;
    }
}
exports.PythonDependencyParser = PythonDependencyParser;
//# sourceMappingURL=pythonParser.js.map