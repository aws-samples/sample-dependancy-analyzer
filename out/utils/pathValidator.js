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
exports.safePath = safePath;
exports.safeTryPath = safeTryPath;
const path = __importStar(require("path"));
/**
 * Safely joins path segments relative to a trusted base directory
 * and verifies the result stays within that base (prevents path traversal).
 */
function safePath(base, ...segments) {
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
function safeTryPath(base, ...segments) {
    try {
        return safePath(base, ...segments);
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=pathValidator.js.map