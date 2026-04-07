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
exports.SecurityAuditAnalyzer = void 0;
const child_process = __importStar(require("child_process"));
class SecurityAuditAnalyzer {
    async runAudit(workspaceRoot, tree) {
        switch (tree.projectType) {
            case 'nodejs':
                return this.runNpmAudit(workspaceRoot);
            case 'python':
                return this.runPipAudit(workspaceRoot);
            case 'rust':
                return this.runCargoAudit(workspaceRoot);
            default:
                return this.emptyResult('unsupported');
        }
    }
    async runNpmAudit(workspaceRoot) {
        const output = await this.exec('npm audit --json', workspaceRoot);
        if (!output) {
            return this.emptyResult('npm audit', 'npm audit not available or no package-lock.json found');
        }
        try {
            const data = JSON.parse(output);
            const vulns = [];
            // npm audit v2+ format
            if (data.vulnerabilities) {
                for (const [pkgName, vuln] of Object.entries(data.vulnerabilities)) {
                    const severity = vuln.severity;
                    for (const via of (vuln.via || [])) {
                        if (typeof via === 'object') {
                            vulns.push({
                                packageName: pkgName,
                                severity,
                                title: via.title || via.name || `Vulnerability in ${pkgName}`,
                                description: via.title || '',
                                fixedIn: vuln.fixAvailable?.version,
                                cve: via.cve?.[0],
                                url: via.url
                            });
                            break; // one per package to avoid duplication
                        }
                    }
                    // If no 'via' objects, create a generic entry
                    if (!vulns.find(v => v.packageName === pkgName)) {
                        vulns.push({
                            packageName: pkgName,
                            severity,
                            title: `${severity} severity vulnerability in ${pkgName}`,
                            description: `${pkgName} has a known vulnerability`,
                            fixedIn: typeof vuln.fixAvailable === 'object' ? vuln.fixAvailable.version : undefined
                        });
                    }
                }
            }
            return this.buildResult(vulns, 'npm audit');
        }
        catch {
            return this.emptyResult('npm audit', 'Failed to parse npm audit output');
        }
    }
    async runPipAudit(workspaceRoot) {
        // Try pip-audit first, then safety
        let output = await this.exec('pip-audit --format=json', workspaceRoot);
        let tool = 'pip-audit';
        if (!output) {
            output = await this.exec('safety check --json', workspaceRoot);
            tool = 'safety';
        }
        if (!output) {
            return this.emptyResult('pip-audit', 'pip-audit or safety not installed. Run: pip install pip-audit');
        }
        try {
            const data = JSON.parse(output);
            const vulns = [];
            if (tool === 'pip-audit' && Array.isArray(data)) {
                for (const pkg of data) {
                    for (const vuln of (pkg.vulns || [])) {
                        vulns.push({
                            packageName: pkg.name,
                            severity: this.mapPipSeverity(vuln.fix_versions ? 'moderate' : 'high'),
                            title: vuln.id,
                            description: vuln.description || '',
                            fixedIn: vuln.fix_versions?.[0],
                            cve: vuln.id.startsWith('CVE') ? vuln.id : undefined
                        });
                    }
                }
            }
            else if (tool === 'safety' && Array.isArray(data)) {
                for (const item of data) {
                    vulns.push({
                        packageName: item[0],
                        severity: 'high',
                        title: `${item[0]} vulnerability`,
                        description: item[3] || '',
                        fixedIn: item[4] || undefined,
                        cve: item[2] || undefined
                    });
                }
            }
            return this.buildResult(vulns, tool);
        }
        catch {
            return this.emptyResult(tool, 'Failed to parse audit output');
        }
    }
    async runCargoAudit(workspaceRoot) {
        const output = await this.exec('cargo audit --json', workspaceRoot);
        if (!output) {
            return this.emptyResult('cargo audit', 'cargo-audit not installed. Run: cargo install cargo-audit');
        }
        try {
            const data = JSON.parse(output);
            const vulns = [];
            for (const vuln of (data.vulnerabilities?.list || [])) {
                vulns.push({
                    packageName: vuln.package?.name || 'unknown',
                    severity: this.mapRustSeverity(vuln.advisory?.cvss),
                    title: vuln.advisory?.title || 'Known vulnerability',
                    description: vuln.advisory?.description || '',
                    fixedIn: vuln.versions?.patched?.[0],
                    cve: vuln.advisory?.id,
                    url: vuln.advisory?.url
                });
            }
            return this.buildResult(vulns, 'cargo audit');
        }
        catch {
            return this.emptyResult('cargo audit', 'Failed to parse cargo audit output');
        }
    }
    buildResult(vulns, tool) {
        return {
            vulnerabilities: vulns,
            totalCount: vulns.length,
            criticalCount: vulns.filter(v => v.severity === 'critical').length,
            highCount: vulns.filter(v => v.severity === 'high').length,
            moderateCount: vulns.filter(v => v.severity === 'moderate').length,
            lowCount: vulns.filter(v => v.severity === 'low').length,
            auditTool: tool
        };
    }
    emptyResult(tool, error) {
        return {
            vulnerabilities: [],
            totalCount: 0,
            criticalCount: 0,
            highCount: 0,
            moderateCount: 0,
            lowCount: 0,
            auditTool: tool,
            error
        };
    }
    mapPipSeverity(s) {
        switch (s.toLowerCase()) {
            case 'critical': return 'critical';
            case 'high': return 'high';
            case 'medium':
            case 'moderate': return 'moderate';
            default: return 'low';
        }
    }
    mapRustSeverity(cvss) {
        if (!cvss) {
            return 'moderate';
        }
        if (cvss >= 9.0) {
            return 'critical';
        }
        if (cvss >= 7.0) {
            return 'high';
        }
        if (cvss >= 4.0) {
            return 'moderate';
        }
        return 'low';
    }
    exec(command, cwd) {
        return new Promise((resolve) => {
            child_process.exec(command, { cwd, maxBuffer: 1024 * 1024 * 10 }, (err, stdout) => {
                resolve(stdout || null);
            });
        });
    }
}
exports.SecurityAuditAnalyzer = SecurityAuditAnalyzer;
//# sourceMappingURL=securityAuditAnalyzer.js.map