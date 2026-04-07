import * as vscode from 'vscode';
import * as path from 'path';

import { ProjectDetector } from './projectDetector';
import { PythonDependencyParser } from './parsers/pythonParser';
import { JavaDependencyParser } from './parsers/javaParser';
import { NodeDependencyParser } from './parsers/nodeParser';
import { GoDependencyParser } from './parsers/goParser';
import { RustDependencyParser } from './parsers/rustParser';
import { CSharpDependencyParser } from './parsers/csharpParser';
import { RubyDependencyParser } from './parsers/rubyParser';
import { DependencyTree } from './parsers/index';

import { SymbolAnalyzer } from './analyzers/symbolAnalyzer';
import { ImpactAnalyzer, ImpactResult } from './analyzers/impactAnalyzer';
import { GitDiffAnalyzer } from './analyzers/gitDiffAnalyzer';
import { CircularDependencyAnalyzer } from './analyzers/circularDependencyAnalyzer';
import { DeadCodeAnalyzer } from './analyzers/deadCodeAnalyzer';
import { SecurityAuditAnalyzer } from './analyzers/securityAuditAnalyzer';

import { DependencyTreeProvider } from './providers/dependencyTreeProvider';
import { ImpactDiagnosticsProvider } from './providers/impactDiagnosticsProvider';
import { ImpactHoverProvider } from './providers/impactHoverProvider';
import { ImpactCodeLensProvider } from './providers/impactCodeLensProvider';
import { ImpactPreviewPanel } from './providers/impactPreviewPanel';
import { DependencyGraphPanel } from './providers/dependencyGraphPanel';
import { ReportExportProvider } from './providers/reportExportProvider';
import { ImpactHistoryProvider } from './providers/impactHistoryProvider';
import { SettingsUIProvider } from './providers/settingsUIProvider';

import { BedrockService } from './services/bedrockService';
import { GitHookGenerator } from './utils/gitHookGenerator';
import { CacheManager } from './utils/cacheManager';

const SUPPORTED_LANGUAGES = [
  'python', 'java', 'javascript', 'typescript', 'javascriptreact', 'typescriptreact',
  'go', 'rust', 'csharp', 'ruby'
];

const DEPENDENCY_FILE_BASENAMES = [
  'package.json', 'requirements.txt', 'Pipfile', 'pyproject.toml',
  'setup.py', 'pom.xml', 'build.gradle', 'build.gradle.kts',
  'go.mod', 'Cargo.toml', 'Gemfile'
];

let analysisDebounceTimer: ReturnType<typeof setTimeout> | undefined;

