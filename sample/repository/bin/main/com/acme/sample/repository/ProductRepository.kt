package com.acme.sample.repository

import com.acme.sample.domain.Product
import org.springframework.data.jpa.repository.JpaRepository

interface ProductRepository : JpaRepository<Product, Long> {

    fun findBySku(sku: String): Product?

    fun findByBrandAndActiveTrue(brand: String): List<Product>

    fun findByPriceCentsBetween(low: Int, high: Int): List<Product>

    // Demonstrates Distinct + Top<n>
    fun findDistinctTop5ByActiveTrueOrderByPriceCentsAsc(): List<Product>
    
}
