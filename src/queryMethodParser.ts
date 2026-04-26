import {
    Entity,
    EntityProperty,
    OrderByClause,
    ParsedQueryMethod,
    QueryMethodPart,
    QueryOperator,
    QueryProblem,
    QuerySubject,
} from './entityModel';

/** Subjects recognized as derived-query starters. */
const SUBJECT_PREFIXES: ReadonlyArray<{ subject: QuerySubject; prefixes: string[] }> = [
    { subject: 'find', prefixes: ['find', 'read', 'get', 'query', 'search', 'stream'] },
    { subject: 'exists', prefixes: ['exists'] },
    { subject: 'count', prefixes: ['count'] },
    { subject: 'delete', prefixes: ['delete', 'remove'] },
];

/** Operator suffixes ordered longest-first so `IsNotNull` beats `Not`. */
const OPERATOR_SUFFIXES: ReadonlyArray<QueryOperator> = [
    'GreaterThanEqual',
    'LessThanEqual',
    'GreaterThan',
    'LessThan',
    'NotContaining',
    'Containing',
    'StartingWith',
    'EndingWith',
    'IsNotNull',
    'IsNull',
    'NotLike',
    'Like',
    'NotIn',
    'NotEmpty',
    'Empty',
    'Between',
    'After',
    'Before',
    'Equals',
    'True',
    'False',
    'Regex',
    'Near',
    'Within',
    'In',
    'Is',
    'Not',
];

const OPERATORS_NO_ARG: ReadonlySet<QueryOperator> = new Set([
    'IsNull', 'IsNotNull', 'True', 'False', 'Empty', 'NotEmpty',
]);
const OPERATORS_TWO_ARGS: ReadonlySet<QueryOperator> = new Set(['Between']);
const OPERATORS_COLLECTION: ReadonlySet<QueryOperator> = new Set(['In', 'NotIn']);

export interface ParseResult {
    parsed?: ParsedQueryMethod;
    problems: QueryProblem[];
}

/**
 * Parse a Spring Data derived query method name (no `@Query` annotation).
 * Returns the structured form plus any validation problems against the
 * supplied entity. Pass `undefined` for `entity` when only a syntactic
 * structure check is desired.
 */
export function parseQueryMethod(
    name: string,
    entity: Entity | undefined,
    extraSubjects: readonly string[] = [],
): ParseResult {
    const problems: QueryProblem[] = [];

    const subjectMatch = matchSubject(name, extraSubjects);
    if (!subjectMatch) {
        problems.push({
            severity: 'info',
            code: 'unknownSubject',
            message: `'${name}' does not start with a Spring Data query subject (find/read/get/query/search/stream/exists/count/delete/remove).`,
            nameStart: 0,
            nameEnd: name.length,
        });
        return { problems };
    }

    const { subject, prefixLen } = subjectMatch;
    let cursor = prefixLen;
    let distinct = false;
    let limit: number | undefined;
    let projection: string | undefined;

    if (name.startsWith('Distinct', cursor)) {
        distinct = true;
        cursor += 'Distinct'.length;
    }
    const topMatch = /^(Top|First)(\d*)/.exec(name.slice(cursor));
    if (topMatch) {
        limit = topMatch[2] ? parseInt(topMatch[2], 10) : 1;
        cursor += topMatch[0].length;
    }

    const byIdx = name.indexOf('By', cursor);
    if (byIdx < 0) {
        // No `By` -> still valid for things like `findAll`, `count`, `deleteAll`.
        const tail = name.slice(cursor);
        if (tail && tail !== 'All' && !/^All[A-Z]/.test(tail)) {
            projection = tail;
        }
        return {
            parsed: { subject, distinct, limit, projection, parts: [], orderBy: [] },
            problems,
        };
    }
    const proj = name.slice(cursor, byIdx);
    if (proj && proj !== 'All' && !/^All/.test(proj)) projection = proj;
    cursor = byIdx + 'By'.length;

    let criteriaTail = name.slice(cursor);
    let orderBy: OrderByClause[] = [];
    const orderIdx = criteriaTail.indexOf('OrderBy');
    if (orderIdx >= 0) {
        orderBy = parseOrderBy(criteriaTail.slice(orderIdx + 'OrderBy'.length));
        criteriaTail = criteriaTail.slice(0, orderIdx);
    }

    if (criteriaTail.length === 0) {
        problems.push({
            severity: 'error',
            code: 'emptyCriteria',
            message: 'Method ends with `By` but no property name follows.',
            nameStart: byIdx,
            nameEnd: name.length,
        });
        return { problems };
    }

    const parts = splitOnAndOr(criteriaTail, cursor);
    const resolvedParts: QueryMethodPart[] = [];
    for (const raw of parts) {
        const { property, operator } = splitOperator(raw.token);
        const part: QueryMethodPart = {
            rawProperty: property,
            operator,
            ignoreCase: false,
            connector: raw.connector,
        };
        if (entity) {
            const resolution = resolveProperty(property, entity);
            if (!resolution) {
                problems.push({
                    severity: 'error',
                    code: 'unknownProperty',
                    message: `Property '${property}' is not declared on entity '${entity.name}'.`,
                    nameStart: raw.start,
                    nameEnd: raw.start + raw.token.length,
                });
            } else {
                part.resolvedPath = resolution;
            }
        }
        resolvedParts.push(part);
    }

    return {
        parsed: { subject, distinct, limit, projection, parts: resolvedParts, orderBy },
        problems,
    };
}

