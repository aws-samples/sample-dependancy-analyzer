import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { safeTryPath } from './utils/pathValidator';

export type ProjectType = 'python' | 'java' | 'nodejs' | 'go' | 'rust' | 'csharp' | 'ruby' | 'unknown';

export interface ProjectInfo {
  type: ProjectType;
  rootPath: string;
  dependencyFiles: string[];
}

export class ProjectDetector {
  private static readonly DEPENDENCY_FILES: Record<ProjectType, string[]> = {
    python: ['requirements.txt', 'Pipfile', 'pyproject.toml', 'setup.py', 'setup.cfg'],
    java: ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle'],
    nodejs: ['package.json'],
    go: ['go.mod'],
    rust: ['Cargo.toml'],
    csharp: [], // detected via glob for *.csproj
    ruby: ['Gemfile'],
    unknown: []
  };

  static async detectProject(workspaceRoot: string): Promise<ProjectInfo> {
    const foundFiles: { type: ProjectType; files: string[] }[] = [];

    for (const [type, fileNames] of Object.entries(this.DEPENDENCY_FILES)) {
      if (type === 'unknown') { continue; }
      const existing: string[] = [];
      for (const fileName of fileNames) {
        const filePath = safeTryPath(workspaceRoot, fileName);
        if (filePath && fs.existsSync(filePath)) { existing.push(filePath); } // nosemgrep: detect-non-literal-fs-filename
      }
      if (existing.length > 0) {
        foundFiles.push({ type: type as ProjectType, files: existing });
      }
    }

    // C# detection: look for .csproj files
    try {
      const entries = fs.readdirSync(workspaceRoot); // nosemgrep: detect-non-literal-fs-filename
      const csprojFiles = entries
        .filter((f: string) => f.endsWith('.csproj'))
        .map((f: string) => safeTryPath(workspaceRoot, f))
        .filter((f): f is string => f !== null);
      if (csprojFiles.length > 0) {
        foundFiles.push({ type: 'csharp', files: csprojFiles });
      }
    } catch {
      // ignore
    }

    if (foundFiles.length === 0) {
      return { type: 'unknown', rootPath: workspaceRoot, dependencyFiles: [] };
    }

    foundFiles.sort((a, b) => b.files.length - a.files.length);
    const primary = foundFiles[0];
    return { type: primary.type, rootPath: workspaceRoot, dependencyFiles: primary.files };
  }

  static detectFromFile(filePath: string): ProjectType {
    const ext = path.extname(filePath).toLowerCase();
    const basename = path.basename(filePath).toLowerCase();

    if (ext === '.py') { return 'python'; }
    if (ext === '.java') { return 'java'; }
    if (ext === '.js' || ext === '.ts' || ext === '.jsx' || ext === '.tsx' || basename === 'package.json') { return 'nodejs'; }
    if (ext === '.go' || basename === 'go.mod') { return 'go'; }
    if (ext === '.rs' || basename === 'cargo.toml') { return 'rust'; }
    if (ext === '.cs' || ext === '.csproj') { return 'csharp'; }
    if (ext === '.rb' || basename === 'gemfile') { return 'ruby'; }
    if (basename === 'pom.xml' || basename === 'build.gradle' || basename === 'build.gradle.kts') { return 'java'; }
    if (basename === 'requirements.txt' || basename === 'pipfile' || basename === 'pyproject.toml') { return 'python'; }
    return 'unknown';
  }

  static async findWorkspaceRoot(filePath: string): Promise<string | undefined> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders) { return undefined; }
    for (const folder of workspaceFolders) {
      if (filePath.startsWith(folder.uri.fsPath)) { return folder.uri.fsPath; }
    }
    return workspaceFolders[0]?.uri.fsPath;
  }

  static getLanguageIdForType(type: ProjectType): string[] {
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
