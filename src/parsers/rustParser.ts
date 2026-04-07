import * as fs from 'fs';
import * as path from 'path';
import { Dependency, DependencyTree } from './index';
import { safeTryPath } from '../utils/pathValidator';

export class RustDependencyParser {
  static async parse(rootPath: string): Promise<DependencyTree> {
    const tree: DependencyTree = {
      projectName: path.basename(rootPath),
      projectType: 'rust',
      dependencies: [],
      devDependencies: []
    };

    const cargoPath = safeTryPath(rootPath, 'Cargo.toml');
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
    } catch {
      // Ignore parse errors
    }

    return tree;
  }

  private static extractSection(content: string, section: string): string {
    const regex = new RegExp(`\\[${section}\\]([\\s\\S]*?)(?=\\[|$)`, 'i'); // nosemgrep: detect-non-literal-regexp
    const match = content.match(regex);
    return match ? match[1] : '';
  }

  private static parseDepsSection(section: string, sourceFile: string, isDev: boolean): Dependency[] {
    const deps: Dependency[] = [];
    for (const line of section.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('[')) { continue; }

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

  static extractImports(content: string): string[] {
    const imports: string[] = [];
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
