package com.acme.sample.domain

import jakarta.persistence.*

@Entity
@Table(name = "products")
class Product(
    @Id
    @GeneratedValue
    val id: Long = 0,
    val sku: String,
    val brand: String,
    val priceCents: Int,
    val active: Boolean = true,
)
