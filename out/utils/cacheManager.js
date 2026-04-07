"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CacheManager = void 0;
const CACHE_VERSION = 1;
const STORAGE_KEY = 'dependencyImpact.symbolCache';
const MAX_ENTRIES = 500;
class CacheManager {
    constructor(context) {
        this.context = context;
        this.memoryCache = new Map();
        this.dirty = false;
        this.loadFromStorage();
    }
    // ---- Public API ----
    get(filePath, currentMtime) {
        const entry = this.memoryCache.get(filePath);
        if (!entry) {
            return null;
        }
        if (entry.mtime !== currentMtime) {
            return null;
        }
        return entry.symbols;
    }
    set(filePath, symbols, mtime) {
        this.memoryCache.set(filePath, {
            symbols,
            mtime,
            hash: this.simpleHash(filePath + mtime)
        });
        this.scheduleSave();
    }
    delete(filePath) {
        if (this.memoryCache.delete(filePath)) {
            this.scheduleSave();
        }
    }
    clear() {
        this.memoryCache.clear();
        this.scheduleSave();
    }
    size() {
        return this.memoryCache.size;
    }
    // ---- Persistence ----
    loadFromStorage() {
        try {
            const raw = this.context.workspaceState.get(STORAGE_KEY);
            if (raw && raw.version === CACHE_VERSION && raw.entries) {
                for (const [k, v] of Object.entries(raw.entries)) {
                    this.memoryCache.set(k, v);
                }
            }
        }
        catch {
            // Ignore corrupted cache
        }
    }
    scheduleSave() {
        this.dirty = true;
        if (this.saveTimer) {
            clearTimeout(this.saveTimer);
        }
        this.saveTimer = setTimeout(() => this.persist(), 3000);
    }
    async persist() {
        if (!this.dirty) {
            return;
        }
        this.dirty = false;
        const entries = {};
        let count = 0;
        // Only persist the most recently used entries (by iterating in insertion order)
        for (const [k, v] of this.memoryCache) {
            if (count >= MAX_ENTRIES) {
                break;
            }
            entries[k] = v;
            count++;
        }
        try {
            await this.context.workspaceState.update(STORAGE_KEY, {
                version: CACHE_VERSION,
                entries
            });
        }
        catch {
            // Ignore storage errors
        }
    }
    async flush() {
        if (this.saveTimer) {
            clearTimeout(this.saveTimer);
            this.saveTimer = undefined;
        }
        await this.persist();
    }
    simpleHash(s) {
        let h = 0;
        for (let i = 0; i < s.length; i++) {
            h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
        }
        return h.toString(36);
    }
}
exports.CacheManager = CacheManager;
//# sourceMappingURL=cacheManager.js.map