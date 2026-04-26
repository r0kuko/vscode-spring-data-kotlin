import { describe, it, expect } from 'vitest';
import { analyzeFile } from '../src/repositoryAnalyzer';

const ENTITY = `
package demo
import jakarta.persistence.*

@Entity
class User(
    @Id val id: Long,
    val firstName: String,
    val lastName: String,
    val email: String?,
    val age: Int,
)
`;

const REPO = `
package demo
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.jpa.repository.Modifying

interface UserRepository : JpaRepository<User, Long> {
    fun findByFirstName(firstName: String): List<User>
    fun findByEmailIsNull(): List<User>
    fun countByAgeGreaterThan(min: Int): Long
    fun findByLastNameAsdf(): User?

    @Query("select u from User u where u.email = ?1")
    fun lookupByEmail(email: String): User?

    @Modifying
    fun deleteByActive(active: Boolean)
}

interface NotARepository {
    fun foo(): Unit
}
`;

describe('analyzeFile', () => {
    it('extracts the entity', () => {
        const result = analyzeFile(ENTITY, '/x/User.kt');
        expect(result.entities.map(e => e.name)).toEqual(['User']);
    });

    it('extracts repositories with entity & ID type parameters', () => {
        const entityFile = analyzeFile(ENTITY, '/x/User.kt');
        const repoFile = analyzeFile(REPO, '/x/UserRepository.kt', name =>
            entityFile.entities.find(e => e.name === name)
        );
        expect(repoFile.repositories.length).toBe(1);
        const repo = repoFile.repositories[0];
        expect(repo.name).toBe('UserRepository');
        expect(repo.entityName).toBe('User');
        expect(repo.idTypeName).toBe('Long');
        expect(repo.baseInterface).toBe('JpaRepository');
    });

    it('parses every method, with problems for unknown properties', () => {
        const entityFile = analyzeFile(ENTITY, '/x/User.kt');
        const repoFile = analyzeFile(REPO, '/x/UserRepository.kt', name =>
            entityFile.entities.find(e => e.name === name)
        );
        const repo = repoFile.repositories[0];
        const byName = (n: string) => repo.methods.find(m => m.name === n)!;

        expect(byName('findByFirstName').problems).toEqual([]);
        expect(byName('findByEmailIsNull').problems).toEqual([]);
        expect(byName('countByAgeGreaterThan').problems).toEqual([]);

        const bad = byName('findByLastNameAsdf');
        expect(bad.problems.length).toBe(1);
        expect(bad.problems[0].code).toBe('unknownProperty');
    });

    it('skips parsing for @Query methods', () => {
        const entityFile = analyzeFile(ENTITY, '/x/User.kt');
        const repoFile = analyzeFile(REPO, '/x/UserRepository.kt', name =>
            entityFile.entities.find(e => e.name === name)
        );
        const m = repoFile.repositories[0].methods.find(x => x.name === 'lookupByEmail')!;
        expect(m.hasQueryAnnotation).toBe(true);
        expect(m.problems).toEqual([]);
        expect(m.parsed).toBeUndefined();
    });

    it('classifies methods for gutter-icon selection', () => {
        const entityFile = analyzeFile(ENTITY, '/x/User.kt');
        const repoFile = analyzeFile(REPO, '/x/UserRepository.kt', name =>
            entityFile.entities.find(e => e.name === name)
        );
        const repo = repoFile.repositories[0];
        const byName = (n: string) => repo.methods.find(m => m.name === n)!;
        expect(byName('findByFirstName').category).toBe('find-collection');
        expect(byName('findByLastNameAsdf').category).toBe('find-instance');
        expect(byName('countByAgeGreaterThan').category).toBe('count');
        expect(byName('lookupByEmail').category).toBe('queryMethod');
        expect(byName('deleteByActive').category).toBe('modifying');
    });

    it('ignores non-repository interfaces', () => {
        const entityFile = analyzeFile(ENTITY, '/x/User.kt');
        const repoFile = analyzeFile(REPO, '/x/UserRepository.kt', name =>
            entityFile.entities.find(e => e.name === name)
        );
        expect(repoFile.repositories.find(r => r.name === 'NotARepository')).toBeUndefined();
    });
});
