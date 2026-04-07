import * as fs from 'fs';
import * as path from 'path';
import { Dependency, DependencyTree } from './index';
import { safeTryPath } from '../utils/pathValidator';

export class RubyDependencyParser {
  static async parse(rootPath: string): Promise<DependencyTree> {
    const tree: DependencyTree = {
      projectName: path.basename(rootPath),
      projectType: 'ruby',
      dependencies: [],
      devDependencies: []
    };

    const gemfilePath = safeTryPath(rootPath, 'Gemfile');
    if (!gemfilePath || !fs.existsSync(gemfilePath)) { // nosemgrep: detect-non-literal-fs-filename
      return tree;
    }

    try {
      const content = fs.readFileSync(gemfilePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename

      let currentGroup = 'runtime';

      for (const rawLine of content.split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) { continue; }

        // Group detection: group :test, :development do
        const groupMatch = line.match(/^group\s+(.*?)\s+do/);
        if (groupMatch) {
          const groups = groupMatch[1].replace(/[:\s]/g, ' ').trim();
          if (groups.includes('test') || groups.includes('development')) {
            currentGroup = 'dev';
          } else {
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
          const dep: Dependency = {
            name: gemMatch[1],
            version: gemMatch[2] ? gemMatch[2].replace(/[~>=<!\s]/g, '').split(',')[0] : undefined,
            versionConstraint: gemMatch[2],
            isDev: currentGroup === 'dev',
            sourceFile: gemfilePath
          };
          if (currentGroup === 'dev') {
            tree.devDependencies.push(dep);
          } else {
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
          if (nameMatch) { tree.projectName = nameMatch[1]; }
          const vMatch = specContent.match(/\.version\s*=\s*['"]([^'"]+)['"]/);
          if (vMatch) { tree.projectVersion = vMatch[1]; }
        } catch {
          // ignore
        }
      }
    } catch {
      // Ignore parse errors
    }

    return tree;
  }

  private static findGemspecs(rootPath: string): string[] {
    try {
      return fs.readdirSync(rootPath) // nosemgrep: detect-non-literal-fs-filename
        .filter(f => f.endsWith('.gemspec'))
        .map(f => safeTryPath(rootPath, f))
        .filter((f): f is string => f !== null);
    } catch {
      return [];
    }
  }

  static extractImports(content: string): string[] {
    const requires = new Set<string>();
    const requireMatches = content.matchAll(/^require\s+['"]([^'"]+)['"]/gm);
    for (const m of requireMatches) {
      requires.add(m[1].split('/')[0]);
    }
    return [...requires];
  }
}
