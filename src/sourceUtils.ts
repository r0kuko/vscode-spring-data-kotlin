/**
 * Lexical comment / string stripping shared by all parsers in this package.
 * Preserves byte length and newlines so that line/character offsets stay
 * stable across the original and the stripped source.
 */
export function stripCommentsAndStrings(src: string): string {
    let out = '';
    let i = 0;
    const n = src.length;
    while (i < n) {
        const c = src[i];
        const c2 = src[i + 1];
        // Line comment
        if (c === '/' && c2 === '/') {
            while (i < n && src[i] !== '\n') {
                out += src[i] === '\n' ? '\n' : ' ';
                i++;
            }
            continue;
        }
        // Block comment (Kotlin allows nesting).
        if (c === '/' && c2 === '*') {
            let depth = 1;
            out += '  ';
            i += 2;
            while (i < n && depth > 0) {
                if (src[i] === '/' && src[i + 1] === '*') {
                    depth++; out += '  '; i += 2;
                } else if (src[i] === '*' && src[i + 1] === '/') {
                    depth--; out += '  '; i += 2;
                } else {
                    out += src[i] === '\n' ? '\n' : ' '; i++;
                }
            }
            continue;
        }
        // Triple-quoted string.
        if (c === '"' && c2 === '"' && src[i + 2] === '"') {
            out += '   ';
            i += 3;
            while (i < n) {
                if (src[i] === '"' && src[i + 1] === '"' && src[i + 2] === '"') {
                    out += '   '; i += 3; break;
                }
                out += src[i] === '\n' ? '\n' : ' '; i++;
            }
            continue;
        }
        // Regular string with escape support.
        if (c === '"') {
            out += '"'; i++;
            while (i < n && src[i] !== '"') {
                if (src[i] === '\\' && i + 1 < n) { out += '  '; i += 2; continue; }
                if (src[i] === '\n') { out += '\n'; i++; continue; }
                out += ' '; i++;
            }
            if (i < n) { out += '"'; i++; }
            continue;
        }
        // Char literal.
        if (c === "'") {
            out += "'"; i++;
            while (i < n && src[i] !== "'") {
                if (src[i] === '\\' && i + 1 < n) { out += '  '; i += 2; continue; }
                out += src[i] === '\n' ? '\n' : ' '; i++;
            }
            if (i < n) { out += "'"; i++; }
            continue;
        }
        out += c;
        i++;
    }
    return out;
}

/** Map a character offset in `src` to a `{line, character}` position. */
export function offsetToPosition(src: string, offset: number): { line: number; character: number } {
    let line = 0;
    let lineStart = 0;
    for (let i = 0; i < offset && i < src.length; i++) {
        if (src[i] === '\n') {
            line++;
            lineStart = i + 1;
        }
    }
    return { line, character: offset - lineStart };
}

/** Extract the `package` declaration of a Kotlin file (or '' when absent). */
export function extractPackage(stripped: string): string {
    const m = /\bpackage\s+([\w.]+)/.exec(stripped);
    return m ? m[1] : '';
}
