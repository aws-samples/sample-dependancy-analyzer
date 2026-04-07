import * as fs from 'fs';
import * as path from 'path';
import { Dependency, DependencyTree } from './index';
import { safeTryPath } from '../utils/pathValidator';

export class JavaDependencyParser {
  static async parse(rootPath: string): Promise<DependencyTree> {
    const tree: DependencyTree = {
      projectName: path.basename(rootPath),
      projectType: 'java',
      dependencies: [],
      devDependencies: []
    };

    const pomPath = safeTryPath(rootPath, 'pom.xml');
    if (pomPath && fs.existsSync(pomPath)) { // nosemgrep: detect-non-literal-fs-filename
      const parsed = this.parsePom(pomPath);
      tree.projectName = parsed.name || tree.projectName;
      tree.projectVersion = parsed.version;
      tree.dependencies.push(...parsed.deps);
      tree.devDependencies.push(...parsed.devDeps);
      return tree;
    }

    // Gradle build files
    const gradlePaths = ['build.gradle', 'build.gradle.kts'];
    for (const gradleFile of gradlePaths) {
      const gradlePath = safeTryPath(rootPath, gradleFile);
      if (gradlePath && fs.existsSync(gradlePath)) { // nosemgrep: detect-non-literal-fs-filename
        const parsed = this.parseGradle(gradlePath);
        tree.projectName = parsed.name || tree.projectName;
        tree.projectVersion = parsed.version;
        tree.dependencies.push(...parsed.deps);
        tree.devDependencies.push(...parsed.devDeps);
        break;
      }
    }

    return tree;
  }

  private static parsePom(filePath: string): {
    deps: Dependency[];
    devDeps: Dependency[];
    name?: string;
    version?: string;
  } {
    const deps: Dependency[] = [];
    const devDeps: Dependency[] = [];
    let name: string | undefined;
    let version: string | undefined;

    try {
      const content = fs.readFileSync(filePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename

      // Extract project info (direct children of <project>)
      const artifactIdMatch = content.match(/<project[^>]*>[\s\S]*?<artifactId>([^<]+)<\/artifactId>/);
      if (artifactIdMatch) {
        name = artifactIdMatch[1].trim();
      }
      const versionMatch = content.match(/<project[^>]*>[\s\S]*?<version>([^<]+)<\/version>/);
      if (versionMatch) {
        version = versionMatch[1].trim();
      }

      // Extract dependencies block
      const depsBlockMatch = content.match(/<dependencies>([\s\S]*?)<\/dependencies>/);
      if (depsBlockMatch) {
        const depsBlock = depsBlockMatch[1];
        const depRegex = /<dependency>([\s\S]*?)<\/dependency>/g;
        let match;

        while ((match = depRegex.exec(depsBlock)) !== null) {
          const depBlock = match[1];
          const groupId = depBlock.match(/<groupId>([^<]+)<\/groupId>/)?.[1]?.trim();
          const artifactId = depBlock.match(/<artifactId>([^<]+)<\/artifactId>/)?.[1]?.trim();
          const depVersion = depBlock.match(/<version>([^<]+)<\/version>/)?.[1]?.trim();
          const scope = depBlock.match(/<scope>([^<]+)<\/scope>/)?.[1]?.trim();

          if (groupId && artifactId) {
            const dep: Dependency = {
              name: `${groupId}:${artifactId}`,
              version: depVersion,
              scope,
              isDev: scope === 'test',
              sourceFile: filePath
            };
            if (scope === 'test') {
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

    return { deps, devDeps, name, version };
  }

  private static parseGradle(filePath: string): {
    deps: Dependency[];
    devDeps: Dependency[];
    name?: string;
    version?: string;
  } {
    const deps: Dependency[] = [];
    const devDeps: Dependency[] = [];
    let name: string | undefined;
    let version: string | undefined;
    const isKts = filePath.endsWith('.kts');

    try {
      const content = fs.readFileSync(filePath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename

      // Extract version
      const versionMatch = isKts
        ? content.match(/version\s*=\s*["']([^"']+)["']/)
        : content.match(/version\s*=?\s*['"]([^'"]+)['"]/);
      if (versionMatch) {
        version = versionMatch[1];
      }

      // Try to get project name from settings.gradle
      const settingsPath = safeTryPath(path.dirname(filePath), 'settings.gradle');
      const settingsKtsPath = safeTryPath(path.dirname(filePath), 'settings.gradle.kts');
      for (const sp of [settingsPath, settingsKtsPath]) {
        if (sp && fs.existsSync(sp)) { // nosemgrep: detect-non-literal-fs-filename
          const settingsContent = fs.readFileSync(sp, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
          const nameMatch = settingsContent.match(/rootProject\.name\s*=\s*["']([^"']+)["']/);
          if (nameMatch) {
            name = nameMatch[1];
            break;
          }
        }
      }

      // Parse dependencies block
      const depsBlockMatch = content.match(/dependencies\s*\{([\s\S]*?)\}/);
      if (depsBlockMatch) {
        const depsBlock = depsBlockMatch[1];

        // Match Groovy/Kotlin DSL dependency declarations
        // e.g. implementation 'group:artifact:version' or implementation("group:artifact:version")
        const depPatterns = [
          /(\w+)\s+["']([^"']+):([^"']+):([^"']+)["']/g,         // Groovy: config 'g:a:v'
          /(\w+)\s*\(\s*["']([^"']+):([^"']+):([^"']+)["']\s*\)/g, // Kotlin: config("g:a:v")
          /(\w+)\s+["']([^"']+):([^"':]+)["']/g,                  // No version: config 'g:a'
          /(\w+)\s*\(\s*["']([^"']+):([^"':]+)["']\s*\)/g          // No version Kotlin
        ];

        for (const pattern of depPatterns) {
          let m;
          while ((m = pattern.exec(depsBlock)) !== null) {
            const configuration = m[1];
            const group = m[2];
            const artifact = m[3];
            const depVersion = m[4];

            const isDevConfig = ['testImplementation', 'testCompile', 'testRuntime',
              'testRuntimeOnly', 'testCompileOnly'].includes(configuration);

            const dep: Dependency = {
              name: `${group}:${artifact}`,
              version: depVersion,
              scope: configuration,
              isDev: isDevConfig,
              sourceFile: filePath
            };

            if (isDevConfig) {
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

    return { deps, devDeps, name, version };
  }
}
