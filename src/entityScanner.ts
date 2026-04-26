import { Entity, EntityProperty } from './entityModel';
import { extractPackage, offsetToPosition, stripCommentsAndStrings } from './sourceUtils';

const ENTITY_ANNOS = new Set(['Entity', 'MappedSuperclass', 'Embeddable', 'Document', 'Table', 'RedisHash']);
const ID_ANNOS = new Set(['Id', 'EmbeddedId']);
const TRANSIENT_ANNOS = new Set(['Transient']);

/**
 * Scan a Kotlin source file for `@Entity` (and friends) declarations and
 * extract their property model. The parser is regex-based but tries hard to
 * stay accurate on idiomatic Kotlin (data classes, primary constructors,
 * separate val/var declarations, `@Column(name = "...")`).
 */
export function findEntities(src: string, file: string): Entity[] {
    const stripped = stripCommentsAndStrings(src);
    const pkg = extractPackage(stripped);
    const entities: Entity[] = [];

    // Match `class Foo(` or `class Foo {` or `class Foo : Bar` etc.
    const classRe = /\bclass\s+([A-Z][A-Za-z0-9_]*)\b/g;
    let cm: RegExpExecArray | null;
    while ((cm = classRe.exec(stripped)) !== null) {
        const name = cm[1];
        const nameStart = cm.index + cm[0].indexOf(name);
        // Look at the preceding chars for an annotation that marks this
        // class as an entity. We only care about Spring Data / JPA markers,
        // and we stop the lookback at the previous `}` / `;` so we don't
        // accidentally inherit annotations from an earlier class body.
        const lookbackStart = priorClassBoundary(stripped, cm.index);
        const lookback = stripped.slice(lookbackStart, cm.index);
        if (!hasEntityAnnotation(lookback)) continue;

        // Annotation arguments live inside string literals which the
        // stripper blanked out, so re-read the original src for them.
        const rawLookback = src.slice(lookbackStart, cm.index);
        const tableName = extractTableName(rawLookback);
        const declarationPos = offsetToPosition(stripped, nameStart);
        const bodyStart = locateClassBodyStart(stripped, cm.index + cm[0].length);
        const bodyEnd = bodyStart >= 0 ? findMatchingBrace(stripped, bodyStart) : -1;
        const ctorStart = locateCtorParenStart(stripped, cm.index + cm[0].length, bodyStart);

        const properties: EntityProperty[] = [];
        if (ctorStart >= 0) {
            const ctorEnd = findMatchingParen(stripped, ctorStart);
            if (ctorEnd >= 0) {
                properties.push(...parseConstructorProperties(src, stripped, ctorStart + 1, ctorEnd));
            }
        }
        if (bodyStart >= 0 && bodyEnd >= 0) {
            properties.push(...parseBodyProperties(src, stripped, bodyStart + 1, bodyEnd));
        }

        entities.push({
            name,
            qualifiedName: pkg ? `${pkg}.${name}` : name,
            file,
            declarationLine: declarationPos.line,
            declarationChar: declarationPos.character,
            properties: dedupeProperties(properties),
            tableName,
        });
    }
    return entities;
}

function hasEntityAnnotation(snippet: string): boolean {
    const annoRe = /@(?:[\w.]+\.)?(\w+)/g;
    let m: RegExpExecArray | null;
    while ((m = annoRe.exec(snippet)) !== null) {
        if (ENTITY_ANNOS.has(m[1])) return true;
    }
    return false;
}

function extractTableName(snippet: string): string | undefined {
    const m = /@(?:[\w.]+\.)?Table\s*\(\s*[^)]*name\s*=\s*"([^"]+)"/.exec(snippet);
    return m?.[1];
}

/** Index of the `(` opening the primary constructor, or -1 when absent. */
function locateCtorParenStart(stripped: string, from: number, bodyStart: number): number {
    for (let i = from; i < stripped.length; i++) {
        const c = stripped[i];
        if (c === '(' && (bodyStart < 0 || i < bodyStart)) return i;
        if (c === '{' || c === ':' || c === '\n' && bodyStart < 0) {
            // Stop scanning early-ish; constructor must be on declaration line group.
            if (c === '{') return -1;
        }
        if (bodyStart >= 0 && i >= bodyStart) return -1;
    }
    return -1;
}

function locateClassBodyStart(stripped: string, from: number): number {
    let depth = 0;
    for (let i = from; i < stripped.length; i++) {
        const c = stripped[i];
        if (c === '(') depth++;
        else if (c === ')') depth--;
        else if (c === '{' && depth === 0) return i;
        else if (c === ';' && depth === 0) return -1;
    }
    return -1;
}

