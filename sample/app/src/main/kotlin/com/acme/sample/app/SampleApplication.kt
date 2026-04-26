package com.acme.sample.app

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication(scanBasePackages = ["com.acme.sample"])
class SampleApplication

fun main(args: Array<String>) {
    runApplication<SampleApplication>(*args)
}
