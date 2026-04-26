package com.acme.sample.domain

import jakarta.persistence.*
import java.time.Instant

@Entity
@Table(name = "users")
class User(
    @Id
    @GeneratedValue
    val id: Long = 0,

    @Column(nullable = false, unique = true)
    val email: String,

    @Column(name = "first_name")
    val firstName: String,

    @Column(name = "last_name")
    val lastName: String,

    val age: Int,

    val active: Boolean = true,

    val createdAt: Instant = Instant.now(),

    @Transient
    val passwordCache: String? = null,
)
