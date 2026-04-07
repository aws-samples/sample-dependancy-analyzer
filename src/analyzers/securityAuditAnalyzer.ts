import * as vscode from 'vscode';
import * as child_process from 'child_process';
import * as path from 'path';
import { DependencyTree } from '../parsers/index';

export type VulnerabilitySeverity = 'critical' | 'high' | 'moderate' | 'low' | 'info';

export interface Vulnerability {
  packageName: string;
  severity: VulnerabilitySeverity;
  title: string;
  description: string;
  fixedIn?: string;
  cve?: string;
  url?: string;
}

export interface AuditResult {
  vulnerabilities: Vulnerability[];
  totalCount: number;
  criticalCount: number;
  highCount: number;
  moderateCount: number;
  lowCount: number;
  auditTool: string;
  error?: string;
}

export class SecurityAuditAnalyzer {
  async runAudit(workspaceRoot: string, tree: DependencyTree): Promise<AuditResult> {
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

  private async runNpmAudit(workspaceRoot: string): Promise<AuditResult> {
    const output = await this.exec('npm audit --json', workspaceRoot);
    if (!output) {
      return this.emptyResult('npm audit', 'npm audit not available or no package-lock.json found');
    }

    try {
      const data = JSON.parse(output);
      const vulns: Vulnerability[] = [];

      // npm audit v2+ format
      if (data.vulnerabilities) {
        for (const [pkgName, vuln] of Object.entries(data.vulnerabilities as Record<string, any>)) {
          const severity = vuln.severity as VulnerabilitySeverity;
          for (const via of (vuln.via || []) as any[]) {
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
    } catch {
      return this.emptyResult('npm audit', 'Failed to parse npm audit output');
    }
  }

  private async runPipAudit(workspaceRoot: string): Promise<AuditResult> {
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
      const vulns: Vulnerability[] = [];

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
      } else if (tool === 'safety' && Array.isArray(data)) {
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
    } catch {
      return this.emptyResult(tool, 'Failed to parse audit output');
    }
  }

  private async runCargoAudit(workspaceRoot: string): Promise<AuditResult> {
    const output = await this.exec('cargo audit --json', workspaceRoot);
    if (!output) {
      return this.emptyResult('cargo audit', 'cargo-audit not installed. Run: cargo install cargo-audit');
    }

    try {
      const data = JSON.parse(output);
      const vulns: Vulnerability[] = [];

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
    } catch {
      return this.emptyResult('cargo audit', 'Failed to parse cargo audit output');
    }
  }

  private buildResult(vulns: Vulnerability[], tool: string): AuditResult {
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

  private emptyResult(tool: string, error?: string): AuditResult {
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

  private mapPipSeverity(s: string): VulnerabilitySeverity {
    switch (s.toLowerCase()) {
      case 'critical': return 'critical';
      case 'high': return 'high';
      case 'medium': case 'moderate': return 'moderate';
      default: return 'low';
    }
  }

  private mapRustSeverity(cvss?: number): VulnerabilitySeverity {
    if (!cvss) { return 'moderate'; }
    if (cvss >= 9.0) { return 'critical'; }
    if (cvss >= 7.0) { return 'high'; }
    if (cvss >= 4.0) { return 'moderate'; }
    return 'low';
  }

  private exec(command: string, cwd: string): Promise<string | null> {
    return new Promise((resolve) => {
      child_process.exec(command, { cwd, maxBuffer: 1024 * 1024 * 10 }, (err, stdout) => {
        resolve(stdout || null);
      });
    });
  }
}
