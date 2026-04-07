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
exports.GitDiffAnalyzer = void 0;
const child_process = __importStar(require("child_process"));
const path = __importStar(require("path"));
const pathValidator_1 = require("../utils/pathValidator");
class GitDiffAnalyzer {
    /**
     * Get files changed since last commit (or against a branch).
     */
    static async getChangedFiles(workspaceRoot, baseBranch) {
        const base = baseBranch || 'HEAD';
        const diffCommand = `git diff ${base} --name-status --diff-filter=ACDMRT`;
        const output = await this.runGit(diffCommand, workspaceRoot);
        if (!output) {
            return [];
        }
        const changes = [];
        for (const line of output.split('\n')) {
            if (!line.trim()) {
                continue;
            }
            const parts = line.split('\t');
            const status = parts[0].trim();
            const filePath = (0, pathValidator_1.safeTryPath)(workspaceRoot, parts[parts.length - 1].trim()) ?? path.join(workspaceRoot, parts[parts.length - 1].trim()); // nosemgrep: path-join-resolve-traversal
            changes.push({
                filePath,
                additions: 0,
                deletions: 0,
                changedLines: [],
                isNewFile: status === 'A',
                isDeletedFile: status === 'D',
                isRenamed: status.startsWith('R'),
                oldPath: status.startsWith('R') ? ((0, pathValidator_1.safeTryPath)(workspaceRoot, parts[1]) ?? undefined) : undefined
            });
        }
        // Get line-level diff for each changed file
        for (const change of changes) {
            if (change.isDeletedFile) {
                continue;
            }
            const relPath = path.relative(workspaceRoot, change.filePath);
            const numstat = await this.runGit(`git diff ${base} --numstat -- "${relPath}"`, workspaceRoot);
            if (numstat) {
                const m = numstat.trim().match(/^(\d+)\s+(\d+)/);
                if (m) {
                    change.additions = parseInt(m[1], 10);
                    change.deletions = parseInt(m[2], 10);
                }
            }
            change.changedLines = await this.getChangedLineNumbers(workspaceRoot, relPath, base);
        }
        return changes;
    }
    /**
     * Returns line numbers that were changed between base and working tree.
     */
    static async getChangedLineNumbers(workspaceRoot, relFilePath, base = 'HEAD') {
        const output = await this.runGit(`git diff ${base} -U0 -- "${relFilePath}"`, workspaceRoot);
        if (!output) {
            return [];
        }
        const lines = [];
        // Parse @@ -oldStart,oldCount +newStart,newCount @@ headers
        const hunkRegex = /^@@\s+-\d+(?:,\d+)?\s+\+(\d+)(?:,(\d+))?\s+@@/gm;
        let m;
        while ((m = hunkRegex.exec(output)) !== null) {
            const start = parseInt(m[1], 10);
            const count = m[2] !== undefined ? parseInt(m[2], 10) : 1;
            for (let i = start; i < start + Math.max(count, 1); i++) {
                lines.push(i - 1); // convert to 0-based
            }
        }
        return lines;
    }
    /**
     * Get the content of a file at HEAD (before current changes).
     */
    static async getFileAtHead(workspaceRoot, relFilePath) {
        return this.runGit(`git show HEAD:"${relFilePath}"`, workspaceRoot);
    }
    /**
     * Detect symbol changes by comparing HEAD content vs current file content.
     */
    static async detectSymbolChangesFromGit(document, workspaceRoot, extractSymbolsFn) {
        const relPath = path.relative(workspaceRoot, document.uri.fsPath);
        const oldContent = await this.getFileAtHead(workspaceRoot, relPath);
        if (oldContent === null) {
            // New file — all symbols are "added"
            const newSymbols = extractSymbolsFn(document.getText(), document.languageId, document.uri.fsPath);
            return newSymbols.map(s => ({ symbol: s, changeType: 'added', newSignature: s.signature }));
        }
        const oldSymbols = extractSymbolsFn(oldContent, document.languageId, document.uri.fsPath);
        const newSymbols = extractSymbolsFn(document.getText(), document.languageId, document.uri.fsPath);
        return this.diffSymbols(oldSymbols, newSymbols);
    }
    static diffSymbols(oldSymbols, newSymbols) {
        const changes = [];
        const oldMap = new Map(oldSymbols.map(s => [`${s.kind}:${s.name}`, s]));
        const newMap = new Map(newSymbols.map(s => [`${s.kind}:${s.name}`, s]));
        for (const [key, oldSym] of oldMap) {
            const newSym = newMap.get(key);
            if (!newSym) {
                changes.push({ symbol: oldSym, changeType: 'removed', oldSignature: oldSym.signature });
            }
            else if (oldSym.signature !== newSym.signature) {
                changes.push({
                    symbol: newSym,
                    changeType: 'modified',
                    oldSignature: oldSym.signature,
                    newSignature: newSym.signature
                });
            }
        }
        for (const [key, newSym] of newMap) {
            if (!oldMap.has(key)) {
                changes.push({ symbol: newSym, changeType: 'added', newSignature: newSym.signature });
            }
        }
        return changes;
    }
    /**
     * Check if the given path is inside a git repository.
     */
    static async isGitRepo(workspaceRoot) {
        const result = await this.runGit('git rev-parse --is-inside-work-tree', workspaceRoot);
        return result?.trim() === 'true';
    }
    /**
     * Get the current branch name.
     */
    static async getCurrentBranch(workspaceRoot) {
        const result = await this.runGit('git rev-parse --abbrev-ref HEAD', workspaceRoot);
        return result?.trim() || null;
    }
    /**
     * Get commit log summary for display.
     */
    static async getRecentCommits(workspaceRoot, count = 5) {
        const result = await this.runGit(`git log --oneline -${count}`, workspaceRoot);
        if (!result) {
            return [];
        }
        return result.trim().split('\n').filter(Boolean);
    }
    static runGit(command, cwd) {
        return new Promise((resolve) => {
            child_process.exec(command, { cwd, maxBuffer: 1024 * 1024 * 5 }, (err, stdout) => {
                if (err) {
                    resolve(null);
                }
                else {
                    resolve(stdout);
                }
            });
        });
    }
}
exports.GitDiffAnalyzer = GitDiffAnalyzer;
//# sourceMappingURL=gitDiffAnalyzer.js.map