function matchSubject(
    name: string,
    extra: readonly string[],
): { subject: QuerySubject; prefixLen: number } | undefined {
    for (const { subject, prefixes } of SUBJECT_PREFIXES) {
        for (const prefix of prefixes) {
            if (name.startsWith(prefix) && (name.length === prefix.length || /[A-Z]/.test(name[prefix.length]))) {
                return { subject, prefixLen: prefix.length };
            }
        }
    }
    for (const prefix of extra) {
        if (name.startsWith(prefix) && (name.length === prefix.length || /[A-Z]/.test(name[prefix.length]))) {
            return { subject: 'find', prefixLen: prefix.length };
        }
    }
    return undefined;
}

function splitOnAndOr(s: string, base: number): Array<{ token: string; start: number; connector?: 'And' | 'Or' }> {
    const out: Array<{ token: string; start: number; connector?: 'And' | 'Or' }> = [];
    let cursor = 0;
    let lastConnector: 'And' | 'Or' | undefined;
    let lastStart = 0;
    while (cursor < s.length) {
        const andIdx = indexOfAtBoundary(s, 'And', cursor + 1);
        const orIdx = indexOfAtBoundary(s, 'Or', cursor + 1);
        let nextIdx = -1;
        let nextConn: 'And' | 'Or' | undefined;
        if (andIdx >= 0 && (orIdx < 0 || andIdx < orIdx)) {
            nextIdx = andIdx; nextConn = 'And';
        } else if (orIdx >= 0) {
            nextIdx = orIdx; nextConn = 'Or';
        }
        if (nextIdx < 0) {
            out.push({ token: s.slice(lastStart), start: base + lastStart, connector: lastConnector });
            return out;
        }
        out.push({ token: s.slice(lastStart, nextIdx), start: base + lastStart, connector: lastConnector });
        lastConnector = nextConn;
        lastStart = nextIdx + nextConn!.length;
        cursor = lastStart;
    }
    return out;
}

/**
 * `indexOf` that only matches occurrences of `needle` which sit on a CamelCase
 * boundary — the next character must be an uppercase letter so we don't split
 * inside identifiers like `Brand` (which contains `And`).
 */
