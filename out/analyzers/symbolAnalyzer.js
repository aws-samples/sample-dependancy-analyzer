"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SymbolAnalyzer = void 0;
class SymbolAnalyzer {
    constructor() {
        this.symbolCache = new Map();
    }
    extractSymbols(document) {
        const text = document.getText();
        const lang = document.languageId;
        const filePath = document.uri.fsPath;
        switch (lang) {
            case 'python':
                return this.extractPythonSymbols(text, filePath);
            case 'java':
                return this.extractJavaSymbols(text, filePath);
            case 'javascript':
            case 'typescript':
            case 'javascriptreact':
            case 'typescriptreact':
                return this.extractJsSymbols(text, filePath);
            default:
                return [];
        }
    }
    extractPythonSymbols(text, filePath) {
        const symbols = [];
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            // Function definitions: def func_name(params):
            const funcMatch = line.match(/^(\s*)def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(\([^)]*\))\s*(?:->.*?)?:/);
            if (funcMatch) {
                const indent = funcMatch[1].length;
                symbols.push({
                    name: funcMatch[2],
                    kind: indent > 0 ? 'method' : 'function',
                    line: i,
                    signature: `def ${funcMatch[2]}${funcMatch[3]}`,
                    filePath
                });
                continue;
            }
            // Class definitions: class ClassName(Base):
            const classMatch = line.match(/^class\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(\([^)]*\))?\s*:/);
            if (classMatch) {
                symbols.push({
                    name: classMatch[1],
                    kind: 'class',
                    line: i,
                    signature: `class ${classMatch[1]}${classMatch[2] || ''}`,
                    filePath
                });
            }
        }
        return symbols;
    }
    extractJavaSymbols(text, filePath) {
        const symbols = [];
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            // Class / interface / enum declarations
            const classMatch = line.match(/(?:public|protected|private|static|abstract|final)?\s*(class|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/);
            if (classMatch) {
                symbols.push({
                    name: classMatch[2],
                    kind: classMatch[1] === 'interface' ? 'interface' : classMatch[1] === 'enum' ? 'enum' : 'class',
                    line: i,
                    signature: line.replace(/{.*$/, '').trim(),
                    filePath
                });
                continue;
            }
            // Method declarations (simplified)
            const methodMatch = line.match(/(?:public|protected|private|static|final|synchronized|abstract)\s+(?:[\w<>\[\],\s]{1,80}?)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*(?:throws\s+\S+)?\s*\{?/);
            if (methodMatch && !line.includes('=') && !line.startsWith('//')) {
                symbols.push({
                    name: methodMatch[1],
                    kind: 'method',
                    line: i,
                    signature: line.replace(/{.*$/, '').trim(),
                    filePath
                });
            }
        }
        return symbols;
    }
    extractJsSymbols(text, filePath) {
        const symbols = [];
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            // Class declarations
            const classMatch = line.match(/^(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+extends\s+\S+)?/);
            if (classMatch) {
                symbols.push({ name: classMatch[1], kind: 'class', line: i, signature: line.trim(), filePath });
                continue;
            }
            // Interface declarations (TypeScript)
            const ifaceMatch = line.match(/^(?:export\s+)?interface\s+([A-Za-z_][A-Za-z0-9_<>]*)/);
            if (ifaceMatch) {
                symbols.push({ name: ifaceMatch[1], kind: 'interface', line: i, signature: line.trim(), filePath });
                continue;
            }
            // Named function declarations
            const funcMatch = line.match(/^(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(\([^)]*\))/);
            if (funcMatch) {
                symbols.push({ name: funcMatch[1], kind: 'function', line: i, signature: `function ${funcMatch[1]}${funcMatch[2]}`, filePath });
                continue;
            }
            // Arrow functions / const functions
            const arrowMatch = line.match(/^(?:export\s+)?(?:const|let|var)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(?:async\s+)?\(([^)]*)\)\s*(?::\s*\S+\s*)?\s*=>/);
            if (arrowMatch) {
                symbols.push({ name: arrowMatch[1], kind: 'function', line: i, signature: `${arrowMatch[1]}(${arrowMatch[2]})`, filePath });
                continue;
            }
            // Class methods
            // nosemgrep: detect-redos
            const methodMatch = line.match(/^\s+(?:(?:public|private|protected|static|async|override)\s+){0,6}([a-zA-Z_][a-zA-Z0-9_]*)\s*(\([^)]*\))\s*(?::\s*\S+)?\s*\{/);
            if (methodMatch && !['if', 'for', 'while', 'switch', 'catch'].includes(methodMatch[1])) {
                symbols.push({ name: methodMatch[1], kind: 'method', line: i, signature: `${methodMatch[1]}${methodMatch[2]}`, filePath });
            }
        }
        return symbols;
    }
    detectChanges(filePath, newSymbols) {
        const changes = [];
        const oldSymbols = this.symbolCache.get(filePath) || [];
        const oldMap = new Map(oldSymbols.map(s => [`${s.kind}:${s.name}`, s]));
        const newMap = new Map(newSymbols.map(s => [`${s.kind}:${s.name}`, s]));
        // Find removed or modified symbols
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
        // Find added symbols
        for (const [key, newSym] of newMap) {
            if (!oldMap.has(key)) {
                changes.push({ symbol: newSym, changeType: 'added', newSignature: newSym.signature });
            }
        }
        return changes;
    }
    updateCache(filePath, symbols) {
        this.symbolCache.set(filePath, symbols);
    }
    getCachedSymbols(filePath) {
        return this.symbolCache.get(filePath) || [];
    }
    clearCache(filePath) {
        if (filePath) {
            this.symbolCache.delete(filePath);
        }
        else {
            this.symbolCache.clear();
        }
    }
}
exports.SymbolAnalyzer = SymbolAnalyzer;
//# sourceMappingURL=symbolAnalyzer.js.map