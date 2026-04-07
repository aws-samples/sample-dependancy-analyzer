export { PythonDependencyParser } from './pythonParser';
export { JavaDependencyParser } from './javaParser';
export { NodeDependencyParser } from './nodeParser';
export { GoDependencyParser } from './goParser';
export { RustDependencyParser } from './rustParser';
export { CSharpDependencyParser } from './csharpParser';
export { RubyDependencyParser } from './rubyParser';

export interface Dependency {
  name: string;
  version?: string;
  versionConstraint?: string;
  scope?: string;
  isDev?: boolean;
  isPeer?: boolean;
  sourceFile: string;
}

export interface DependencyTree {
  projectName: string;
  projectVersion?: string;
  projectType: string;
  dependencies: Dependency[];
  devDependencies: Dependency[];
}
