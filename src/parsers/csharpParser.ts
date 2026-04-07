import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { Dependency, DependencyTree } from './index';
import { safeTryPath } from '../utils/pathValidator';

export class CSharpDependencyParser {
  static async parse(rootPath: string): Promise<DependencyTree> {
    const tree: DependencyTree = {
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
        let m: RegExpExecArray | null;
        while ((m = pkgRefRegex.exec(content)) !== null) {
          const name = m[1];
          const version = m[2];
          const isTest = this.isTestPackage(name);
          const dep: Dependency = {
            name,
            version,
            versionConstraint: version,
            isDev: isTest,
            sourceFile: csprojPath
          };
          if (isTest) {
            tree.devDependencies.push(dep);
          } else {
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
            const dep: Dependency = {
              name,
              version: versionInner[1],
              versionConstraint: versionInner[1],
              isDev: isTest,
              sourceFile: csprojPath
            };
            if (isTest) {
              tree.devDependencies.push(dep);
            } else {
              tree.dependencies.push(dep);
            }
          }
        }
      } catch {
        // Ignore parse errors
      }
    }

    return tree;
  }

  private static isTestPackage(name: string): boolean {
    const testPkgs = ['xunit', 'nunit', 'mstest', 'moq', 'fluentassertions', 'shouldly', 'specflow', 'coverlet'];
    return testPkgs.some(t => name.toLowerCase().includes(t));
  }

  private static async findCsprojFiles(rootPath: string): Promise<string[]> {
    try {
      // Use vscode workspace API (respects excludePatterns)
      const uris = await vscode.workspace.findFiles(
        new vscode.RelativePattern(rootPath, '**/*.csproj'),
        '{**/node_modules/**,**/bin/**,**/obj/**}',
        10
      );
      return uris.map(u => u.fsPath);
    } catch {
      // Fallback: scan root directory only
      try {
        return fs.readdirSync(rootPath) // nosemgrep: detect-non-literal-fs-filename
          .filter((f: string) => f.endsWith('.csproj'))
          .map((f: string) => safeTryPath(rootPath, f))
          .filter((f): f is string => f !== null);
      } catch {
        return [];
      }
    }
  }

  static extractImports(content: string): string[] {
    const usings = new Set<string>();
    const usingMatches = content.matchAll(/^using\s+([A-Za-z][A-Za-z0-9.]*)\s*;/gm);
    for (const m of usingMatches) {
      usings.add(m[1].split('.')[0]);
    }
    return [...usings];
  }
}
