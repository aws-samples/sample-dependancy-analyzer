import * as fs from 'fs';
import * as path from 'path';
import { Dependency, DependencyTree } from './index';
import { safeTryPath } from '../utils/pathValidator';

export class PythonDependencyParser {
  static async parse(rootPath: string): Promise<DependencyTree> {
    const tree: DependencyTree = {
      projectName: path.basename(rootPath),
      projectType: 'python',
      dependencies: [],
      devDependencies: []
    };

    // Try pyproject.toml first (modern Python projects)
    const pyprojectPath = safeTryPath(rootPath, 'pyproject.toml');
    if (pyprojectPath && fs.existsSync(pyprojectPath)) { // nosemgrep: detect-non-literal-fs-filename
      const parsed = this.parsePyproject(pyprojectPath);
      tree.dependencies.push(...parsed.deps);
      tree.devDependencies.push(...parsed.devDeps);
      tree.projectName = parsed.name || tree.projectName;
      tree.projectVersion = parsed.version;
      return tree;
    }

    // Try requirements.txt
    const requirementsPath = safeTryPath(rootPath, 'requirements.txt');
    if (requirementsPath && fs.existsSync(requirementsPath)) { // nosemgrep: detect-non-literal-fs-filename
      tree.dependencies.push(...this.parseRequirements(requirementsPath));
    }

    // Try dev requirements
    const devRequirementsFiles = ['requirements-dev.txt', 'requirements_dev.txt', 'dev-requirements.txt'];
    for (const fname of devRequirementsFiles) {
      const devPath = safeTryPath(rootPath, fname);
      if (devPath && fs.existsSync(devPath)) { // nosemgrep: detect-non-literal-fs-filename
        const devDeps = this.parseRequirements(devPath).map(d => ({ ...d, isDev: true }));
        tree.devDependencies.push(...devDeps);
        break;
      }
    }

    // Try Pipfile
    const pipfilePath = safeTryPath(rootPath, 'Pipfile');
    if (pipfilePath && fs.existsSync(pipfilePath) && tree.dependencies.length === 0) { // nosemgrep: detect-non-literal-fs-filename
      const parsed = this.parsePipfile(pipfilePath);
      tree.dependencies.push(...parsed.deps);
      tree.devDependencies.push(...parsed.devDeps);
    }

    // Try setup.py / setup.cfg
    const setupPyPath = safeTryPath(rootPath, 'setup.py');
    if (setupPyPath && fs.existsSync(setupPyPath) && tree.dependencies.length === 0) { // nosemgrep: detect-non-literal-fs-filename
      tree.dependencies.push(...this.parseSetupPy(setupPyPath));
    }

    return tree;
  }

  private static parseRequirements(filePath: string): Dependency[] {
    const deps: Dependency[] = [];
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
    } catch {
      // Ignore parse errors
    }
    return deps;
  }

  private static parseRequirementLine(line: string, sourceFile: string): Dependency | null {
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

  private static parsePyproject(filePath: string): { deps: Dependency[]; devDeps: Dependency[]; name?: string; version?: string } {
    const deps: Dependency[] = [];
    const devDeps: Dependency[] = [];
    let name: string | undefined;
    let version: string | undefined;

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
    } catch {
      // Ignore parse errors
    }

    return { deps, devDeps, name, version };
  }

  private static parsePipfile(filePath: string): { deps: Dependency[]; devDeps: Dependency[] } {
    const deps: Dependency[] = [];
    const devDeps: Dependency[] = [];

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
            const dep: Dependency = {
              name: match[1],
              version: match[2] !== '*' ? match[2].replace(/[><=!~]/g, '') : undefined,
              versionConstraint: match[2] !== '*' ? match[2] : undefined,
              isDev: inDevPackages,
              sourceFile: filePath
            };
            if (inDevPackages) {
              devDeps.push(dep);
            } else {
              deps.push(dep);
            }
          }
        }
      }
    } catch {
      // Ignore parse errors
    }

    return { deps, devDeps };
  }

  private static parseSetupPy(filePath: string): Dependency[] {
    const deps: Dependency[] = [];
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
    } catch {
      // Ignore parse errors
    }
    return deps;
  }
}
