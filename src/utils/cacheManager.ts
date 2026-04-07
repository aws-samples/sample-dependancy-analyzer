import * as vscode from 'vscode';
import * as path from 'path';
import { SymbolDefinition } from '../analyzers/symbolAnalyzer';

interface CacheEntry {
  symbols: SymbolDefinition[];
  mtime: number;
  hash: string;
}

interface PersistentCache {
  version: number;
  entries: Record<string, CacheEntry>;
}

const CACHE_VERSION = 1;
const STORAGE_KEY = 'dependencyImpact.symbolCache';
const MAX_ENTRIES = 500;

export class CacheManager {
  private memoryCache = new Map<string, CacheEntry>();
  private dirty = false;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.loadFromStorage();
  }

  // ---- Public API ----

  get(filePath: string, currentMtime: number): SymbolDefinition[] | null {
    const entry = this.memoryCache.get(filePath);
    if (!entry) { return null; }
    if (entry.mtime !== currentMtime) { return null; }
    return entry.symbols;
  }

  set(filePath: string, symbols: SymbolDefinition[], mtime: number): void {
    this.memoryCache.set(filePath, {
      symbols,
      mtime,
      hash: this.simpleHash(filePath + mtime)
    });
    this.scheduleSave();
  }

  delete(filePath: string): void {
    if (this.memoryCache.delete(filePath)) {
      this.scheduleSave();
    }
  }

  clear(): void {
    this.memoryCache.clear();
    this.scheduleSave();
  }

  size(): number {
    return this.memoryCache.size;
  }

  // ---- Persistence ----

  private loadFromStorage(): void {
    try {
      const raw = this.context.workspaceState.get<PersistentCache>(STORAGE_KEY);
      if (raw && raw.version === CACHE_VERSION && raw.entries) {
        for (const [k, v] of Object.entries(raw.entries)) {
          this.memoryCache.set(k, v);
        }
      }
    } catch {
      // Ignore corrupted cache
    }
  }

  private scheduleSave(): void {
    this.dirty = true;
    if (this.saveTimer) { clearTimeout(this.saveTimer); }
    this.saveTimer = setTimeout(() => this.persist(), 3000);
  }

  private async persist(): Promise<void> {
    if (!this.dirty) { return; }
    this.dirty = false;

    const entries: Record<string, CacheEntry> = {};
    let count = 0;

    // Only persist the most recently used entries (by iterating in insertion order)
    for (const [k, v] of this.memoryCache) {
      if (count >= MAX_ENTRIES) { break; }
      entries[k] = v;
      count++;
    }

    try {
      await this.context.workspaceState.update(STORAGE_KEY, {
        version: CACHE_VERSION,
        entries
      } as PersistentCache);
    } catch {
      // Ignore storage errors
    }
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = undefined;
    }
    await this.persist();
  }

  private simpleHash(s: string): string {
    let h = 0;
    for (let i = 0; i < s.length; i++) {
      h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    }
    return h.toString(36);
  }
}
