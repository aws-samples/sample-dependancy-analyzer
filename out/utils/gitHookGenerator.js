"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.GitHookGenerator = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const pathValidator_1 = require("./pathValidator");
class GitHookGenerator {
    static async generatePreCommitHook(workspaceRoot) {
        const gitDir = await this.findGitDir(workspaceRoot);
        if (!gitDir) {
            vscode.window.showWarningMessage('No .git directory found. Is this a git repository?');
            return;
        }
        const hooksDir = (0, pathValidator_1.safePath)(gitDir, 'hooks');
        if (!fs.existsSync(hooksDir)) { // nosemgrep: detect-non-literal-fs-filename
            fs.mkdirSync(hooksDir, { recursive: true }); // nosemgrep: detect-non-literal-fs-filename
        }
        const hookPath = (0, pathValidator_1.safePath)(hooksDir, 'pre-commit');
        const existingHook = fs.existsSync(hookPath) ? fs.readFileSync(hookPath, 'utf-8') : null; // nosemgrep: detect-non-literal-fs-filename
        if (existingHook && existingHook.includes('dependency-impact-check')) {
            const choice = await vscode.window.showWarningMessage('A dependency impact pre-commit hook already exists. Replace it?', 'Replace', 'Cancel');
            if (choice !== 'Replace') {
                return;
            }
        }
        const hookScript = this.buildHookScript(workspaceRoot);
        fs.writeFileSync(hookPath, hookScript, { mode: 0o755 }); // nosemgrep: detect-non-literal-fs-filename
        vscode.window.showInformationMessage(`Pre-commit hook installed at ${hookPath}`, 'View Hook').then(choice => {
            if (choice === 'View Hook') {
                vscode.window.showTextDocument(vscode.Uri.file(hookPath));
            }
        });
    }
    static async removePreCommitHook(workspaceRoot) {
        const gitDir = await this.findGitDir(workspaceRoot);
        if (!gitDir) {
            return;
        }
        const hookPath = (0, pathValidator_1.safePath)(gitDir, 'hooks', 'pre-commit');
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
    static buildHookScript(workspaceRoot) {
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
    static async findGitDir(startPath) {
        let current = startPath;
        for (let i = 0; i < 10; i++) {
            const gitPath = path.join(current, '.git'); // nosemgrep: detect-non-literal-fs-filename, path-join-resolve-traversal
            if (fs.existsSync(gitPath)) { // nosemgrep: detect-non-literal-fs-filename
                const stat = fs.statSync(gitPath); // nosemgrep: detect-non-literal-fs-filename
                if (stat.isDirectory()) {
                    return gitPath;
                }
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
            if (parent === current) {
                break;
            }
            current = parent;
        }
        return null;
    }
}
exports.GitHookGenerator = GitHookGenerator;
//# sourceMappingURL=gitHookGenerator.js.map