export async function activate(context: vscode.ExtensionContext) {
  // ---- Status Bar ----
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.text = '$(package) Dep Impact';
  statusBar.tooltip = 'Dependency Impact Analyzer — click to refresh';
  statusBar.command = 'dependencyImpact.refreshDependencies';
  statusBar.show();
  context.subscriptions.push(statusBar);

  // ---- Services ----
  const bedrockService = new BedrockService(context);
  const cacheManager = new CacheManager(context);

  // ---- Analyzers ----
  const symbolAnalyzer = new SymbolAnalyzer();
  const impactAnalyzer = new ImpactAnalyzer();
  const circularDepAnalyzer = new CircularDependencyAnalyzer();
  const deadCodeAnalyzer = new DeadCodeAnalyzer();
  const securityAuditAnalyzer = new SecurityAuditAnalyzer();

  // ---- Providers ----
  const treeProvider = new DependencyTreeProvider();
  const diagnosticsProvider = new ImpactDiagnosticsProvider();
  const hoverProvider = new ImpactHoverProvider();
  const codeLensProvider = new ImpactCodeLensProvider();
  const previewPanel = new ImpactPreviewPanel();
  const reportProvider = new ReportExportProvider();
  const historyProvider = new ImpactHistoryProvider(context);

  // ---- Tree Views ----
  const treeView = vscode.window.createTreeView('dependencyImpactView', {
    treeDataProvider: treeProvider,
    showCollapseAll: true
  });
  context.subscriptions.push(treeView);

  const historyView = vscode.window.createTreeView('dependencyImpactHistory', {
    treeDataProvider: historyProvider,
    showCollapseAll: true
  });
  context.subscriptions.push(historyView);

  // ---- Impact Preview Panel (bottom panel webview) ----
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ImpactPreviewPanel.viewId, previewPanel, {
      webviewOptions: { retainContextWhenHidden: true }
    })
  );

  // ---- Language Providers ----
  const langSelectors = SUPPORTED_LANGUAGES.map(lang => ({ language: lang }));

  context.subscriptions.push(
    vscode.languages.registerHoverProvider(langSelectors, hoverProvider),
    vscode.languages.registerCodeLensProvider(langSelectors, codeLensProvider)
  );

  // ---- State ----
  let currentDependencyTree: DependencyTree | null = null;
  let currentWorkspaceRoot: string | undefined;
  let lastImpacts: ImpactResult[] = [];

  // ---- Helper: Load Dependencies ----
  async function loadDependencies(workspaceRoot: string): Promise<DependencyTree | null> {
    const projectInfo = await ProjectDetector.detectProject(workspaceRoot);

    if (projectInfo.type === 'unknown') {
      statusBar.text = '$(warning) Dep Impact: Unknown project type';
      return null;
    }

    let tree: DependencyTree;
    switch (projectInfo.type) {
      case 'python':   tree = await PythonDependencyParser.parse(workspaceRoot); break;
      case 'java':     tree = await JavaDependencyParser.parse(workspaceRoot);   break;
      case 'nodejs':   tree = await NodeDependencyParser.parse(workspaceRoot);   break;
      case 'go':       tree = await GoDependencyParser.parse(workspaceRoot);     break;
      case 'rust':     tree = await RustDependencyParser.parse(workspaceRoot);   break;
      case 'csharp':   tree = await CSharpDependencyParser.parse(workspaceRoot); break;
      case 'ruby':     tree = await RubyDependencyParser.parse(workspaceRoot);   break;
      default:         return null;
    }

    const total = tree.dependencies.length + tree.devDependencies.length;
    statusBar.text = `$(package) ${tree.projectName} · ${total} deps`;
    statusBar.tooltip = `Dependency Impact: ${tree.projectType} project — ${total} dependencies`;

    treeProvider.refresh(workspaceRoot, tree);
    hoverProvider.updateDependencyTree(tree);

    // Auto-run security audit if enabled
    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    if (cfg.get<boolean>('enableSecurityAudit', true)) {
      runSecurityAuditSilent(workspaceRoot, tree);
    }

    return tree;
  }

  // ---- Helper: Run Impact Analysis ----
  async function runImpactAnalysis(document: vscode.TextDocument): Promise<void> {
    if (!SUPPORTED_LANGUAGES.includes(document.languageId)) { return; }

    const workspaceRoot = await ProjectDetector.findWorkspaceRoot(document.uri.fsPath);
    if (!workspaceRoot) { return; }

    if (workspaceRoot !== currentWorkspaceRoot) {
      currentWorkspaceRoot = workspaceRoot;
      currentDependencyTree = await loadDependencies(workspaceRoot);
    }

    statusBar.text = '$(sync~spin) Analyzing impact…';

    const cfg = vscode.workspace.getConfiguration('dependencyImpact');
    const useGitDiff = cfg.get<boolean>('enableGitDiffAnalysis', false);

    let changes;
    if (useGitDiff) {
      const isGit = await GitDiffAnalyzer.isGitRepo(workspaceRoot);
      if (isGit) {
        changes = await GitDiffAnalyzer.detectSymbolChangesFromGit(
          document,
          workspaceRoot,
          (text, langId, filePath) => {
            // Build a minimal document-like object for symbol extraction
            const doc = { getText: () => text, languageId: langId, uri: { fsPath: filePath } } as any;
            return symbolAnalyzer.extractSymbols(doc);
          }
        );
      } else {
        const symbols = symbolAnalyzer.extractSymbols(document);
        changes = symbolAnalyzer.detectChanges(document.uri.fsPath, symbols);
      }
    } else {
      const symbols = symbolAnalyzer.extractSymbols(document);
      changes = symbolAnalyzer.detectChanges(document.uri.fsPath, symbols);
    }

    let impacts: ImpactResult[] = [];

    if (changes.length > 0) {
      previewPanel.showAnalyzing(document.uri.fsPath);
      impacts = await impactAnalyzer.analyzeChanges(changes, document, currentDependencyTree);

      // AI suggestions (if enabled and Bedrock is configured)
      if (cfg.get<boolean>('enableAISuggestions', false)) {
        const isConfigured = await bedrockService.isConfigured();
        if (isConfigured) {
          for (const impact of impacts) {
            if (impact.severity === 'error' || (impact.severity === 'warning' && impact.impactedFiles.length > 0)) {
              const suggestion = await bedrockService.generateRefactoringSuggestions(
                impact,
                document.getText().slice(0, 2000)
              );
              if (suggestion) {
                impact.aiSuggestion = suggestion.suggestion || suggestion.explanation;
              }
            }
          }
        }
      }
    }

    if (!useGitDiff) {
      const symbols = symbolAnalyzer.extractSymbols(document);
      symbolAnalyzer.updateCache(document.uri.fsPath, symbols);
    }

    lastImpacts = impacts;

    diagnosticsProvider.updateDiagnostics(document, impacts);
    hoverProvider.updateImpacts(document.uri.fsPath, impacts);
    codeLensProvider.updateImpacts(document.uri.fsPath, impacts);
    previewPanel.showImpacts(document.uri.fsPath, impacts);

    // Record to history
    await historyProvider.recordImpacts(document.uri.fsPath, impacts);

    // Dead code detection (if enabled)
    if (cfg.get<boolean>('enableDeadCodeDetection', true)) {
      const symbols = symbolAnalyzer.extractSymbols(document);
      if (symbols.length > 0) {
        const unused = await deadCodeAnalyzer.analyzeFile(document, symbols);
        for (const u of unused) {
          // Merge dead code results into diagnostics as info-level
          impacts.push({
            symbol: u.symbol,
            changeType: 'added',
            impactedFiles: [],
            severity: 'info',
            message: u.reason,
            suggestion: u.isExported
              ? 'Consider removing or marking this symbol as @deprecated if it is no longer needed.'
              : 'This private symbol is never referenced. Consider removing it.'
          });
        }
        if (unused.length > 0) {
          diagnosticsProvider.updateDiagnostics(document, impacts);
        }
      }
    }

    const total = currentDependencyTree
      ? currentDependencyTree.dependencies.length + currentDependencyTree.devDependencies.length
      : 0;
    const impactCount = impacts.filter(i => i.impactedFiles.length > 0).length;

    if (impactCount > 0) {
      statusBar.text = `$(warning) ${impactCount} impact${impactCount !== 1 ? 's' : ''} detected`;
    } else {
      const name = currentDependencyTree?.projectName || 'Project';
      statusBar.text = `$(package) ${name} · ${total} deps`;
    }
  }

  // ---- Helper: Analyze Dependency File Change ----
  async function analyzeDependencyFile(document: vscode.TextDocument): Promise<void> {
    const workspaceRoot = await ProjectDetector.findWorkspaceRoot(document.uri.fsPath);
    if (!workspaceRoot) { return; }

    currentDependencyTree = await loadDependencies(workspaceRoot);
    if (!currentDependencyTree) { return; }

    const impacts = await impactAnalyzer.analyzeDependencyFileChange(document, currentDependencyTree);
    diagnosticsProvider.updateDiagnostics(document, impacts);
    hoverProvider.updateImpacts(document.uri.fsPath, impacts);

    vscode.window.showInformationMessage(
      `Dependencies refreshed: ${currentDependencyTree.dependencies.length} runtime, ${currentDependencyTree.devDependencies.length} dev`,
      'Show Dependencies', 'Run Security Audit'
    ).then(choice => {
      if (choice === 'Show Dependencies') {
        vscode.commands.executeCommand('dependencyImpactView.focus');
      } else if (choice === 'Run Security Audit') {
        vscode.commands.executeCommand('dependencyImpact.runSecurityAudit');
      }
    });
  }

  // ---- Helper: Silent Security Audit ----
  async function runSecurityAuditSilent(workspaceRoot: string, tree: DependencyTree): Promise<void> {
    try {
      const result = await securityAuditAnalyzer.runAudit(workspaceRoot, tree);
      if (result.error) { return; }
      if (result.totalCount > 0) {
        const msg = result.criticalCount > 0
          ? `$(shield) ${result.criticalCount} critical + ${result.highCount} high vulnerabilities found!`
          : `$(shield) ${result.totalCount} security issue(s) found`;
        statusBar.tooltip = msg;
        vscode.window.showWarningMessage(
          `Security Audit: ${result.totalCount} vulnerability(ies) found (${result.criticalCount} critical, ${result.highCount} high)`,
          'View Details'
        ).then(choice => {
          if (choice === 'View Details') {
            vscode.commands.executeCommand('dependencyImpact.runSecurityAudit');
          }
        });
      }
    } catch {
      // Ignore errors in silent audit
    }
  }

  // ---- Commands ----

  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.analyze', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('Open a supported file to analyze impact.');
        return;
      }
      await runImpactAnalysis(editor.document);
      vscode.window.showInformationMessage('Impact analysis complete. Check the Problems panel for results.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.refreshDependencies', async () => {
      const folders = vscode.workspace.workspaceFolders;
      if (!folders?.length) {
        vscode.window.showWarningMessage('No workspace folder open.');
        return;
      }
      treeProvider.clear();
      for (const folder of folders) {
        currentDependencyTree = await loadDependencies(folder.uri.fsPath);
      }
      vscode.window.showInformationMessage('Dependencies refreshed.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.showDependencies', () => {
      vscode.commands.executeCommand('dependencyImpactView.focus');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.clearDiagnostics', () => {
      diagnosticsProvider.clearDiagnostics();
      const editor = vscode.window.activeTextEditor;
      if (editor) {
        codeLensProvider.clearFile(editor.document.uri.fsPath);
        hoverProvider.clearFile(editor.document.uri.fsPath);
      }
      vscode.window.showInformationMessage('Impact diagnostics cleared.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.showImpactDetails', async (impact: ImpactResult) => {
      if (!impact) { return; }

      const items = impact.impactedFiles.map(f => ({
        label: `$(file) ${path.basename(f.filePath)}`,
        description: f.line !== undefined ? `Line ${f.line + 1}` : '',
        detail: f.context || f.reason,
        file: f
      }));

      if (items.length === 0) {
        vscode.window.showInformationMessage(`No impacted files found for '${impact.symbol.name}'.`);
        return;
      }

      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: `${impact.impactedFiles.length} file(s) impacted by '${impact.symbol.name}'`,
        title: `Impact: ${impact.message}`
      });

      if (selected) {
        const uri = vscode.Uri.file(selected.file.filePath);
        const doc = await vscode.workspace.openTextDocument(uri);
        const line = Math.max(0, selected.file.line || 0);
        await vscode.window.showTextDocument(doc, {
          selection: new vscode.Range(line, 0, line, 0)
        });
      }
    })
  );

  // Dependency Graph
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.showDependencyGraph', async () => {
      if (!currentDependencyTree) {
        const folders = vscode.workspace.workspaceFolders;
        if (folders?.length) {
          currentDependencyTree = await loadDependencies(folders[0].uri.fsPath);
        }
      }
      if (!currentDependencyTree) {
        vscode.window.showWarningMessage('No dependency tree loaded. Open a project with a package manifest first.');
        return;
      }
      DependencyGraphPanel.createOrShow(context, currentDependencyTree);
    })
  );

  // Circular Dependency Detection
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.detectCircularDeps', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('Open a file to detect circular dependencies.');
        return;
      }

      const workspaceRoot = await ProjectDetector.findWorkspaceRoot(editor.document.uri.fsPath);
      if (!workspaceRoot) { return; }

      await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'Analyzing circular dependencies…',
        cancellable: false
      }, async () => {
        const cycles = await circularDepAnalyzer.analyze(workspaceRoot, editor.document.languageId);
        if (cycles.length === 0) {
          vscode.window.showInformationMessage('No circular dependencies detected.');
          return;
        }
        const items = cycles.map(c => ({
          label: `$(sync) ${c.chain.map(f => path.basename(f)).join(' → ')}`,
          description: c.severity,
          detail: c.description
        }));
        await vscode.window.showQuickPick(items, {
          title: `${cycles.length} Circular Dependency Chain(s) Found`,
          placeHolder: 'Select a cycle to inspect'
        });
      });
    })
  );

  // Dead Code Detection
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.findDeadCode', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('Open a file to find unused symbols.');
        return;
      }

      await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'Scanning for unused symbols…',
        cancellable: false
      }, async () => {
        const symbols = symbolAnalyzer.extractSymbols(editor.document);
        const unused = await deadCodeAnalyzer.analyzeFile(editor.document, symbols);

        if (unused.length === 0) {
          vscode.window.showInformationMessage('No unused symbols found in this file.');
          return;
        }

        const items = unused.map(u => ({
          label: `$(trash) ${u.symbol.kind} ${u.symbol.name}`,
          description: `Line ${u.symbol.line + 1}`,
          detail: u.reason,
          symbol: u.symbol
        }));

        const selected = await vscode.window.showQuickPick(items, {
          title: `${unused.length} Unused Symbol(s) Found`,
          placeHolder: 'Select a symbol to navigate to it'
        });

        if (selected) {
          const line = Math.max(0, selected.symbol.line);
          await vscode.window.showTextDocument(editor.document, {
            selection: new vscode.Range(line, 0, line, 0)
          });
        }
      });
    })
  );

  // Security Audit
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.runSecurityAudit', async () => {
      const workspaceRoot = currentWorkspaceRoot || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot || !currentDependencyTree) {
        vscode.window.showWarningMessage('Load a project first (refresh dependencies).');
        return;
      }

      await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'Running security audit…',
        cancellable: false
      }, async () => {
        const result = await securityAuditAnalyzer.runAudit(workspaceRoot, currentDependencyTree!);

        if (result.error) {
          vscode.window.showWarningMessage(`Security audit: ${result.error}`);
          return;
        }

        if (result.totalCount === 0) {
          vscode.window.showInformationMessage(`Security audit (${result.auditTool}): No vulnerabilities found.`);
          return;
        }

        const items = result.vulnerabilities.map(v => ({
          label: `$(shield) [${v.severity.toUpperCase()}] ${v.packageName}`,
          description: v.fixedIn ? `Fix: ${v.fixedIn}` : 'No fix available',
          detail: v.title,
          url: v.url
        }));

        await vscode.window.showQuickPick(items, {
          title: `${result.totalCount} Vulnerability(ies) — ${result.criticalCount} critical, ${result.highCount} high`,
          placeHolder: 'Security audit results'
        });
      });
    })
  );

  // AI Suggestions
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.generateAISuggestions', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) { return; }

      const isConfigured = await bedrockService.isConfigured();
      if (!isConfigured) {
        const choice = await vscode.window.showWarningMessage(
          'Amazon Bedrock is not configured. Set up credentials to use AI suggestions.',
          'Configure Now'
        );
        if (choice === 'Configure Now') {
          await bedrockService.promptAndSaveCredentials();
        }
        return;
      }

      if (lastImpacts.length === 0) {
        vscode.window.showInformationMessage('No recent impact results. Run analysis first.');
        return;
      }

      const breakingImpacts = lastImpacts.filter(i => i.severity === 'error' || i.severity === 'warning');
      if (breakingImpacts.length === 0) {
        vscode.window.showInformationMessage('No breaking changes found in current analysis.');
        return;
      }

      await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'Generating AI suggestions via Amazon Bedrock…',
        cancellable: false
      }, async () => {
        const suggestions: string[] = [];
        for (const impact of breakingImpacts.slice(0, 3)) {
          const s = await bedrockService.generateRefactoringSuggestions(
            impact,
            editor.document.getText().slice(0, 3000)
          );
          if (s) {
            suggestions.push(`**${impact.symbol.name}** (${impact.changeType}):\n${s.suggestion || s.explanation}`);
          }
        }

        if (suggestions.length === 0) {
          vscode.window.showWarningMessage('Could not generate suggestions. Check your Bedrock configuration.');
          return;
        }

        const doc = await vscode.workspace.openTextDocument({
          language: 'markdown',
          content: `# AI Refactoring Suggestions\n\nGenerated by Claude via Amazon Bedrock\n\n---\n\n${suggestions.join('\n\n---\n\n')}`
        });
        vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside });
      });
    })
  );

  // PR Description Generator
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.generatePRDescription', async () => {
      const isConfigured = await bedrockService.isConfigured();

      let description: string;
      if (isConfigured && lastImpacts.length > 0) {
        await vscode.window.withProgress({
          location: vscode.ProgressLocation.Notification,
          title: 'Generating PR description via Amazon Bedrock…',
          cancellable: false
        }, async () => {
          const projectName = currentDependencyTree?.projectName || 'Project';
          const aiDesc = await bedrockService.generatePRDescription(lastImpacts, projectName);
          description = aiDesc || reportProvider['generateMarkdownReport']({
            projectName,
            generatedAt: new Date().toLocaleString(),
            impacts: lastImpacts,
            dependencyTree: currentDependencyTree || undefined
          } as any);
        });
      } else {
        const projectName = currentDependencyTree?.projectName || 'Project';
        description = reportProvider['generateMarkdownReport']({
          projectName,
          generatedAt: new Date().toLocaleString(),
          impacts: lastImpacts,
          dependencyTree: currentDependencyTree || undefined
        } as any);
      }

      await vscode.env.clipboard.writeText(description!);
      const doc = await vscode.workspace.openTextDocument({
        language: 'markdown',
        content: description!
      });
      vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside });
      vscode.window.showInformationMessage('PR description generated and copied to clipboard.');
    })
  );

  // Report Export Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.exportReportHTML', () => exportReport('html')),
    vscode.commands.registerCommand('dependencyImpact.exportReportMarkdown', () => exportReport('markdown')),
    vscode.commands.registerCommand('dependencyImpact.exportReportJSON', () => exportReport('json'))
  );

  async function exportReport(format: 'html' | 'markdown' | 'json'): Promise<void> {
    const projectName = currentDependencyTree?.projectName || 'Project';
    await reportProvider.exportReport({
      projectName,
      generatedAt: new Date().toLocaleString(),
      impacts: lastImpacts,
      dependencyTree: currentDependencyTree || undefined
    }, format);
  }

  // Git Diff Analysis
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.analyzeGitDiff', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) { return; }

      const workspaceRoot = await ProjectDetector.findWorkspaceRoot(editor.document.uri.fsPath);
      if (!workspaceRoot) { return; }

      const isGit = await GitDiffAnalyzer.isGitRepo(workspaceRoot);
      if (!isGit) {
        vscode.window.showWarningMessage('This workspace is not a git repository.');
        return;
      }

      const branch = await GitDiffAnalyzer.getCurrentBranch(workspaceRoot);
      const commits = await GitDiffAnalyzer.getRecentCommits(workspaceRoot, 3);
      vscode.window.showInformationMessage(
        `Analyzing git diff on branch: ${branch || 'unknown'}. Recent commits: ${commits[0] || 'none'}`,
        'Run Analysis'
      ).then(async choice => {
        if (choice === 'Run Analysis') {
          const cfg = vscode.workspace.getConfiguration('dependencyImpact');
          await cfg.update('enableGitDiffAnalysis', true, vscode.ConfigurationTarget.Workspace);
          await runImpactAnalysis(editor.document);
          vscode.window.showInformationMessage('Git diff analysis complete.');
        }
      });
    })
  );

  // Pre-commit Hook
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.generatePreCommitHook', async () => {
      const workspaceRoot = currentWorkspaceRoot || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) {
        vscode.window.showWarningMessage('No workspace folder open.');
        return;
      }
      await GitHookGenerator.generatePreCommitHook(workspaceRoot);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.removePreCommitHook', async () => {
      const workspaceRoot = currentWorkspaceRoot || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) { return; }
      await GitHookGenerator.removePreCommitHook(workspaceRoot);
    })
  );

  // Settings UI
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.openSettings', async () => {
      await SettingsUIProvider.createOrShow(context);
    })
  );

  // Anthropic API Key Setup
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.setupAnthropicKey', async () => {
      await bedrockService.promptAnthropicApiKey();
    })
  );

  // AI Provider Setup (routes to correct wizard based on current provider)
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.setupBedrock', async () => {
      const provider = bedrockService.getProvider();
      if (provider === 'anthropic') {
        await bedrockService.promptAnthropicApiKey();
      } else {
        await bedrockService.promptBedrockCredentials();
      }
    })
  );

  // Clear History
  context.subscriptions.push(
    vscode.commands.registerCommand('dependencyImpact.clearHistory', async () => {
      await historyProvider.clearHistory();
      vscode.window.showInformationMessage('Impact history cleared.');
    })
  );

  // ---- Event Listeners ----

  // Analyze on save
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(async (document) => {
      const basename = path.basename(document.uri.fsPath);
      const isDependencyFile = DEPENDENCY_FILE_BASENAMES.includes(basename) || basename.endsWith('.csproj');

      if (isDependencyFile) {
        await analyzeDependencyFile(document);
      } else {
        await runImpactAnalysis(document);
      }
    })
  );

  // Real-time analysis with debounce
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      const cfg = vscode.workspace.getConfiguration('dependencyImpact');
      if (!cfg.get<boolean>('enableRealTimeAnalysis', true)) { return; }

      const delay = cfg.get<number>('analysisDelay', 1000);
      if (analysisDebounceTimer) { clearTimeout(analysisDebounceTimer); }
      analysisDebounceTimer = setTimeout(() => {
        runImpactAnalysis(event.document);
      }, delay);
    })
  );

  // Cleanup on file close
  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((document) => {
      diagnosticsProvider.clearDiagnostics(document.uri);
      codeLensProvider.clearFile(document.uri.fsPath);
      hoverProvider.clearFile(document.uri.fsPath);
      symbolAnalyzer.clearCache(document.uri.fsPath);
    })
  );

  // Populate symbol cache on editor switch
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(async (editor) => {
      if (editor && SUPPORTED_LANGUAGES.includes(editor.document.languageId)) {
        const filePath = editor.document.uri.fsPath;
        if (symbolAnalyzer.getCachedSymbols(filePath).length === 0) {
          const symbols = symbolAnalyzer.extractSymbols(editor.document);
          symbolAnalyzer.updateCache(filePath, symbols);
          previewPanel.showIdle(`Watching ${path.basename(filePath)} — edit a function or class to see impact.`);
        }
      } else if (!editor) {
        previewPanel.showIdle('Open a supported file to see live impact preview.');
      }
    })
  );

  // ---- Initialization ----
  const folders = vscode.workspace.workspaceFolders;
  if (folders?.length) {
    for (const folder of folders) {
      currentDependencyTree = await loadDependencies(folder.uri.fsPath);
      currentWorkspaceRoot = folder.uri.fsPath;
    }

    if (vscode.window.activeTextEditor) {
      await runImpactAnalysis(vscode.window.activeTextEditor.document);
    }
  }

  // Flush cache on deactivation
  context.subscriptions.push({
    dispose: async () => {
      diagnosticsProvider.dispose();
      await cacheManager.flush();
      if (analysisDebounceTimer) { clearTimeout(analysisDebounceTimer); }
    }
  });
}

export function deactivate() {
  if (analysisDebounceTimer) { clearTimeout(analysisDebounceTimer); }
}
