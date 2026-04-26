package com.acme.sample.repository

import com.acme.sample.domain.Order
import com.acme.sample.domain.OrderStatus
import com.acme.sample.domain.User
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.repository.query.Param

interface OrderRepository : JpaRepository<Order, Long> {

    fun findByUser(user: User): List<Order>

    fun findByUserAndStatus(user: User, status: OrderStatus): List<Order>

    fun findFirstByUserOrderByPlacedAtDesc(user: User): Order?

    fun countByStatus(status: OrderStatus): Long

    // Nested property — exercises the resolver:
    fun findByUserEmail(email: String): List<Order>
}