function findMatchingBrace(s: string, openIdx: number): number {
    let depth = 0;
    for (let i = openIdx; i < s.length; i++) {
        if (s[i] === '{') depth++;
        else if (s[i] === '}') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

function priorClassBoundary(s: string, idx: number): number {
    for (let i = idx - 1; i >= 0; i--) {
        const c = s[i];
        if (c === '}' || c === ';') return i + 1;
    }
    return 0;
}

function findMatchingParen(s: string, openIdx: number): number {
    let depth = 0;
    for (let i = openIdx; i < s.length; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

/** Split a Kotlin parameter list at top-level commas (ignoring `<>`/`()`/`[]`). */
function splitTopLevelCommas(s: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '(' || c === '<' || c === '[') depth++;
        else if (c === ')' || c === '>' || c === ']') depth--;
        else if (c === ',' && depth === 0) {
            out.push(s.slice(start, i));
            start = i + 1;
        }
    }
    if (start < s.length) out.push(s.slice(start));
    return out;
}

function parseConstructorProperties(src: string, stripped: string, lo: number, hi: number): EntityProperty[] {
    const slice = stripped.slice(lo, hi);
    const rawSlice = src.slice(lo, hi);
    const params = splitTopLevelCommas(slice);
    const props: EntityProperty[] = [];
    let cursor = lo;
    let rawCursor = 0;
    for (const raw of params) {
        const paramLen = raw.length;
        const param = raw.replace(/^[\s,]+/, '');
        const leading = raw.length - param.length;
        const rawParam = rawSlice.slice(rawCursor, rawCursor + paramLen);
        // Only `val` / `var` parameters are persistent properties.
        const m = /(?:^|\s)(val|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([^=]+?)(?:\s*=\s*[^,]+)?$/.exec(param);
        if (m) {
            const propName = m[2];
            const propType = m[3].trim();
            const idxInParam = param.indexOf(propName, param.indexOf(m[1]) + m[1].length);
            const absoluteOffset = cursor + leading + idxInParam;
            const pos = offsetToPosition(stripped, absoluteOffset);
            const annoSnippet = src.slice(Math.max(0, cursor - 256), cursor + leading);
            props.push({
                name: propName,
                type: propType,
                isId: hasAnnotation(param, ID_ANNOS) || hasAnnotation(annoSnippet, ID_ANNOS),
                isTransient: hasAnnotation(param, TRANSIENT_ANNOS) || hasAnnotation(annoSnippet, TRANSIENT_ANNOS),
                isCollection: looksLikeCollection(propType),
                columnName: extractColumnName(rawParam) ?? extractColumnName(annoSnippet),
                line: pos.line,
                character: pos.character,
            });
        }
        cursor += paramLen + 1;
        rawCursor += paramLen + 1;
    }
    return props;
}

function parseBodyProperties(src: string, stripped: string, lo: number, hi: number): EntityProperty[] {
    const props: EntityProperty[] = [];
    const re = /(@[A-Za-z_][\w.]*\s*(?:\([^)]*\)\s*)?)*\b(val|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([^=\n;{}]+?)(?:\s*=\s*[^\n;}]+)?(?=\n|;|}|$)/g;
    re.lastIndex = lo;
    let m: RegExpExecArray | null;
    while ((m = re.exec(stripped)) !== null) {
        if (m.index >= hi) break;
        const propName = m[3];
        const propType = m[4].trim();
        const fullMatch = m[0];
        const annoStart = Math.max(lo, m.index - 256);
        const annoBlock = stripped.slice(annoStart, m.index + fullMatch.indexOf(m[2]));
        const rawAnnoBlock = src.slice(annoStart, m.index + fullMatch.indexOf(m[2]));
        const nameOffset = m.index + fullMatch.indexOf(propName, fullMatch.indexOf(m[2]));
        const pos = offsetToPosition(stripped, nameOffset);
        props.push({
            name: propName,
            type: propType,
            isId: hasAnnotation(annoBlock, ID_ANNOS),
            isTransient: hasAnnotation(annoBlock, TRANSIENT_ANNOS),
            isCollection: looksLikeCollection(propType),
            columnName: extractColumnName(rawAnnoBlock),
            line: pos.line,
            character: pos.character,
        });
    }
    return props;
}

function hasAnnotation(s: string, set: Set<string>): boolean {
    const re = /@(?:[\w.]+\.)?(\w+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s)) !== null) {
        if (set.has(m[1])) return true;
    }
    return false;
}

function extractColumnName(s: string): string | undefined {
    const m = /@(?:[\w.]+\.)?Column\s*\([^)]*name\s*=\s*"([^"]+)"/.exec(s);
    return m?.[1];
}

function looksLikeCollection(type: string): boolean {
    return /^(?:Mutable)?(?:List|Set|Collection|Iterable|Sequence|MutableList|MutableSet)\s*<.*>\??$/.test(type.trim()) ||
        /^Array\s*<.*>\??$/.test(type.trim());
}

function dedupeProperties(props: EntityProperty[]): EntityProperty[] {
    const seen = new Set<string>();
    const out: EntityProperty[] = [];
    for (const p of props) {
        if (seen.has(p.name)) continue;
        seen.add(p.name);
        out.push(p);
    }
    return out;
}
