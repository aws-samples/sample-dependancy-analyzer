import * as fs from 'fs';
import * as path from 'path';
import { Dependency, DependencyTree } from './index';
import { safeTryPath } from '../utils/pathValidator';

export class GoDependencyParser {
  static async parse(rootPath: string): Promise<DependencyTree> {
    const tree: DependencyTree = {
      projectName: path.basename(rootPath),
      projectType: 'go',
      dependencies: [],
      devDependencies: []
    };

    const goModPath = safeTryPath(rootPath, 'go.mod');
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
            if (!trimmed || trimmed.startsWith('//')) { continue; }
            const dep = this.parseRequireLine(trimmed, goModPath);
            if (dep) {
              // indirect deps treated as dev/test
              if (trimmed.includes('// indirect')) {
                tree.devDependencies.push({ ...dep, isDev: true });
              } else {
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
    } catch {
      // Ignore parse errors
    }

    return tree;
  }

  private static parseRequireLine(line: string, sourceFile: string): Dependency | null {
    // Format: github.com/pkg/name v1.2.3 // optional comment
    const match = line.match(/^(\S+)\s+(v[\d.]+\S*)/);
    if (!match) { return null; }
    return {
      name: match[1],
      version: match[2],
      versionConstraint: match[2],
      sourceFile
    };
  }

  static extractImports(content: string): string[] {
    const imports: string[] = [];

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
        if (m) { imports.push(m[1]); }
      }
    }

    return imports;
  }
}
