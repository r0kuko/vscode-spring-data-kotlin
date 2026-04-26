import { Entity, EntityProperty } from './entityModel';

export interface MethodSuggestion {
    label: string;
    detail: string;
    insertText: string;
    /** Helps the IDE rank exact-prefix matches first. */
    sortText: string;
}

const SUBJECT_RETURNS: Record<string, string> = {
    findBy: 'List<{Entity}>',
    findFirstBy: '{Entity}?',
    findOneBy: '{Entity}?',
    findAllBy: 'List<{Entity}>',
    countBy: 'Long',
    existsBy: 'Boolean',
    deleteBy: 'Long',
};

/**
 * Generate the most useful Spring Data derived-method suggestions for a given
 * entity. The list is intentionally small: the IDE filters by typed prefix.
 */
export function suggestQueryMethods(entity: Entity, typed: string): MethodSuggestion[] {
    const properties = entity.properties.filter(p => !p.isTransient);
    const out: MethodSuggestion[] = [];
    const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;

    const baseSubjects: Array<{ subject: string; arity: 1 | 2 }> = [
        { subject: 'findBy', arity: 1 },
        { subject: 'findAllBy', arity: 1 },
        { subject: 'findFirstBy', arity: 1 },
        { subject: 'countBy', arity: 1 },
        { subject: 'existsBy', arity: 1 },
        { subject: 'deleteBy', arity: 1 },
    ];

    for (const prop of properties) {
        const propName = cap(prop.name);
        for (const { subject } of baseSubjects) {
            const label = `${subject}${propName}`;
            if (typed && !label.toLowerCase().startsWith(typed.toLowerCase())) continue;
            out.push(buildSuggestion(label, subject, [prop], entity, ''));
        }
        // Common operator variants.
        for (const op of operatorsFor(prop)) {
            const label = `findBy${propName}${op.suffix}`;
            if (typed && !label.toLowerCase().startsWith(typed.toLowerCase())) continue;
            out.push(buildSuggestion(label, 'findBy', [prop], entity, op.suffix, op.signatureSuffix));
        }
    }

    // Pairwise AND combinations on a small subset to avoid combinatorial blow-up.
    const top = properties.slice(0, Math.min(properties.length, 6));
    for (let i = 0; i < top.length; i++) {
        for (let j = 0; j < top.length; j++) {
            if (i === j) continue;
            const a = top[i];
            const b = top[j];
            const label = `findBy${cap(a.name)}And${cap(b.name)}`;
            if (typed && !label.toLowerCase().startsWith(typed.toLowerCase())) continue;
            out.push(buildSuggestion(label, 'findBy', [a, b], entity, ''));
        }
    }

    return dedupeByLabel(out).slice(0, 100);
}

function buildSuggestion(
    label: string,
    subject: string,
    props: EntityProperty[],
    entity: Entity,
    operatorSuffix: string,
    paramTypeOverride?: string,
): MethodSuggestion {
    const params = props.map((p, i) => `${p.name}: ${normalizeParamType(p.type, paramTypeOverride)}`).join(', ');
    const ret = (SUBJECT_RETURNS[subject] ?? '{Entity}').replace('{Entity}', entity.name);
    const opLabel = operatorSuffix ? ` (${operatorSuffix})` : '';
    return {
        label,
        detail: `${ret} — derived from ${entity.name}${opLabel}`,
        insertText: `${label}(${params}): ${ret}`,
        sortText: `0_${label}`,
    };
}

function operatorsFor(prop: EntityProperty): Array<{ suffix: string; signatureSuffix?: string }> {
    const t = prop.type.replace(/\?$/, '');
    const nullable = prop.type.endsWith('?');
    const out: Array<{ suffix: string; signatureSuffix?: string }> = [];
    if (/^(Int|Long|Short|Byte|Float|Double|BigDecimal|BigInteger)$/.test(t)) {
        out.push({ suffix: 'GreaterThan' }, { suffix: 'LessThan' }, { suffix: 'Between', signatureSuffix: t });
    } else if (/^String$/.test(t)) {
        out.push({ suffix: 'Containing' }, { suffix: 'StartingWith' }, { suffix: 'EndingWith' }, { suffix: 'Like' });
    } else if (/^Boolean$/.test(t)) {
        out.push({ suffix: 'IsTrue' }, { suffix: 'IsFalse' });
    } else if (/^(Instant|LocalDate|LocalDateTime|OffsetDateTime|Date)$/.test(t)) {
        out.push({ suffix: 'After' }, { suffix: 'Before' }, { suffix: 'Between' });
    }
    if (prop.isCollection) out.push({ suffix: 'IsEmpty' }, { suffix: 'IsNotEmpty' });
    if (nullable) out.push({ suffix: 'IsNull' }, { suffix: 'IsNotNull' });
    return out;
}

function normalizeParamType(t: string, override?: string): string {
    if (override) return override;
    return t.replace(/\?$/, '');
}

function dedupeByLabel(items: MethodSuggestion[]): MethodSuggestion[] {
    const seen = new Set<string>();
    const out: MethodSuggestion[] = [];
    for (const s of items) {
        if (seen.has(s.label)) continue;
        seen.add(s.label);
        out.push(s);
    }
    return out;
}
