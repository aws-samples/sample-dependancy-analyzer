# Dependency Impact Analyzer

> **Disclaimer:** This is a sample application intended for demonstration and educational purposes only. It is not intended for production use. Use at your own risk. The authors and contributors are not responsible for any damages or losses arising from the use of this software.

AI-powered dependency impact analysis for VS Code. Instantly see which files break when you change a function signature, remove a method, or modify a class — across Python, Java, JavaScript/TypeScript, Go, Rust, C#, and Ruby.

## Prerequisites

- [Kiro](https://kiro.dev/) v0.11.130 or [VS Code](https://code.visualstudio.com/) v1.107.1(or later)
- [Node.js](https://nodejs.org/) v18+ (for extension development/packaging)
- A project with a supported dependency file (`package.json`, `requirements.txt`, `go.mod`, `pom.xml`, `build.gradle`, `Cargo.toml`, `*.csproj`, or `Gemfile`)
- (Optional) For AI-powered suggestions, one of the following:
  - An [AWS account](https://aws.amazon.com/) with [Amazon Bedrock](https://aws.amazon.com/bedrock/) access and Claude models enabled
- (Optional) For security audit features:
  - `npm audit` (Node.js projects)
  - `pip-audit` (Python projects)
  - `cargo audit` (Rust projects)
- (Optional) `git` installed and available on PATH for git diff analysis and pre-commit hook features

## Highlights

- **Live impact preview** — see affected files as you type, before saving
- **Transitive analysis** — trace A → B → C impact chains
- **AI suggestions** — Claude via Amazon Bedrock explains breaks and suggests fixes
- **Security audit** — runs npm audit / pip-audit / cargo audit automatically
- **Circular dependency detection** — find import cycles
- **Dead code detection** — discover unused symbols
- **Interactive dependency graph** — force-directed visualization
- **Report export** — HTML, Markdown, JSON
- **Git diff analysis** — compare against HEAD for precision
- **Impact history** — track past analysis sessions
- **Pre-commit hook** — warn on breaking changes before committing

## Quick Start

1. Open a project with a supported dependency file
2. The extension activates automatically and loads your dependencies
3. Edit a function — the **Impact Preview** panel shows affected files in real time
4. Use the **Dependency Impact** sidebar to browse all dependencies

## Supported Languages

| Language | Dependency Files |
|----------|-----------------|
| Python | requirements.txt, Pipfile, pyproject.toml, setup.py |
| Java | pom.xml, build.gradle |
| JavaScript/TypeScript | package.json |
| Go | go.mod |
| Rust | Cargo.toml |
| C# | *.csproj |
| Ruby | Gemfile |

## AI Setup (Amazon Bedrock)

> `Ctrl+Shift+P` → `Dependency Impact: Configure Amazon Bedrock Credentials`

Requires an AWS account with Bedrock access and Claude models enabled. Credentials are stored securely in VS Code's SecretStorage.

See `docs/GUIDE.md` in the extension folder for full setup instructions and all feature documentation.

## Key Commands

| Command | Shortcut via Command Palette |
|---------|------------------------------|
| Analyze active file | `Dependency Impact: Analyze Dependency Impact` |
| Show dependency graph | `Dependency Impact: Show Dependency Graph` |
| Detect circular deps | `Dependency Impact: Detect Circular Dependencies` |
| Find dead code | `Dependency Impact: Find Unused Symbols` |
| Run security audit | `Dependency Impact: Run Security Audit` |
| AI suggestions | `Dependency Impact: Generate AI Refactoring Suggestions` |
| Generate PR description | `Dependency Impact: Generate PR Description` |
| Export HTML report | `Dependency Impact: Export Impact Report (HTML)` |
| Open settings UI | `Dependency Impact: Open Settings UI` |

## Configuration

All settings are available via:
- `Dependency Impact: Open Settings UI` (visual panel)
- VS Code Settings → search "dependencyImpact"
- `settings.json` directly

Key settings:

```json
{
  "dependencyImpact.enableRealTimeAnalysis": true,
  "dependencyImpact.enableAISuggestions": false,
  "dependencyImpact.enableGitDiffAnalysis": false,
  "dependencyImpact.enableTransitiveAnalysis": true,
  "dependencyImpact.enableSecurityAudit": true,
  "dependencyImpact.bedrockRegion": "us-east-1",
  "dependencyImpact.bedrockModelId": "anthropic.claude-3-5-sonnet-20241022-v2:0"
}
```

## Documentation

Full feature guide: `docs/GUIDE.md` (included in the extension)

## Security Considerations

- **Credential storage** — All API keys and AWS credentials are stored in VS Code's built-in SecretStorage, which uses the operating system's native credential manager (Keychain on macOS, Credential Manager on Windows, libsecret on Linux). Credentials are never written to disk in plain text.
- **No telemetry** — This extension does not collect or transmit any telemetry data.
- **Code sent to AI** — When AI suggestions are enabled, code snippets and impact analysis results are sent to Amazon Bedrock. Review your organization's policies before enabling AI features on sensitive codebases.
- **Security audits** — The extension runs package manager audit commands (`npm audit`, `pip-audit`, `cargo audit`) locally. These commands may make network requests to public vulnerability databases.
- **File system access** — The extension reads source files within your workspace for analysis. It does not modify source files. Write operations are limited to report exports (user-initiated) and git hook installation (user-initiated).

See [CONTRIBUTING](CONTRIBUTING.md) for reporting security issues.

## Responsible AI

This extension integrates with Claude AI models through Amazon Bedrock. When using AI features:

- **Human oversight** — AI-generated suggestions (refactoring recommendations, PR descriptions, impact explanations) are presented as suggestions only. Always review AI output before applying changes to your code.
- **Data handling** — Code snippets sent to AI providers are used solely for generating responses and are subject to the respective provider's data handling policies. Review [AWS's Bedrock data privacy documentation](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html).
- **Limitations** — AI suggestions may be inaccurate, incomplete, or inappropriate for your specific context. The extension does not guarantee the correctness of any AI-generated content.
- **Opt-in only** — AI features are disabled by default (`dependencyImpact.enableAISuggestions: false`). You must explicitly enable them and configure credentials.

## Contributing

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.

## Developed by

Bhaskar Pathak, Rajat Chauhan, Nishant Bhargava.
