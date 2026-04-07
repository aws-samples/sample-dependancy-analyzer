import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as child_process from 'child_process';
import { safePath } from './pathValidator';

export class GitHookGenerator {
  static async generatePreCommitHook(workspaceRoot: string): Promise<void> {
    const gitDir = await this.findGitDir(workspaceRoot);
    if (!gitDir) {
      vscode.window.showWarningMessage('No .git directory found. Is this a git repository?');
      return;
    }

    const hooksDir = safePath(gitDir, 'hooks');
    if (!fs.existsSync(hooksDir)) { // nosemgrep: detect-non-literal-fs-filename
      fs.mkdirSync(hooksDir, { recursive: true }); // nosemgrep: detect-non-literal-fs-filename
    }

    const hookPath = safePath(hooksDir, 'pre-commit');
    const existingHook = fs.existsSync(hookPath) ? fs.readFileSync(hookPath, 'utf-8') : null; // nosemgrep: detect-non-literal-fs-filename

    if (existingHook && existingHook.includes('dependency-impact-check')) {
      const choice = await vscode.window.showWarningMessage(
        'A dependency impact pre-commit hook already exists. Replace it?',
        'Replace', 'Cancel'
      );
      if (choice !== 'Replace') { return; }
    }

    const hookScript = this.buildHookScript(workspaceRoot);
    fs.writeFileSync(hookPath, hookScript, { mode: 0o755 }); // nosemgrep: detect-non-literal-fs-filename

    vscode.window.showInformationMessage(
      `Pre-commit hook installed at ${hookPath}`,
      'View Hook'
    ).then(choice => {
      if (choice === 'View Hook') {
        vscode.window.showTextDocument(vscode.Uri.file(hookPath));
      }
    });
  }

  static async removePreCommitHook(workspaceRoot: string): Promise<void> {
    const gitDir = await this.findGitDir(workspaceRoot);
    if (!gitDir) { return; }

    const hookPath = safePath(gitDir, 'hooks', 'pre-commit');
    if (!fs.existsSync(hookPath)) { // nosemgrep: detect-non-literal-fs-filename
      vscode.window.showInformationMessage('No pre-commit hook found.');
      return;
    }

    const content = fs.readFileSync(hookPath, 'utf-8'); // nosemgrep: detect-non-literal-fs-filename
    if (!content.includes('dependency-impact-check')) {
      vscode.window.showWarningMessage('The existing pre-commit hook was not created by this extension. Not removing.');
      return;
    }

    fs.unlinkSync(hookPath); // nosemgrep: detect-non-literal-fs-filename
    vscode.window.showInformationMessage('Pre-commit hook removed.');
  }

  private static buildHookScript(workspaceRoot: string): string {
    const relWorkspace = workspaceRoot.replace(/'/g, "'\\''");
    return `#!/bin/sh
# dependency-impact-check — installed by Dependency Impact Analyzer VS Code extension
# This hook checks for breaking changes in your modified files before committing.

set -e

echo "\\n[Dependency Impact] Checking for breaking changes...\\n"

# Get staged .py, .ts, .js, .java files
STAGED_FILES=$(git diff --cached --name-only --diff-filter=ACM | grep -E '\\.(py|ts|tsx|js|jsx|java)$' || true)

if [ -z "$STAGED_FILES" ]; then
  echo "[Dependency Impact] No relevant files staged. Skipping.\\n"
  exit 0
fi

# Count changed symbols using git diff
CHANGED=$(git diff --cached --unified=0 | grep '^[+-]' | grep -E '(def |class |function |export (const|function|class))' | wc -l | tr -d ' ')

if [ "$CHANGED" -gt "0" ]; then
  echo "[Dependency Impact] Found $CHANGED symbol signature change(s) in staged files."
  echo ""
  echo "Staged files with potential impact:"
  for FILE in $STAGED_FILES; do
    echo "  - $FILE"
  done
  echo ""
  echo "Run 'Dependency Impact: Analyze Impact' in VS Code to review impacts."
  echo ""

  # Check if SKIP_IMPACT_CHECK env var is set to bypass
  if [ "\${SKIP_IMPACT_CHECK}" = "1" ]; then
    echo "[Dependency Impact] SKIP_IMPACT_CHECK=1, proceeding with commit.\\n"
    exit 0
  fi

  # Warn but don't block by default (set BLOCK_ON_IMPACT=1 to block)
  if [ "\${BLOCK_ON_IMPACT}" = "1" ]; then
    echo "[Dependency Impact] BLOCK_ON_IMPACT=1: Commit blocked. Fix impacts or set SKIP_IMPACT_CHECK=1 to bypass.\\n"
    exit 1
  fi

  echo "[Dependency Impact] Warning only (set BLOCK_ON_IMPACT=1 to block commits).\\n"
fi

exit 0
`;
  }

  private static async findGitDir(startPath: string): Promise<string | null> {
    let current = startPath;
    for (let i = 0; i < 10; i++) {
      const gitPath = path.join(current, '.git'); // nosemgrep: detect-non-literal-fs-filename, path-join-resolve-traversal
      if (fs.existsSync(gitPath)) { // nosemgrep: detect-non-literal-fs-filename
        const stat = fs.statSync(gitPath); // nosemgrep: detect-non-literal-fs-filename
        if (stat.isDirectory()) { return gitPath; }
        // Handle git worktrees where .git is a file
        if (stat.isFile()) {
          const content = fs.readFileSync(gitPath, 'utf-8').trim(); // nosemgrep: detect-non-literal-fs-filename
          const match = content.match(/^gitdir:\s*(.+)$/);
          if (match) {
            const resolved = path.resolve(current, match[1].trim()); // nosemgrep: path-join-resolve-traversal
            const normalizedStart = path.resolve(startPath); // nosemgrep: path-join-resolve-traversal
            // Allow gitdir if it is within workspace root
            if (resolved.startsWith(normalizedStart + path.sep) || resolved === normalizedStart) {
              return resolved;
            }
            // Allow absolute paths without traversal (legitimate worktrees)
            if (path.isAbsolute(match[1].trim()) && !match[1].includes('..')) {
              return resolved;
            }
            // Reject relative gitdir paths that escape workspace root
            return null;
          }
        }
      }
      const parent = path.dirname(current);
      if (parent === current) { break; }
      current = parent;
    }
    return null;
  }
}
