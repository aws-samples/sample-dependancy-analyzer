import * as fs from 'fs';
import * as path from 'path';
import { Dependency, DependencyTree } from './index';
import { safeTryPath } from '../utils/pathValidator';

export class NodeDependencyParser {
  static async parse(rootPath: string): Promise<DependencyTree> {
    const tree: DependencyTree = {
      projectName: path.basename(rootPath),
      projectType: 'nodejs',
      dependencies: [],
      devDependencies: []
    };

    const packageJsonPath = safeTryPath(rootPath, 'package.json');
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
        tree.dependencies.push(this.buildDep(name, version as string, packageJsonPath, false));
      }

      // Peer dependencies
      for (const [name, version] of Object.entries(pkg.peerDependencies || {})) {
        tree.dependencies.push(this.buildDep(name, version as string, packageJsonPath, false, true));
      }

      // Dev dependencies
      for (const [name, version] of Object.entries(pkg.devDependencies || {})) {
        tree.devDependencies.push(this.buildDep(name, version as string, packageJsonPath, true));
      }
    } catch {
      // Ignore parse errors
    }

    return tree;
  }

  private static buildDep(
    name: string,
    version: string,
    sourceFile: string,
    isDev: boolean,
    isPeer = false
  ): Dependency {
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

  static parseImportsFromFile(content: string): string[] {
    const imports: string[] = [];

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
