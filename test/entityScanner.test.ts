import { describe, it, expect } from 'vitest';
import { findEntities } from '../src/entityScanner';

const SAMPLE = `
package com.acme.demo

import jakarta.persistence.*

@Entity
@Table(name = "users")
class User(
    @Id
    @Column(name = "user_id")
    val id: Long,
    val firstName: String,
    val lastName: String,
    var email: String?,
    @Transient val cachedToken: String? = null,
) {
    @Column var loginCount: Int = 0
    val tags: List<String> = emptyList()
}

class NotAnEntity(val foo: Int)
`;

describe('findEntities', () => {
    it('finds the @Entity class', () => {
        const entities = findEntities(SAMPLE, '/x/User.kt');
        expect(entities.map(e => e.name)).toEqual(['User']);
    });

    it('extracts the table name', () => {
        const [user] = findEntities(SAMPLE, '/x/User.kt');
        expect(user.tableName).toBe('users');
    });

    it('extracts the qualified name from the package', () => {
        const [user] = findEntities(SAMPLE, '/x/User.kt');
        expect(user.qualifiedName).toBe('com.acme.demo.User');
    });

    it('extracts every persistent + transient property', () => {
        const [user] = findEntities(SAMPLE, '/x/User.kt');
        const names = user.properties.map(p => p.name);
        expect(names).toContain('id');
        expect(names).toContain('firstName');
        expect(names).toContain('lastName');
        expect(names).toContain('email');
        expect(names).toContain('cachedToken');
        expect(names).toContain('loginCount');
        expect(names).toContain('tags');
    });

    it('marks @Id and @Transient correctly', () => {
        const [user] = findEntities(SAMPLE, '/x/User.kt');
        const id = user.properties.find(p => p.name === 'id')!;
        const cached = user.properties.find(p => p.name === 'cachedToken')!;
        expect(id.isId).toBe(true);
        expect(cached.isTransient).toBe(true);
    });

    it('detects collection types', () => {
        const [user] = findEntities(SAMPLE, '/x/User.kt');
        const tags = user.properties.find(p => p.name === 'tags')!;
        expect(tags.isCollection).toBe(true);
    });

    it('extracts column names', () => {
        const [user] = findEntities(SAMPLE, '/x/User.kt');
        const id = user.properties.find(p => p.name === 'id')!;
        expect(id.columnName).toBe('user_id');
    });

    it('skips classes without entity annotations', () => {
        const entities = findEntities(SAMPLE, '/x/User.kt');
        expect(entities.find(e => e.name === 'NotAnEntity')).toBeUndefined();
    });
});
