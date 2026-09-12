# Audit evidence

Author: ixxxxoooo

Captured: 2026-09-10, macOS arm64

Archived text output has trailing whitespace and redundant EOF blank lines normalized, and machine-absolute repository paths rewritten to repo-relative (`.`); observations and assertions are unchanged. Keep captured evidence repo-relative when adding or regenerating it.

These artifacts describe the working tree at the time of the [all-plugin audit](../2026-09-10-all-plugins.md). They are a baseline for repair, not a certification that the current defects are acceptable.

## Results

- [15 behavior observations](probe-results.json) and [probe output](probe-output.txt).
- [Algorithm samples](algorithm-measurements.json) and [benchmark output](algorithm-output.txt): seven samples per workload, median/max rather than p95.
- [Static candidates](static-audit.json), [summary](static-summary.json), and [locale compiler result](locale-compilation.json). Static script line numbers inside Vue files are relative to the script block; use the reviewed report for conclusions. Literal-text candidates include technical symbols and are not all defects.
- [Frontend tests](frontend-tests.txt), [frontend build](frontend-build.txt), and [scoped ESLint](scoped-lint.json).
- [Earlier native Rust validation](native-rust-tests.txt), [native pin smoke](native-pin-smoke.txt), and [earlier repository-wide lint](native-repository-lint.txt). Earlier native checks were not rerun during the browser audit.
- Browser observations: [English 900×620](browser-en-900x620.json) and [Chinese 640×480](browser-zh-640x480.json). Synthetic fixtures; external/native operations mocked. `elapsedMs` includes a deliberate 180 ms wait and screenshot overhead and must not be used as a plugin-opening benchmark.

Final source-commit verification (`1afc932`): [450 tests](committed-frontend-tests.txt), [type/SDK/build](committed-frontend-build.txt), and [repository ESLint, 0 errors / 107 warnings](committed-repository-lint.txt).

## Visual review

All 40 default views were captured in both themes at each language/size combination. The 160 full-resolution images remain locally under `output/playwright/`. The following contact sheets are retained in this evidence directory for portable review:

| Plugins, alphabetically                 | English, 900×620         | Chinese, 640×480                |
| --------------------------------------- | ------------------------ | ------------------------------- |
| ai-chat through flip-clock              | [Sheet 1](contact-1.jpg) | [Sheet 1](contact-narrow-1.jpg) |
| hash-calculator through ocr             | [Sheet 2](contact-2.jpg) | [Sheet 2](contact-narrow-2.jpg) |
| plugin-perf-monitor through system-info | [Sheet 3](contact-3.jpg) | [Sheet 3](contact-narrow-3.jpg) |
| text-diff through word-counter          | [Sheet 4](contact-4.jpg) | [Sheet 4](contact-narrow-4.jpg) |

Selected full-resolution examples: [English JSON failure](json-formatter-light.png), [Chinese JSON renders](json-formatter-narrow-light.png), [reader dark toolbar](novel-reader-dark.png), and [translator narrow toolbar](translator-narrow-light.png).

## Reproduction

Use an isolated checkout. The archived probes assert existing bad behavior; successful execution means the defect was reproduced. They must **not** become permanent tests accepting the wrong result. After repair, rewrite the assertion to require correct behavior and place that regression test in the owning plugin or infrastructure suite.

From the repository root:

```sh
cp docs/audits/2026-09-10-all-plugins-evidence/allPluginAuditProbes.spec.ts.txt src/__tests__/allPluginAuditProbes.spec.ts
pnpm exec vitest run src/__tests__/allPluginAuditProbes.spec.ts
cp docs/audits/2026-09-10-all-plugins-evidence/allPluginAuditBench.spec.ts.txt src/__tests__/allPluginAuditBench.spec.ts
pnpm exec vitest run src/__tests__/allPluginAuditBench.spec.ts
```

Remove those two temporary `.spec.ts` copies after reproducing. Their raw result JSON is written under `/tmp/fasty-plugin-*`. The probes use real production components/composables, mocked I/O, and controlled promises/timers; the rename probe never touches real files.

For the static and locale compiler passes, copy `all-plugin-audit.ts.txt` and `all-plugin-locale-audit.ts.txt` into `scripts/` without the `.txt` suffix, run each with `npx tsx`, then remove the temporary copies. The scanner is a heuristic audit aid, not a replacement for ESLint or a complete standards enforcement tool.

The browser fixture is archived as `audit.vite.mjs.txt`, `ui-main.js.txt`, `ui-index.html.txt`, `ui-manifests.json`, `ui-mock.js.txt`, and `ui-tauri.js.txt`. Restore the configuration at `.fasty-audit.vite.mjs`, main/index/manifest files at `output/playwright/audit-harness/`, and the two mocks at `/tmp/fasty-plugin-ui/`. Adjust the configuration's absolute repository path if necessary. Run `pnpm exec vite --config .fasty-audit.vite.mjs`. Open `http://127.0.0.1:1439/output/playwright/audit-harness/index.html` using Playwright CLI.

Before running the archived browser sweeps, set the first viewport to 900×620 and install a route that allows only `http://127.0.0.1:1439/`, `data:`, and `blob:` URLs. Abort all other requests. `browser-sweep.js.txt` captures English; `browser-sweep-narrow.js.txt` changes to 640×480 and captures Chinese. Both use the fixture's `window.mountAudit` API. Allow Vite's initial dependency optimization to finish, then repeat any interrupted sweep; development HMR reloads are harness artifacts. `contact-sheets.py.txt` creates sheets using Pillow from the result JSON and screenshots.

The fixture deliberately excludes the real plugin host shell and its native titlebar, system shortcuts, permissions, and external windows. Errors from unsupported fixture API exports must be fixed in the fixture before attributing a result to the application. Stop the isolated Vite server and browser session and remove the temporary executable fixture files after use.