function indexOfAtBoundary(s: string, needle: string, from: number): number {
    let idx = from;
    while ((idx = s.indexOf(needle, idx)) !== -1) {
        const after = s[idx + needle.length];
        if (after === undefined || /[A-Z]/.test(after)) return idx;
        idx++;
    }
    return -1;
}

function splitOperator(token: string): { property: string; operator: QueryOperator } {
    for (const op of OPERATOR_SUFFIXES) {
        if (token.endsWith(op) && token.length > op.length) {
            return { property: token.slice(0, token.length - op.length), operator: op };
        }
    }
    return { property: token, operator: 'Is' };
}

function parseOrderBy(s: string): OrderByClause[] {
    const out: OrderByClause[] = [];
    if (!s) return out;
    // OrderByXAscByYDesc — split into chunks ending in Asc/Desc.
    const re = /([A-Z][A-Za-z0-9_.]*?)(Asc|Desc)(?=[A-Z]|$)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s)) !== null) {
        out.push({ property: m[1], direction: m[2] as 'Asc' | 'Desc' });
    }
    if (out.length === 0 && s) {
        out.push({ property: s, direction: 'Asc' });
    }
    return out;
}

/**
 * Resolve a (possibly nested) property path against an entity. Supports
 * camelCase + nested segments. Returns the dotted resolved path, or undefined
 * if no resolution exists.
 */
export function resolveProperty(rawProperty: string, entity: Entity): string | undefined {
    const lcFirst = (s: string) => s ? s[0].toLowerCase() + s.slice(1) : s;
    // Try the longest greedy match first, then progressively shorter prefixes.
    for (let cut = rawProperty.length; cut > 0; cut--) {
        const head = rawProperty.slice(0, cut);
        const tail = rawProperty.slice(cut);
        const headProp = findProperty(entity.properties, lcFirst(head));
        if (!headProp) continue;
        if (tail.length === 0) return headProp.name;
        // Only allow nested resolution when the head looks like a reference
        // type (i.e. neither a primitive/string nor a collection). Otherwise
        // `findByLastNameAsdf` would falsely resolve as `lastName.asdf`.
        if (!looksNestable(headProp.type)) continue;
        return `${headProp.name}.${lcFirst(tail)}`;
    }
    return undefined;
}

const PRIMITIVE_LIKE = new Set([
    'String', 'Char', 'CharSequence', 'Boolean',
    'Byte', 'Short', 'Int', 'Long', 'Float', 'Double',
    'Number', 'BigDecimal', 'BigInteger',
    'Instant', 'LocalDate', 'LocalDateTime', 'LocalTime',
    'OffsetDateTime', 'ZonedDateTime', 'Date', 'Timestamp',
    'UUID', 'URL', 'URI', 'ByteArray',
]);

function looksNestable(type: string): boolean {
    const head = type.replace(/\?$/, '').replace(/\s*<.*$/, '').trim();
    if (!head || /^[a-z]/.test(head)) return false;
    if (PRIMITIVE_LIKE.has(head)) return false;
    if (/^(List|Set|Collection|Iterable|Sequence|Map|Array|MutableList|MutableSet|MutableMap)$/.test(head)) return false;
    return true;
}

function findProperty(properties: readonly EntityProperty[], camelName: string): EntityProperty | undefined {
    for (const p of properties) {
        if (p.name === camelName) return p;
    }
    // Fall back to case-insensitive comparison (Spring Data is also tolerant
    // about underscored variants).
    const lower = camelName.toLowerCase();
    for (const p of properties) {
        if (p.name.toLowerCase() === lower) return p;
    }
    return undefined;
}

/** Convenience: number of values consumed by an operator. */
export function operatorArity(op: QueryOperator): 0 | 1 | 2 {
    if (OPERATORS_NO_ARG.has(op)) return 0;
    if (OPERATORS_TWO_ARGS.has(op)) return 2;
    if (OPERATORS_COLLECTION.has(op)) return 1;
    return 1;
}
