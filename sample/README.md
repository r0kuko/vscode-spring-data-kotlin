# Spring Data Kotlin — sample workspace

This directory holds a multi-module Spring Boot + Kotlin project that exercises
the extension's features.

Modules:

- `domain/` — JPA entities (`User`, `Order`, `Product`).
- `repository/` — Spring Data repositories with derived query methods,
  `@Query` and `@Modifying` examples, and one **deliberate typo**
  (`findByEmialContaining`) to showcase diagnostics.
- `app/` — Spring Boot launcher (`com.acme.sample.app.SampleApplicationKt`).

Open this folder via the **Run Extension (sample/)** launch configuration in
the parent workspace to see hover, completion, gutter icons and validation in
action against real Spring Data code.

## First-time setup

Kotlin LSP **does not auto-sync Gradle**. Before the `org.springframework.*`
imports can resolve and before the Kotlin LSP project model becomes stable,
run once from this directory:

```sh
./gradlew :repository:dependencies --configuration runtimeClasspath > /dev/null
# or just
./gradlew build -x test
```

This populates the Gradle cache so the LSP can pick up the Spring/JPA jars.

### Known LSP issue

JetBrains' Kotlin LSP `0.1` ships its own bundled IntelliJ platform. If the
Red Hat **Language Support for Java** extension (`redhat.java`) is also
active in the same window it will register `JvmMetaLanguage` a second time
and the LSP will throw
`ImplementationConflictException: Language ... already registered`. The
workaround is to disable `redhat.java` for this workspace (Command Palette →
*Extensions: Disable (Workspace)*); diagnostics from this extension keep
working either way.
