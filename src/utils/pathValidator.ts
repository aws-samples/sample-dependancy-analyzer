import * as path from 'path';

/**
 * Safely joins path segments relative to a trusted base directory
 * and verifies the result stays within that base (prevents path traversal).
 */
export function safePath(base: string, ...segments: string[]): string {
    // nosemgrep: path-join-resolve-traversal
    const resolved = path.resolve(base, path.join(...segments));
    const normalizedBase = path.resolve(base); // nosemgrep: path-join-resolve-traversal
    if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + path.sep)) {
        throw new Error(`Path traversal detected: "${resolved}" is outside base "${normalizedBase}"`);
    }
    return resolved;
}

/**
 * Same as safePath but returns null instead of throwing.
 * Use in contexts where a bad path should be silently ignored.
 */
export function safeTryPath(base: string, ...segments: string[]): string | null {
    try {
        return safePath(base, ...segments);
    } catch {
        return null;
    }
}
