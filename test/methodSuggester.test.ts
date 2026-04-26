import { describe, it, expect } from 'vitest';
import { Entity } from '../src/entityModel';
import { suggestQueryMethods } from '../src/methodSuggester';

const USER: Entity = {
    name: 'User',
    qualifiedName: 'demo.User',
    file: '/x/User.kt',
    declarationLine: 0,
    declarationChar: 0,
    properties: [
        { name: 'firstName', type: 'String', isId: false, isTransient: false, isCollection: false, line: 0, character: 0 },
        { name: 'age', type: 'Int', isId: false, isTransient: false, isCollection: false, line: 1, character: 0 },
        { name: 'active', type: 'Boolean', isId: false, isTransient: false, isCollection: false, line: 2, character: 0 },
        { name: 'email', type: 'String?', isId: false, isTransient: false, isCollection: false, line: 3, character: 0 },
    ],
};

describe('suggestQueryMethods', () => {
    it('emits the canonical findBy + countBy + existsBy + deleteBy variants', () => {
        const labels = suggestQueryMethods(USER, '').map(s => s.label);
        expect(labels).toContain('findByFirstName');
        expect(labels).toContain('countByFirstName');
        expect(labels).toContain('existsByFirstName');
        expect(labels).toContain('deleteByFirstName');
    });

    it('emits operator-aware variants for typed columns', () => {
        const labels = suggestQueryMethods(USER, '').map(s => s.label);
        expect(labels).toContain('findByAgeGreaterThan');
        expect(labels).toContain('findByAgeBetween');
        expect(labels).toContain('findByFirstNameContaining');
        expect(labels).toContain('findByActiveIsTrue');
    });

    it('filters by typed prefix (case-insensitive)', () => {
        const filtered = suggestQueryMethods(USER, 'findByage').map(s => s.label);
        for (const label of filtered) {
            expect(label.toLowerCase()).toMatch(/^findbyage/);
        }
        expect(filtered.length).toBeGreaterThan(0);
    });

    it('emits AND combinations between properties', () => {
        const labels = suggestQueryMethods(USER, '').map(s => s.label);
        expect(labels).toContain('findByFirstNameAndAge');
    });

    it('emits IsNull / IsNotNull for nullable types', () => {
        const labels = suggestQueryMethods(USER, '').map(s => s.label);
        expect(labels).toContain('findByEmailIsNull');
        expect(labels).toContain('findByEmailIsNotNull');
    });
});
