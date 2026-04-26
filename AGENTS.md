# Repo agent notes

This repository is a sibling of `vscode-kotlin-test-adapter`,
`vscode-kotlinx-coroutine` and `vscode-gradle-kotlin`. They share the
same toolchain (TypeScript + vitest, packaged via `vsce` / `bun`).

When updating the analyzer (`src/repositoryAnalyzer.ts`,
`src/queryMethodParser.ts`, `src/entityModel.ts`):

- Keep the public types (`Entity`, `EntityProperty`, `Repository`,
  `QueryMethod`, `QueryMethodPart`, `QueryProblem`) backwards-compatible
  — they are consumed by `extension.ts` and by the unit tests.
- Always update `test/*.test.ts` for new detection rules.
- Do **not** introduce dependencies on `vscode` from the analyzer; it
  must remain trivially unit-testable in plain Node.

When changing decorations / providers in `src/extension.ts`:

- Re-use `getOrComputeWorkspace()` / `getOrComputeFileResults()` so every
  provider shares one analysis pass per document version.
- Decoration types are recreated on activation only — never per update.
- Diagnostics are cleared on close and refreshed on document change.

When updating the icon script:

- `scripts/generate_icon.js` overlays the Kotlin logo on top of the
  JetBrains Spring Data repository icon. The downloaded sources are
  cached under `scripts/.cache/` and that folder is git-ignored.
- `scripts/fetch_jpa_icons.js` downloads the JpaIcons set referenced by
  `TASK.md` into `images/jpa/`. Run it once after cloning.
