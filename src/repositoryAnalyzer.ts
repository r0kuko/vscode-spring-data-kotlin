import {
    Entity,
    FileAnalysis,
    MethodCategory,
    QueryProblem,
    Repository,
    RepositoryBase,
    RepositoryMethod,
} from './entityModel';
import { findEntities } from './entityScanner';
import { parseQueryMethod } from './queryMethodParser';
import { extractPackage, offsetToPosition, stripCommentsAndStrings } from './sourceUtils';

const REPO_BASE_NAMES = new Map<string, RepositoryBase>([
    ['JpaRepository', 'JpaRepository'],
    ['CrudRepository', 'CrudRepository'],
    ['PagingAndSortingRepository', 'PagingAndSortingRepository'],
    ['ReactiveCrudRepository', 'ReactiveCrudRepository'],
    ['ReactiveSortingRepository', 'ReactiveSortingRepository'],
    ['CoroutineCrudRepository', 'CoroutineCrudRepository'],
    ['CoroutineSortingRepository', 'CoroutineSortingRepository'],
    ['MongoRepository', 'MongoRepository'],
    ['R2dbcRepository', 'R2dbcRepository'],
    ['Repository', 'Repository'],
]);

export interface AnalyzerOptions {
    /** Extra prefixes accepted as derived-query subjects. */
    extraQuerySubjects?: readonly string[];
}

/**
 * Analyze a single Kotlin source file: extract entities and Spring Data
 * repositories. Repositories are validated against entities supplied through
 * `entityResolver`, which the workspace-level driver builds up across files.
 */
export function analyzeFile(
    src: string,
    file: string,
    entityResolver: (simpleName: string) => Entity | undefined = () => undefined,
    options: AnalyzerOptions = {},
): FileAnalysis {
    const stripped = stripCommentsAndStrings(src);
    const entities = findEntities(src, file);
    const repositories = findRepositories(src, stripped, file, entityResolver, options);
    return { file, entities, repositories };
}

