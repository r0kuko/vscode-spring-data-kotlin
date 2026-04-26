import { describe, it, expect } from 'vitest';
import { Entity } from '../src/entityModel';
import { parseQueryMethod, resolveProperty } from '../src/queryMethodParser';

const USER: Entity = {
    name: 'User',
    qualifiedName: 'demo.User',
    file: '/x/User.kt',
    declarationLine: 0,
    declarationChar: 0,
    properties: [
        { name: 'id', type: 'Long', isId: true, isTransient: false, isCollection: false, line: 0, character: 0 },
        { name: 'firstName', type: 'String', isId: false, isTransient: false, isCollection: false, line: 1, character: 0 },
        { name: 'lastName', type: 'String', isId: false, isTransient: false, isCollection: false, line: 2, character: 0 },
        { name: 'email', type: 'String?', isId: false, isTransient: false, isCollection: false, line: 3, character: 0 },
        { name: 'age', type: 'Int', isId: false, isTransient: false, isCollection: false, line: 4, character: 0 },
        { name: 'active', type: 'Boolean', isId: false, isTransient: false, isCollection: false, line: 5, character: 0 },
    ],
};

describe('parseQueryMethod (structure)', () => {
    it('parses a simple findBy', () => {
        const { parsed, problems } = parseQueryMethod('findByFirstName', USER);
        expect(problems).toEqual([]);
        expect(parsed?.subject).toBe('find');
        expect(parsed?.parts.length).toBe(1);
        expect(parsed?.parts[0].rawProperty).toBe('FirstName');
        expect(parsed?.parts[0].operator).toBe('Is');
        expect(parsed?.parts[0].resolvedPath).toBe('firstName');
    });

    it('parses Distinct + Top<n>', () => {
        const { parsed } = parseQueryMethod('findDistinctTop3ByLastName', USER);
        expect(parsed?.distinct).toBe(true);
        expect(parsed?.limit).toBe(3);
    });

    it('parses And/Or chains', () => {
        const { parsed } = parseQueryMethod('findByFirstNameAndLastNameOrEmail', USER);
        expect(parsed?.parts.map(p => p.rawProperty)).toEqual(['FirstName', 'LastName', 'Email']);
        expect(parsed?.parts.map(p => p.connector)).toEqual([undefined, 'And', 'Or']);
    });

    it('detects operator suffixes', () => {
        const { parsed } = parseQueryMethod('findByAgeGreaterThanAndEmailIsNull', USER);
        expect(parsed?.parts[0].operator).toBe('GreaterThan');
        expect(parsed?.parts[0].rawProperty).toBe('Age');
        expect(parsed?.parts[1].operator).toBe('IsNull');
        expect(parsed?.parts[1].rawProperty).toBe('Email');
    });

    it('parses OrderBy clauses', () => {
        const { parsed } = parseQueryMethod('findByActiveOrderByLastNameAscFirstNameDesc', USER);
        expect(parsed?.orderBy).toEqual([
            { property: 'LastName', direction: 'Asc' },
            { property: 'FirstName', direction: 'Desc' },
        ]);
    });

    it('parses count / exists / delete subjects', () => {
        expect(parseQueryMethod('countByActive', USER).parsed?.subject).toBe('count');
        expect(parseQueryMethod('existsByEmail', USER).parsed?.subject).toBe('exists');
        expect(parseQueryMethod('deleteByActive', USER).parsed?.subject).toBe('delete');
    });

    it('reports unknownProperty for typos', () => {
        const { problems } = parseQueryMethod('findByFirsName', USER);
        expect(problems.length).toBe(1);
        expect(problems[0].code).toBe('unknownProperty');
        expect(problems[0].message).toContain('FirsName');
    });

    it('does not split inside identifiers like Brand', () => {
        const entity: Entity = {
            ...USER,
            properties: [
                { name: 'brand', type: 'String', isId: false, isTransient: false, isCollection: false, line: 0, character: 0 },
                { name: 'price', type: 'Int', isId: false, isTransient: false, isCollection: false, line: 0, character: 0 },
            ],
        };
        const { parsed, problems } = parseQueryMethod('findByBrandAndPrice', entity);
        expect(problems).toEqual([]);
        expect(parsed?.parts.map(p => p.rawProperty)).toEqual(['Brand', 'Price']);
    });

    it('reports info diagnostic when subject is unrecognized', () => {
        const { problems } = parseQueryMethod('frobnicateByFoo', USER);
        expect(problems[0].code).toBe('unknownSubject');
    });

    it('reports emptyCriteria when method ends in By', () => {
        const { problems } = parseQueryMethod('findBy', USER);
        expect(problems[0].code).toBe('emptyCriteria');
    });

    it('accepts findAll without an entity match', () => {
        const { parsed, problems } = parseQueryMethod('findAll', USER);
        expect(problems).toEqual([]);
        expect(parsed?.parts).toEqual([]);
    });
});

describe('resolveProperty', () => {
    it('returns the canonical camelCase name', () => {
        expect(resolveProperty('FirstName', USER)).toBe('firstName');
    });

    it('returns undefined for unknown', () => {
        expect(resolveProperty('Nope', USER)).toBeUndefined();
    });

    it('falls back to nested resolution', () => {
        const entity: Entity = {
            ...USER,
            properties: [
                ...USER.properties,
                { name: 'address', type: 'Address', isId: false, isTransient: false, isCollection: false, line: 0, character: 0 },
            ],
        };
        expect(resolveProperty('AddressZipCode', entity)).toBe('address.zipCode');
    });
});
