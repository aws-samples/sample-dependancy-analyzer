# Dependency Impact Analyzer — User Guide

## Table of Contents

1. [Overview](#overview)
2. [Supported Languages](#supported-languages)
3. [Getting Started](#getting-started)
4. [Features](#features)
   - [Real-Time Impact Analysis](#real-time-impact-analysis)
   - [Dependency Tree View](#dependency-tree-view)
   - [Impact Preview Panel](#impact-preview-panel)
   - [Hover & Code Lens](#hover--code-lens)
   - [Git Diff Analysis](#git-diff-analysis)
   - [Transitive Impact Analysis](#transitive-impact-analysis)
   - [Circular Dependency Detection](#circular-dependency-detection)
   - [Dead Code Detection](#dead-code-detection)
   - [Security Audit](#security-audit)
   - [Dependency Graph Visualization](#dependency-graph-visualization)
   - [AI Suggestions (Amazon Bedrock)](#ai-suggestions-amazon-bedrock)
   - [Impact History](#impact-history)
   - [Report Export](#report-export)
   - [PR Description Generator](#pr-description-generator)
   - [Pre-Commit Hook](#pre-commit-hook)
5. [Settings Reference](#settings-reference)
6. [Commands Reference](#commands-reference)
7. [Amazon Bedrock Setup](#amazon-bedrock-setup)
8. [Tips & Troubleshooting](#tips--troubleshooting)

---

## Overview

**Dependency Impact Analyzer** is a VS Code extension that helps you understand the downstream consequences of code changes in real time. When you rename a function, change a method signature, or remove a class, it immediately shows you which other files in your workspace will be affected.

**Key capabilities at a glance:**

- Live impact detection as you type (debounced)
- Symbol usage search across the entire workspace
- Transitive impact chains (A changes → B is affected → C depends on B)
- Circular dependency detection
- Dead code / unused symbol discovery
- Security vulnerability scanning (npm audit, pip-audit, cargo audit)
- Interactive dependency graph
- AI-powered refactoring suggestions via Amazon Bedrock (Claude)
- Impact history log
- HTML/Markdown/JSON report export
- PR description generation
- Git pre-commit hook installation

---

## Supported Languages

| Language | Dependency Files | Symbol Analysis |
|----------|-----------------|-----------------|
| Python | requirements.txt, Pipfile, pyproject.toml, setup.py | functions, classes, methods |
| Java | pom.xml, build.gradle | classes, interfaces, enums, methods |
| JavaScript/TypeScript | package.json | functions, classes, interfaces, arrow functions |
| Go | go.mod | (usage search) |
| Rust | Cargo.toml | (usage search) |
| C# | *.csproj | (usage search) |
| Ruby | Gemfile | (usage search) |

---

## Getting Started

1. **Open a project** in VS Code with one of the supported dependency files (e.g. `package.json`, `requirements.txt`, `go.mod`).
2. The extension **activates automatically** and loads your dependency tree (visible in the Explorer sidebar under "Dependency Impact").
3. **Open any source file** — the extension pre-loads the symbol cache.
4. **Edit a function signature** or **remove a method** — the Impact Preview panel (bottom panel) shows affected files in real time.
5. **Hover** over any function/class/import to see impact or dependency info.

---

## Features

### Real-Time Impact Analysis

As you type, the extension:
1. Extracts symbols (functions, classes, methods) from the current file
2. Compares them to the cached version (or last git commit if git diff mode is on)
3. Searches the workspace for usages of any changed/removed symbols
4. Displays results in:
   - **Problems panel** (errors/warnings/info diagnostics)
   - **Impact Preview** bottom panel (live preview)
   - **Code Lens** inline hints above each affected symbol
   - **Hover tooltip** when you hover over the symbol

**Configure the debounce delay** to avoid analysis on every keystroke:
```json
"dependencyImpact.analysisDelay": 1000
```

**Disable real-time analysis** if you only want on-save:
```json
"dependencyImpact.enableRealTimeAnalysis": false
```

---

### Dependency Tree View

Open the **Explorer** sidebar and find the **Dependency Impact** panel. It shows:
- Your project name and type
- **Runtime Dependencies** — production dependencies
- **Dev Dependencies** — development/test dependencies

**Refresh** the tree using the refresh icon in the panel title or via:
> Command Palette → `Dependency Impact: Refresh Dependencies`

---

### Impact Preview Panel

The **Impact Preview** panel appears at the bottom of VS Code (in the Panel area alongside Terminal/Output).

It shows:
- **Analyzing…** spinner while searching
- **Impact cards** for each changed symbol with:
  - Severity badge (error/warning/info)
  - Change type tag (REMOVED/MODIFIED/ADDED)
  - List of impacted files (click any to jump to the line)
  - Suggestion text
- **"No impact detected"** when changes are safe

---

### Hover & Code Lens

**Hover over a function/class** to see:
- Current impact analysis (which files are affected)
- Change type and severity
- File list with line numbers

**Hover over an import statement** to see:
- Dependency name and version
- Whether it is a dev/peer dependency

**Code Lens** (above functions):
- `$(error) REMOVED · 3 files impacted`
- `$(warning) SIGNATURE CHANGED · 2 files impacted`

Disable code lens:
```json
"dependencyImpact.showCodeLens": false
```

---

### Git Diff Analysis

Instead of comparing to an in-memory cache, use the actual git history for more accurate change detection.

**Enable:**
```json
"dependencyImpact.enableGitDiffAnalysis": true
```

Or run once:
> Command Palette → `Dependency Impact: Analyze Changes Since Last Commit (Git Diff)`

When enabled, the extension runs `git diff HEAD` to get the exact lines changed and compares symbol signatures from the HEAD version of each file.

**Requirements:** The workspace must be a git repository.

---

### Transitive Impact Analysis

Beyond direct callers, the extension can trace the impact chain:

```
You change: functionA
  → fileB calls functionA  (direct impact)
    → fileC imports from fileB  (transitive impact)
      → fileD depends on fileC  (2nd-level transitive)
```

**Enable:**
```json
"dependencyImpact.enableTransitiveAnalysis": true
"dependencyImpact.maxTransitiveDepth": 2
```

Higher depth values are more thorough but slower. Recommended: 2–3.

---

### Circular Dependency Detection

Detects import cycles in your codebase (e.g., A imports B which imports A).

**Run via:**
> Command Palette → `Dependency Impact: Detect Circular Dependencies`

Or right-click in the editor context menu.

Results appear in a Quick Pick list. Direct mutual imports (A ↔ B) are shown as **errors**; longer chains as **warnings**.

**Configure:**
```json
"dependencyImpact.enableCircularDependencyCheck": true
```

---

### Dead Code Detection

Finds symbols (functions, classes, methods) that are defined in a file but never called anywhere in the workspace.

**Run via:**
> Command Palette → `Dependency Impact: Find Unused Symbols (Dead Code)`

Or right-click in the editor.

Results show:
- Symbol name and type
- File and line number
- Whether it is exported (public) or private

**Skipped automatically:** constructors, `main`, `__init__`, test lifecycle hooks, single-character names.

**Configure:**
```json
"dependencyImpact.enableDeadCodeDetection": true
```

---

### Security Audit

Automatically runs a security vulnerability scan when dependency files change.

**Supported tools:**
| Language | Tool | Install |
|----------|------|---------|
| Node.js | `npm audit` | Built-in (requires package-lock.json) |
| Python | `pip-audit` | `pip install pip-audit` |
| Python (alt) | `safety` | `pip install safety` |
| Rust | `cargo audit` | `cargo install cargo-audit` |

**Run manually:**
> Command Palette → `Dependency Impact: Run Security Audit`

Results show per-package vulnerabilities with severity (critical/high/moderate/low), CVE IDs, and available fix versions.

**Configure:**
```json
"dependencyImpact.enableSecurityAudit": true
```

---

### Dependency Graph Visualization

An interactive force-directed graph of all your project dependencies.

**Open via:**
> Command Palette → `Dependency Impact: Show Dependency Graph`
> Explorer panel → graph icon in the Dependency Impact view title

**Interactions:**
- **Drag** nodes to rearrange
- **Scroll** to zoom in/out
- **Pan** by dragging the background
- **Search** a dependency by name using the search box
- **Hover** a node to see name, version, and type
- **Reset View** button to restart the layout

**Node colors:**
- Blue — your project root
- Green — runtime dependency
- Gray — dev dependency
- Orange — peer dependency

---

### AI Suggestions (Amazon Bedrock)

When you make a breaking change, Claude (via Amazon Bedrock) can:
1. **Explain** why the change breaks callers
2. **Suggest** how to refactor impacted files
3. **Generate** a PR description

**Setup required** — see [Amazon Bedrock Setup](#amazon-bedrock-setup).

**Enable:**
```json
"dependencyImpact.enableAISuggestions": true
```

**Commands:**
- `Dependency Impact: Generate AI Refactoring Suggestions` — analyzes the most recent breaking changes
- `Dependency Impact: Generate PR Description` — creates a full Markdown PR description
- `Dependency Impact: Configure Amazon Bedrock Credentials` — opens the credential wizard

**AI suggestions appear** in a side-by-side Markdown document and are also attached to impact results in the preview panel.

---

### Impact History

The extension maintains a log of past impact analysis sessions (per workspace).

**View:** Explorer sidebar → **Impact History** panel

Each entry shows:
- File path and timestamp
- Number of changes detected
- Number of files impacted

Expand an entry to see individual symbol changes.

**Configure:**
```json
"dependencyImpact.enableImpactHistory": true
```

**Clear history:**
> `Dependency Impact: Clear Impact History` or the trash icon in the panel title.

---

### Report Export

Export a full impact report after analysis.

**Formats:**
- **HTML** — styled report, opens in browser
- **Markdown** — suitable for PRs, wikis, Confluence
- **JSON** — machine-readable, for CI/CD integration

**Commands:**
- `Dependency Impact: Export Impact Report (HTML)`
- `Dependency Impact: Export Impact Report (Markdown)`
- `Dependency Impact: Export Impact Report (JSON)`

**Set a default output directory** to skip the save dialog every time:
```json
"dependencyImpact.reportOutputDir": "/path/to/reports"
```

Reports include: impact summary, per-symbol breakdowns, security vulnerabilities, unused symbols, circular dependencies, and a testing checklist.

---

### PR Description Generator

Generates a formatted pull request description based on the most recent analysis.

> Command Palette → `Dependency Impact: Generate PR Description`

The result:
- Opens in a side-by-side Markdown document
- Is automatically copied to your clipboard
- Includes: summary, what changed, impact analysis, testing checklist

If Amazon Bedrock is configured, an AI-written description is generated. Otherwise, a structured Markdown report is produced automatically.

---

### Pre-Commit Hook

Installs a git `pre-commit` hook that warns about symbol changes before you commit.

**Install:**
> Command Palette → `Dependency Impact: Install Pre-Commit Hook`

**Behavior:**
- Counts staged function/class changes
- Prints a warning if impacts are detected
- Does NOT block commits by default

**To block commits with impacts:**
```sh
export BLOCK_ON_IMPACT=1
git commit -m "my change"
```

**To skip the check:**
```sh
export SKIP_IMPACT_CHECK=1
git commit -m "my change"
```

**Remove:**
> `Dependency Impact: Remove Pre-Commit Hook`

---

## Settings Reference

| Setting | Default | Description |
|---------|---------|-------------|
| `enableRealTimeAnalysis` | `true` | Analyze as you type |
| `analysisDelay` | `1000` | Debounce delay in ms |
| `showCodeLens` | `true` | Inline impact hints |
| `maxSearchDepth` | `3` | Max files to search for usages |
| `excludePatterns` | `[node_modules, .venv, dist…]` | Glob patterns to exclude |
| `enableTransitiveAnalysis` | `true` | Trace indirect impacts |
| `maxTransitiveDepth` | `2` | Transitive hop limit |
| `enableGitDiffAnalysis` | `false` | Use git diff for change detection |
| `enableCircularDependencyCheck` | `true` | Detect import cycles |
| `enableDeadCodeDetection` | `true` | Find unused symbols |
| `enableSecurityAudit` | `true` | Auto-run security scan |
| `enableImpactHistory` | `true` | Track past analysis |
| `reportOutputDir` | `""` | Default report save path |
| `enableAISuggestions` | `false` | AI suggestions via Bedrock |
| `bedrockRegion` | `us-east-1` | AWS region |
| `bedrockAccessKeyId` | `""` | AWS Access Key ID |
| `bedrockModelId` | `claude-3-5-sonnet-20241022-v2:0` | Bedrock model |

**Open the visual Settings UI:**
> `Dependency Impact: Open Settings UI`

---

## Commands Reference

| Command | Description |
|---------|-------------|
| `Dependency Impact: Analyze Dependency Impact` | Manually run analysis on active file |
| `Dependency Impact: Refresh Dependencies` | Reload dependency manifest |
| `Dependency Impact: Show Project Dependencies` | Focus dependency tree view |
| `Dependency Impact: Clear Impact Diagnostics` | Remove all diagnostics |
| `Dependency Impact: Show Dependency Graph` | Open interactive graph |
| `Dependency Impact: Detect Circular Dependencies` | Scan for import cycles |
| `Dependency Impact: Find Unused Symbols (Dead Code)` | Scan for dead code |
| `Dependency Impact: Run Security Audit` | Run vulnerability scan |
| `Dependency Impact: Generate AI Refactoring Suggestions` | AI suggestions via Bedrock |
| `Dependency Impact: Generate PR Description` | Generate PR markdown |
| `Dependency Impact: Export Impact Report (HTML/Markdown/JSON)` | Export report |
| `Dependency Impact: Analyze Changes Since Last Commit (Git Diff)` | Git-based analysis |
| `Dependency Impact: Install Pre-Commit Hook` | Install git hook |
| `Dependency Impact: Remove Pre-Commit Hook` | Remove git hook |
| `Dependency Impact: Open Settings UI` | Visual settings panel |
| `Dependency Impact: Configure Amazon Bedrock Credentials` | Bedrock setup wizard |
| `Dependency Impact: Clear Impact History` | Clear history log |

---

## Amazon Bedrock Setup

### Prerequisites

1. An **AWS account** with access to Amazon Bedrock
2. Bedrock **model access** enabled for Claude in your chosen region
   - Go to AWS Console → Bedrock → Model Access → Enable Claude models
3. An **IAM user or role** with the `bedrock:InvokeModel` permission

### IAM Policy

Minimum required policy:
```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["bedrock:InvokeModel"],
    "Resource": "arn:aws:bedrock:*::foundation-model/anthropic.claude-*"
  }]
}
```

### Credential Setup

**Method 1 — Wizard (recommended):**
> `Dependency Impact: Configure Amazon Bedrock Credentials`

This walks you through:
1. AWS Region selection
2. Access Key ID entry
3. Secret Access Key entry (stored in VS Code SecretStorage — never on disk in plaintext)
4. Optional Session Token (for temporary credentials / SSO)
5. Model selection

**Method 2 — Settings UI:**
> `Dependency Impact: Open Settings UI` → Amazon Bedrock section

**Method 3 — JSON settings:**
```json
"dependencyImpact.bedrockRegion": "us-east-1",
"dependencyImpact.bedrockAccessKeyId": "<YOUR_ACCESS_KEY_ID>",
"dependencyImpact.bedrockModelId": "anthropic.claude-3-5-sonnet-20241022-v2:0"
```
Then run the wizard to store the Secret Access Key securely.

### Available Models

| Model ID | Name | Best For |
|----------|------|----------|
| `anthropic.claude-3-5-sonnet-20241022-v2:0` | Claude 3.5 Sonnet v2 | **Recommended** — best quality |
| `anthropic.claude-3-5-haiku-20241022-v1:0` | Claude 3.5 Haiku | Fastest, cost-efficient |
| `anthropic.claude-3-opus-20240229-v1:0` | Claude 3 Opus | Highest capability |
| `anthropic.claude-3-sonnet-20240229-v1:0` | Claude 3 Sonnet | Balanced |
| `anthropic.claude-3-haiku-20240307-v1:0` | Claude 3 Haiku | Lightweight |

---

## Tips & Troubleshooting

### Analysis is slow on large codebases

- Reduce `maxSearchDepth` to 1 or 2
- Increase `analysisDelay` to 2000–5000ms
- Add more exclude patterns (e.g., `**/test/**`, `**/fixtures/**`)
- Disable `enableTransitiveAnalysis` for faster results

### No impacts detected when expected

- Ensure the file was previously analyzed (open it; the extension pre-loads symbols on focus)
- Check that the changed function isn't excluded by `excludePatterns`
- Ensure the calling files use the exact same symbol name (case-sensitive)
- Try running a manual analysis: right-click → `Analyze Dependency Impact`

### Dependency tree shows "Unknown project type"

- Ensure your project root has a recognized dependency file (`package.json`, `requirements.txt`, `go.mod`, `Cargo.toml`, etc.)
- Run `Dependency Impact: Refresh Dependencies` from the command palette

### Security audit says tool not available

Install the required audit tool for your language:
- Python: `pip install pip-audit`
- Rust: `cargo install cargo-audit`
- Node.js: Ensure `package-lock.json` exists (run `npm install` first)

### Bedrock returns an error

- Verify your credentials are correct (re-run the setup wizard)
- Ensure the selected model is enabled in your AWS region's Bedrock console
- Check that your IAM policy allows `bedrock:InvokeModel` on Claude models
- Try switching to `us-east-1` which has the broadest model availability

### Git diff analysis shows "not a git repository"

- Ensure the workspace folder is tracked by git (`git init` or clone)
- Check that `git` is on your system PATH