function findRepositories(
    src: string,
    stripped: string,
    file: string,
    entityResolver: (simpleName: string) => Entity | undefined,
    options: AnalyzerOptions,
): Repository[] {
    const pkg = extractPackage(stripped);
    const repos: Repository[] = [];
    const interfaceRe = /\binterface\s+([A-Z][A-Za-z0-9_]*)\b\s*(?:<[^>]*>)?\s*:\s*([^{]+)\{/g;
    let m: RegExpExecArray | null;
    while ((m = interfaceRe.exec(stripped)) !== null) {
        const name = m[1];
        const supers = m[2];
        const baseInfo = pickRepositoryBase(supers);
        if (!baseInfo) continue;

        const declarationOffset = m.index + m[0].indexOf(name);
        const declarationPos = offsetToPosition(stripped, declarationOffset);
        const bodyStart = m.index + m[0].lastIndexOf('{');
        const bodyEnd = findMatchingBrace(stripped, bodyStart);
        if (bodyEnd < 0) continue;

        const entity = entityResolver(baseInfo.entityName);
        const methods = parseRepositoryMethods(
            src,
            stripped,
            bodyStart + 1,
            bodyEnd,
            entity,
            options.extraQuerySubjects ?? [],
        );

        repos.push({
            name,
            qualifiedName: pkg ? `${pkg}.${name}` : name,
            file,
            declarationLine: declarationPos.line,
            declarationChar: declarationPos.character,
            entityName: baseInfo.entityName,
            idTypeName: baseInfo.idTypeName,
            baseInterface: baseInfo.base,
            methods,
        });
    }
    return repos;
}

function pickRepositoryBase(supers: string):
    | { base: RepositoryBase; entityName: string; idTypeName: string }
    | undefined {
    const re = /(?:[\w.]+\.)?(\w+)\s*<\s*([A-Za-z_][A-Za-z0-9_]*)\s*,\s*([A-Za-z_][A-Za-z0-9_<>?]*)\s*>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(supers)) !== null) {
        const base = REPO_BASE_NAMES.get(m[1]);
        if (base) {
            return { base, entityName: m[2], idTypeName: m[3] };
        }
    }
    return undefined;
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

function parseRepositoryMethods(
    src: string,
    stripped: string,
    lo: number,
    hi: number,
    entity: Entity | undefined,
    extraSubjects: readonly string[],
): RepositoryMethod[] {
    const methods: RepositoryMethod[] = [];
    const funRe = /\bfun\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
    funRe.lastIndex = lo;
    let m: RegExpExecArray | null;
    while ((m = funRe.exec(stripped)) !== null) {
        if (m.index >= hi) break;
        const methodName = m[1];
        const nameOffset = m.index + m[0].indexOf(methodName);
        const namePos = offsetToPosition(stripped, nameOffset);
        const parenOpen = m.index + m[0].length - 1;
        const parenClose = findMatchingParen(stripped, parenOpen);
        if (parenClose < 0) continue;
        const params = stripped.slice(parenOpen + 1, parenClose).trim();
        const tail = stripped.slice(parenClose + 1, Math.min(hi, parenClose + 256));
        const returnTypeMatch = /^\s*:\s*([^={\n]+?)\s*(?=$|\n|=|\{)/.exec(tail);
        const returnType = returnTypeMatch?.[1]?.trim();

        const lookbackStart = findMethodLookbackStart(stripped, m.index, lo);
        const lookback = stripped.slice(lookbackStart, m.index);
        const hasQueryAnnotation = /@(?:[\w.]+\.)?Query\b/.test(lookback);
        const isModifying = /@(?:[\w.]+\.)?Modifying\b/.test(lookback);
        const isTransactional = /@(?:[\w.]+\.)?Transactional\b/.test(lookback);
        const isProcedure = /@(?:[\w.]+\.)?Procedure\b/.test(lookback);

        const problems: QueryProblem[] = [];
        let parsed;
        if (!hasQueryAnnotation && !isProcedure) {
            const result = parseQueryMethod(methodName, entity, extraSubjects);
            parsed = result.parsed;
            problems.push(...result.problems);
        }

        const category = classifyMethod({
            methodName,
            returnType,
            isModifying,
            hasQueryAnnotation,
            parsed,
            entityName: entity?.name,
        });

        methods.push({
            name: methodName,
            returnType,
            parameters: params,
            hasQueryAnnotation,
            isModifying,
            isTransactional,
            isProcedure,
            line: namePos.line,
            nameStart: namePos.character,
            nameEnd: namePos.character + methodName.length,
            parsed,
            problems,
            category,
        });
    }
    return methods;
}

/**
 * Walk backwards from a `fun` keyword across blank lines + leading
 * annotations + KDoc until the start of the surrounding interface body or
 * the previous `}` / blank line. Returns the offset where the lookback slice
 * should start so we can scan annotations safely.
 */
function findMethodLookbackStart(stripped: string, funOffset: number, lo: number): number {
    let i = funOffset - 1;
    while (i >= lo) {
        const c = stripped[i];
        if (c === '\n') {
            // Allow up to ~6 preceding lines (annotations + KDoc).
            let lineStart = i;
            let blankRun = 0;
            let lines = 0;
            for (let j = i - 1; j >= lo && lines < 8; j--) {
                if (stripped[j] === '\n') {
                    if (blankRun > 0) return lineStart + 1;
                    lineStart = j;
                    lines++;
                    blankRun = 1;
                } else if (!/\s/.test(stripped[j])) {
                    blankRun = 0;
                }
            }
            return Math.max(lo, lineStart);
        }
        i--;
    }
    return lo;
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

function classifyMethod(args: {
    methodName: string;
    returnType?: string;
    isModifying: boolean;
    hasQueryAnnotation: boolean;
    parsed?: import('./entityModel').ParsedQueryMethod;
    entityName?: string;
}): MethodCategory {
    const { methodName, returnType, isModifying, hasQueryAnnotation, parsed, entityName } = args;
    if (isModifying) return 'modifying';
    if (hasQueryAnnotation) return 'queryMethod';
    if (parsed) {
        if (parsed.subject === 'count') return 'count';
        if (parsed.subject === 'delete') return 'delete';
        if (parsed.subject === 'find') {
            if (returnType && /\b(List|Set|Collection|Iterable|Sequence|Flux|Flow|Stream|Page|Slice|Array)\b/.test(returnType)) {
                return 'find-collection';
            }
            if (parsed.projection && entityName && parsed.projection !== entityName) {
                return 'projection';
            }
            return 'find-instance';
        }
    }
    if (/^save/.test(methodName)) return 'save';
    if (/^update/.test(methodName)) return 'update';
    return 'custom';
}
