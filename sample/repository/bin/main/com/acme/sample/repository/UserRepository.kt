package com.acme.sample.repository

import com.acme.sample.domain.User
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.transaction.annotation.Transactional
import java.time.Instant

/**
 * Try editing this file with the extension installed:
 *  - Hover any method to see its derivation tree.
 *  - Type `findBy` on a new line and watch completion suggest column-aware variants.
 *  - Add a typo (e.g. `findByEmailAdres`) and a red underline appears.
 */
interface UserRepository : JpaRepository<User, Long> {

    fun findByEmail(email: String): User?

    fun findByFirstNameAndLastName(firstName: String, lastName: String): List<User>

    fun findByAgeGreaterThanEqual(min: Int): List<User>

    fun findByActiveTrueOrderByCreatedAtDesc(): List<User>

    fun countByActive(active: Boolean): Long

    fun existsByEmail(email: String): Boolean

    // Intentionally broken to demonstrate diagnostics:
    fun findByEmalilContaining(fragment: String): List<User>

    @Query("select u from User u where u.createdAt < :before")
    fun findStaleUsers(before: Instant): List<User>

    @Modifying
    @Transactional
    fun deleteByActiveFalseAndCreatedAtBefore(before: Instant): Long
}
