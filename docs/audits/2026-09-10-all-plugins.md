# All-plugin standards, UI, and performance audit

Date: 2026-09-10

Author: ixxxxoooo

Scope: all 40 built-in plugins in the current working tree, including the earlier performance and native screenshot changes.

## Assessment

The plugin collection does **not** yet meet the requested reliability and responsiveness standard. Basic packaging is consistent, and earlier fixes substantially improve OCR, screenshot pins, SQL formatting, clipboard races, and note persistence. However, this audit reproduced data-loss paths, stale results, incorrect displayed data, resource leaks, and an English-only render failure. Passing the existing test suite does not cover these cases.

This report records remaining defects, not fixes implemented by this audit. Production source was not changed during this audit. Earlier implementation and its validation are documented separately in [remediation](2026-09-10-remediation.md) and [native capture and pins](2026-09-10-native-capture-pins.md).

### Work plan and completed steps

1. Inventory every manifest, entry, dependency boundary, local test, locale reference, and theme token.
2. Read plugin opening, input, persistence, asynchronous completion, and teardown paths; trace relevant native commands and host services.
3. Run the existing tests, type/build checks, and scoped lint; reproduce concrete failure sequences with mocked external I/O.
4. Measure selected algorithms with bounded synthetic inputs; inspect all default plugin views in both themes and two language/size combinations.
5. Archive evidence outside normal test discovery, record the complete plugin matrix, and define repair/acceptance priorities.

All five audit steps are complete. Native Release acceptance and repairs to the findings below remain open.

## Validation and limitations

| Check                                                 | Result                           | Interpretation                                                                                           |
| ----------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Built-in manifests / existing Vue entries             | 40 / 40                          | Required basic fields and entry files present                                                            |
| Local test-file presence                              | 40 / 40                          | Presence only; many tests check mounting rather than real behavior                                       |
| Cross-plugin direct imports                           | None found                       | Static scan; not a proof about arbitrary runtime loading                                                 |
| Manifest and feature icon registration                | All scanned icons registered     | Does not certify every icon used inside templates                                                        |
| Existing frontend tests                               | 89 suites, 450 tests passed      | Fresh audit baseline, 30.64 s                                                                            |
| Type check, SDK generation, production frontend build | Passed                           | Build phase 9.45 s; not a packaged native Release test                                                   |
| Scoped ESLint                                         | 0 errors, 59 warnings            | `plugins/`, registry, plugin views, and composables; not the repository-wide warning count               |
| Failure probes                                        | 15 reproduced sequences          | Tests intentionally assert the **bad baseline**; archived as `.spec.ts.txt`, excluded from regular tests |
| Locale compilation                                    | 3,278 strings checked; 1 failure | English `jsonFormatter.editorPlaceholder`                                                                |
| Browser render review                                 | 160 snapshots                    | 40 × two themes × English 900×620 / Chinese 640×480                                                      |

Post-commit verification of `1afc932` (after ESLint/Prettier hooks): all 450 tests passed again in 19.23 s; type/SDK/build checks passed (Vite 9.54 s); **repository-wide** ESLint passed with 0 errors / 107 warnings. Logs are archived in the evidence index. The earlier scoped count and historical native-run count above refer to their respective runs.

The browser harness mounts the actual Vue components, CSS, editors, and locale dictionaries with Vue Router and Pinia. Native APIs, files, notifications, system changes, and HTTP are mocked; external browser requests are blocked. AI is disabled, most collections are empty, and process/weather/system data are synthetic. No user files were renamed, no hosts/DNS settings were changed, and no external messages were sent.

The final render sweep has no captured component exceptions in Chinese. English JSON rendering fails in both themes. Default snapshots show no horizontal element overflow in either viewport. This does **not** cover populated tables, every dialog, long translations, full keyboard navigation, native title bars, TCC permissions, or every application state. The small translator toolbar visibly wraps labels awkwardly despite staying inside the viewport.

Initial harness failures from missing mocks and Vite dependency reloads were corrected and the affected sweep repeated. Those failures are not attributed to Fasty. Browser `elapsedMs` includes deliberate waits, module loading, and screenshots; it is **not an opening-performance measurement**. Chrome rendering cannot certify WKWebView input latency or macOS compositor smoothness.

Evidence: [index and reproduction instructions](2026-09-10-all-plugins-evidence/README.md). Full screenshots are retained locally under `output/playwright/`; portable contact sheets and selected full-resolution examples are archived with the report.

## Priority findings

P1 means a release blocker for the affected workflow. P2 means a reproducible or source-established defect to fix before claiming full quality. P3 covers maintainability and bounded optimization work. “Probe” means executed against real production logic with external I/O mocked; “source” means code-path inspection, not an end-to-end reproduction.

### P1: batch rename can target the same file twice

**Probe:** `a1.txt` and `a2.txt`, replacing the regular expression `\d` with an empty string, both call rename with `/synthetic/a.txt`. [BatchRename.vue](../../plugins/batch-rename/BatchRename.vue) does not preflight duplicate targets, existing destinations, invalid names, or backup collisions. [fs.rs](../../src-tauri/src/commands/fs.rs) delegates to `std::fs::rename`, which can replace an existing destination on macOS.

Preflight the complete batch before any write, reject duplicate/occupied destinations and path separators, define case-insensitive volume behavior, and avoid overwriting `.bak` files. Execute with a no-clobber primitive and handle partial failures explicitly. Preview success alone must never imply a safe operation.

### P1: Hosts and DNS privileged command construction is unsafe or invalid

**Source:** [HostsSwitch.vue](../../plugins/hosts-switch/HostsSwitch.vue) embeds editable content inside an AppleScript string containing a shell `echo`. Its quote escaping does not safely separate both interpreters, and shell substitutions remain meaningful. `applySchemes` rebuilds the entire `/etc/hosts`, discarding unmanaged existing entries. [DnsSwitch.vue](../../plugins/dns-switch/DnsSwitch.vue) produces nested unescaped quotes around a normal `Wi-Fi` service inside `do shell script`.

Both consumers ignore `exit_code`; [http.rs](../../src-tauri/src/commands/http.rs) returns nonzero exit status as a resolved `CommandResult`, so an unsuccessful system command need not enter the UI's catch path. No privileged operation was executed during this audit.

Move these operations behind typed native commands with validated inputs, safe argument/AppleScript boundaries, exit-status checking, and localized errors. Preserve unmanaged hosts content and create a recoverable backup before replacing only Fasty's managed section. Validate real IPv4/IPv6 addresses, not just a digits-and-dots pattern.

### P1: shared storage can overwrite saved data after a failed read

**Probe:** a rejected `db_get`, followed by initialization and default data insertion, produces `db_put` containing the defaults. [usePluginStorage.ts](../../src/composables/usePluginStorage.ts) swallows load failure and enables autosave after a fixed 100 ms, independently of successful restoration. It has no generic durable fallback, and whole-record writes are not serialized.

Return explicit load status and only enable normal writes after successful recovery or a deliberate recovery decision. Serialize/coalesce writes, flush pending changes safely, and keep a recoverable snapshot. Test read failure, out-of-order writes, fast close, and reopen. The existing keyed plugin routes avoid the previously suspected normal-route owner-ID crossover; that is **not** reported as a defect here.

### P1: formatting and lookup completion can overwrite newer user intent

**Probes:** JSON formatting restores old JSON after the editor is cleared; dictionary and translator results reappear after clear. Sources: [JsonFormatter.vue](../../plugins/json-formatter/JsonFormatter.vue), [useDictionarySearch.ts](../../plugins/dictionary/composables/useDictionarySearch.ts), and [useTranslatorTranslate.ts](../../plugins/translator/composables/useTranslatorTranslate.ts).

Invalidate a generation on every input change, clear, engine/language change, and unmount. Commit results only if the generation and input snapshot still match. Cancel underlying work where supported. Apply the same reviewed pattern to Base64, hash, IP, stock suggestions, and chapter loading, whose source paths also lack complete stale-completion protection.

### P1: English JSON view cannot render

**Browser and compiler reproduction:** [en-US.ts](../../src/locales/en-US.ts), `jsonFormatter.editorPlaceholder`, contains an unescaped JSON object inside an ICU-style message string. `vue-i18n` throws `Invalid token in placeholder: '"name":'`. Both light and dark English snapshots have an empty plugin body. The host error boundary may replace this with an error screen, but it cannot make the formatter usable.

Escape the literal braces using supported message syntax or interpolate a separate example value. Compile both locale dictionaries in CI and mount important views in English as well as Chinese. Existing `mountWithI18n` defaults to Chinese and therefore misses this failure.

### P1: stock identity and weather fallback display incorrect data

**Stock probe:** quotes for market `1`, code `000001`, and market `0`, code `000001` collapse to one entry. [useStockTickerData.ts](../../plugins/stock-ticker/composables/useStockTickerData.ts) keys quotes and alerts by code although request identity is `market.code`. The last response replaces the other instrument's price. Include the market field in the API response and use the compound identity consistently across lists, caches, removals, and notifications.

**Weather probes:** a slow city A response replaces newer city B; retry performs zero requests when the initial load produced no cache; failed air-quality retrieval becomes fabricated AQI `42`, PM2.5 `18.5`, and PM10 `32`. See [useWeatherData.ts](../../plugins/weather/composables/useWeatherData.ts) and [weatherFetchApi.ts](../../plugins/weather/weatherFetchApi.ts). Other numeric defaults can also turn malformed responses into plausible readings. Render missing data as unavailable, preserve labelled cached data, and make retry use the selected city even without cache. Add latest-request protection and validate required response fields.

### P1: text diff blocks the UI with quadratic work

**Measured and source:** [textDiffUtils.ts](../../plugins/text-diff/textDiffUtils.ts) allocates an `(m+1) × (n+1)` number matrix. [useTextDiff.ts](../../plugins/text-diff/composables/useTextDiff.ts) computes it synchronously from reactive input. Two fully changed 3,000-line inputs take a median 264.7 ms in the measured Node environment. A 10,000-by-10,000 input would create roughly 100 million cells; that unsafe workload was not run.

Use a bounded diff algorithm in a cancellable Worker, retain the previous rendered comparison while computing, invalidate outdated jobs, and enforce explicit large-input limits. Debouncing alone does not remove the eventual main-thread freeze.

### P2: close-during-load leaves polling alive

**Probes:** [SystemInfo.vue](../../plugins/system-info/SystemInfo.vue) and [PluginPerfMonitor.vue](../../plugins/plugin-perf-monitor/PluginPerfMonitor.vue) each create a timer after unmount when their initial request resolves late. Similar await-then-register patterns require correction in process manager, AI portal, desktop pet, calendar, IP query, Mermaid, and speed test.

Register disposal before awaiting; add every returned listener to a disposal-aware scope; check disposal after each await that precedes a side effect. Polling needs one request in flight and an explicit hidden-window policy. Repeated open/close must not accumulate listeners, timers, WebViews, or requests.

### P2: persistence and index ordering break normal workflows

**Novel probe:** change reader settings and close before the debounce expires; `pluginData.settings` remains unset. [NovelReader.vue](../../plugins/novel-reader/NovelReader.vue) cancels the pending save without flushing. Its chapter storage also resolves on request success rather than transaction commit; asynchronous transaction rejection can escape the fallback catch. Deleted-book chapter cleanup is not wired into deletion. Use transaction completion, durable error reporting, teardown flush, and chapter reclamation.

**System-control probe:** observed order is `sync_system_control_features`, then `db_put`. [SystemControl.vue](../../plugins/system-control/SystemControl.vue) and [WebLauncher.vue](../../plugins/web-launcher/WebLauncher.vue) mutate injected state and immediately sync native indexes, while host persistence waits 500 ms. Native index services read SQLite, so they can re-index the old settings. Persist successfully before syncing or pass an immutable configuration directly to one transactional native operation. An empty web-launcher list also restores defaults on reopen rather than remaining empty.

### P2: calendar, reminders, port scanning, and editing have additional gaps

- **Calendar probe:** selecting Monday as week start changes the first header to Monday while the first grid date remains Sunday. Rotate both grid and header consistently. Source review also finds a frozen mount-time “today”, incomplete year-change holiday loading, and failed holiday fetches marked as loaded.
- **Todo probe:** a group named `__proto__` throws in a plain-object grouping accumulator. Use a `Map` or a null-prototype dictionary. Reminder checks run only while mounted, so they do not provide a reliable background reminder service.
- **Port scanner source:** `query_port`, `scan_ports`, and `get_listening_ports` in [sysmon.rs](../../src-tauri/src/commands/sysmon.rs) remain synchronous Tauri commands running `lsof.output()`. Move process execution off the synchronous command path. Invalid ranges and process failures return an empty result, conflating failure with “unused”; return structured errors and validate input completely.
- **AI source:** the chat Enter handler lacks an IME composition guard, so confirming Chinese composition can also send a message. Streaming Markdown is rendered inside the message template and can repeatedly parse content during token updates.
- **Weather source:** hourly data requested with `timezone=auto` is matched against UTC `toISOString()`, selecting the wrong hour outside UTC. Store/compare timestamps using the response offset/time zone. The exposed auto-refresh interval setting is not connected to refresh scheduling.

## Standards and UI findings

- **Boundary compliance:** 25 plugins have 38 direct native/private-host import occurrences in the scanner's covered categories. Built-in trust does not make these conform to the project's `fasty-api` contract rule. Route required capabilities through the registry and public facade; regenerate the SDK when capabilities change. Clipboard settings additionally depend on the private host settings store.
- **Types:** 18 explicit `any` occurrences across 11 plugins remain, including lint-suppressed injected data containers. Replace dynamic storage containers with local contracts and validated `unknown` parsing.
- **Missing translations:** 12 literal references across four plugins: `batchRename.backupBeforeRename`; eight chapter drawer keys in novel-reader; `processManager.cpuAlert` and `processManager.cpuAlertThreshold`; `weather.fetchFailed`. Both dictionaries have matching key sets, so locale parity alone does not detect missing keys in both languages. `$t(...) ?? 'fallback'` does not repair this because missing translations normally return the key string.
- **Theme tokens:** 16 references across five plugins use undefined tokens: `--color-border-subtle`, `--color-bg-surface`, `--color-text-quaternary`, or `--color-danger`. Some have literal fallbacks; the reader toolbar's white fallback is visibly wrong in dark mode. Use existing semantic tokens or define fully themed ones.
- **Literal colors and copy:** weather metadata and several decorative/editor styles still contain literal colors. Calendar/weather data labels, Mermaid examples, Sticky Notes welcome content, and the word-counter report retain Chinese content in English mode. Decorative palettes need a documented design-system decision; they are not automatically theme-safe under the current strict rule.
- **Small-window layout:** translator engine labels break into two lines at 640×480. Use a responsive overflow menu, shorter localized labels, or a controlled secondary toolbar instead of cramped wrapping. Most other default layouts remain contained; populated and dialog states need additional checks.
- **Maintainability:** JSON and process-manager script blocks exceed 250 lines. Existing max-function lint warnings use a less strict threshold than the documented 50-line limit, and suppressed `any` also explains why zero lint errors is not standards certification.
- **Native interaction:** shared desktop shortcut/context-menu handling and tests exist. External plugins use an iframe sandbox without `allow-same-origin`, source/origin checks, and registry permissions. This audit did not exercise every clipboard/selection/IME command in an actual WKWebView; native `confirm`/`alert` calls in plugin workflows still need replacement with the common application UI.

## Complete 40-plugin matrix

Every row received manifest/entry/test review, source review, and the four default render snapshots. “Small default” means no dominant algorithmic cost was found in that default state; it is not a Release opening-time pass. All rows also inherit the shared storage and host acceptance concerns where applicable.

| Plugin                                                   | Opening and logic assessment                                                                                                | Functionality / UI / next action                                                                                                                      |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ai-chat](../../plugins/ai-chat)                         | Configuration gates restoration; template Markdown work grows with streamed messages.                                       | Add IME guard, bound repeated Markdown work, flush pending state, and protect delayed event registration. Default disabled-AI UI renders.             |
| [ai-portal](../../plugins/ai-portal)                     | Hidden remote WebViews improve reopening but retain memory; polling starts after awaits.                                    | Fix lifecycle ownership; define hidden-window budget. Session clearing covers local/session storage, not a complete cookie/IndexedDB logout.          |
| [base64-codec](../../plugins/base64-codec)               | Native transform path avoids heavy JS calculation; asynchronous results lack full invalidation.                             | Prevent old encode/decode responses replacing current edits; expose busy/errors; replace direct host calls.                                           |
| [batch-rename](../../plugins/batch-rename)               | Preview reruns across all files and constructs regexes per file.                                                            | P1 target collision/overwrite; validate/preflight entire batch, bound preview work, add missing backup label.                                         |
| [calc-pad](../../plugins/calc-pad)                       | Sequential per-line IPC and repeated lookups grow with document length.                                                     | Preserve generation checks for history as well as display; invalidate on close; eliminate duplicate history keys and batch/incrementally recalculate. |
| [clipboard-history](../../plugins/clipboard-history)     | Existing shallow data, normal history limit, and lifecycle/race fixes help. Favorites still need a scale budget.            | Search/category semantics and private settings-store boundary need alignment; test populated image/favorites lists and native paste.                  |
| [desktop-pet](../../plugins/desktop-pet)                 | Small animation, but hidden visibility and late idle-timer creation need controls.                                          | Token/palette policy; safe close persistence and native drag/click-through tests. Large harness frame is not the real pet window geometry.            |
| [dictionary](../../plugins/dictionary)                   | Results bounded to 30; native lookup.                                                                                       | Reproduced stale completion after clear; cancel speech on teardown and surface lookup failures.                                                       |
| [dns-switch](../../plugins/dns-switch)                   | Small settings UI; privileged subprocess latency is external.                                                               | P1 quoting and ignored exit status; validate addresses and protect service-selection races.                                                           |
| [flip-clock](../../plugins/flip-clock)                   | Six digits keep DOM bounded; recurring animation/audio needs hidden-window policy.                                          | Guard rAF-to-interval registration after teardown, define palette tokens, verify close persistence.                                                   |
| [hash-calculator](../../plugins/hash-calculator)         | 300 ms debounce helps, but four sequential IPC requests copy the same input.                                                | Batch algorithms in one request; latest-result guard; handle rejected copy and timer disposal.                                                        |
| [hosts-switch](../../plugins/hosts-switch)               | Small editor; system write dominates action latency.                                                                        | P1 shell/data boundary and unmanaged-file overwrite; replace browser confirmation and logged-only failures.                                           |
| [ip-query](../../plugins/ip-query)                       | Local/public queries overlap; network timeout and cancellation determine readiness.                                         | Guard query/teardown races, clean copy feedback timers, render S/W coordinates correctly.                                                             |
| [json-formatter](../../plugins/json-formatter)           | Native formatting helps; JS parse/node counting still walks the full result.                                                | P1 English render failure and stale format overwrite; split oversized script; benchmark large editor replacement.                                     |
| [lunar-calendar](../../plugins/lunar-calendar)           | 42-cell calculation is bounded; static lunar library adds cold chunk work.                                                  | Reproduced Monday mismatch; fix today/year/holiday retry and reminder lifecycle. English mode retains Chinese lunar data labels.                      |
| [markdown-preview](../../plugins/markdown-preview)       | Full parse and sanitization in synchronous computed on each edit; large DOM unbounded.                                      | Coalesce preview updates, bound large input, preserve safe sanitization; keep typing independent of preview rendering.                                |
| [memo](../../plugins/memo)                               | Earlier deferred conversion and persistence fixes help; editor dependency graph and full-note searching remain scale costs. | Undefined border token and suppressed dynamic types; test large collections, native reopen, and durability failures.                                  |
| [mermaid-editor](../../plugins/mermaid-editor)           | Heavy library is dynamic, but source initialization awaits import; duplicate initial render and main-thread layout remain.  | Invalidate on clear/close, cancel AI stream, clean late observers, set diagram complexity limits. English default example remains Chinese.            |
| [novel-reader](../../plugins/novel-reader)               | Parser benchmark is fast; chapter transaction count and full TOC need separate scale tests.                                 | Lost settings save, chapter transaction/reclamation issues, stale chapter loading; eight missing labels and dark toolbar fallback.                    |
| [ocr](../../plugins/ocr)                                 | Native Vision worker and background warmup eliminate runtime compilation; queue is bounded.                                 | Verify first-use capture-to-result p95 and permissions; finish disposal checks around image decode and resize registration. No zero-latency claim.    |
| [plugin-perf-monitor](../../plugins/plugin-perf-monitor) | Polling needs visibility and single-flight controls.                                                                        | Reproduced post-unmount timer. Shared-process CPU cannot precisely attribute built-in plugin JS; the UI already acknowledges this limitation.         |
| [port-scanner](../../plugins/port-scanner)               | Synchronous native `lsof` command path can delay command handling.                                                          | Move to blocking worker, distinguish error/empty results, validate full port input, use compound row keys.                                            |
| [process-manager](../../plugins/process-manager)         | Native collection now asynchronous; deep 1,000-row data/sorting and append-only rendering remain.                           | Fix late polling, coalesce refreshes, use bounded virtualization; two missing CPU labels and oversized script; replace browser dialogs.               |
| [screenshot](../../plugins/screenshot)                   | OS capture and native pins are appropriate; initial action still waits for settings/history.                                | Check disposal after every startup await; avoid triggering capture after close; test native TCC, display scale, handoff, and cancellation.            |
| [speed-test](../../plugins/speed-test)                   | Native bounded streaming is improved; small domestic payload and sequential pings distort/extend tests.                     | Add per-run event identity and cancellation on close, fix delayed listener disposal, use valid throughput sample sizes.                               |
| [sql-formatter](../../plugins/sql-formatter)             | Earlier cancellable Worker, timeout, and generation handling address the dominant transform freeze.                         | Retain regression tests; measure large CodeMirror replacement and selection/undo continuity; remove literal theme styles.                             |
| [sticky-notes](../../plugins/sticky-notes)               | Earlier deferred conversion and snapshot fixes help; Tiptap cold graph and full snapshots still need native scale tests.    | Preserve typed storage, theme policy, English welcome content, and multiwindow close/sync correctness.                                                |
| [stock-ticker](../../plugins/stock-ticker)               | Requests overlap without single-flight guards; default list is small.                                                       | P1 market/code collision and wrong alerts; fix stale search, failed-refresh status, late subscriptions, and undefined text token.                     |
| [system-control](../../plugins/system-control)           | Small command list; direct host command boundary remains.                                                                   | Reproduced index sync before persistence; save atomically, rollback failed toggle, and exercise automation-permission denial.                         |
| [system-info](../../plugins/system-info)                 | Native worker already improved; sequential battery load adds readiness cost.                                                | Reproduced ghost interval; parallelize independent loads where useful, pause hidden polling, prevent overlapping refreshes.                           |
| [text-diff](../../plugins/text-diff)                     | P1 quadratic synchronous diff; 3,000 lines per side measured at 264.7 ms median.                                            | Cancellable Worker + bounded algorithm; preserve editor undo/selection when theme changes; lazy-load language support.                                |
| [theme-switch](../../plugins/theme-switch)               | Minimal action-only UI, no substantial recurring computation.                                                               | Propagate native failure and avoid hiding as though successful; use public capability. Harness cannot exercise real OS theme change.                  |
| [timestamp-converter](../../plugins/timestamp-converter) | Small computed results and cleaned recurring clock.                                                                         | Fractional/negative timezone labels lose minutes or floor incorrectly; relative time can remain cached because it does not depend on reactive now.    |
| [todo-list](../../plugins/todo-list)                     | Full reactive lists/grouping need a large-data bound.                                                                       | Reproduced prototype group crash; reminders stop on unmount and overdue display lacks a ticking dependency; undefined text token.                     |
| [translator](../../plugins/translator)                   | Comparison waits for both engines, delaying fast results; requests lack complete cancellation.                              | Reproduced clear/result race; publish each engine independently; small-window labels wrap; undefined danger token.                                    |
| [url-codec](../../plugins/url-codec)                     | Small default; synchronous transforms have no large-input bound.                                                            | Keep validation errors separate from output so swap cannot replace input with an error message; await copy errors.                                    |
| [uuid-generator](../../plugins/uuid-generator)           | Small default list; HTML `max` does not enforce the allocation bound in code.                                               | Clamp/validate count, use cryptographic UUID generation, clean feedback timer, and handle clipboard failure.                                          |
| [weather](../../plugins/weather)                         | Cache helps reopening; fallback fetch lacks a timeout and request identity.                                                 | Reproduced stale city, dead retry, fabricated AQI; fix time zones, interval setting, response validation, and English metadata.                       |
| [web-launcher](../../plugins/web-launcher)               | Small list; no expensive steady-state computation identified.                                                               | Persist before syncing index; preserve intentionally empty configuration; validate URL scheme and duplicate keywords; localized common dialogs.       |
| [word-counter](../../plugins/word-counter)               | 1 million UTF-16 units take 21.5 ms median per calculation before rendering.                                                | Coalesce/Worker for large text; clarify Unicode/grapheme semantics, translate report/duration, and make paste fallback work after rejection.          |

## Algorithm measurements

Environment: Node v24.11.1, macOS arm64; seven measured samples per case. Median and maximum are reported, **not p95**. These are algorithm-level observations, not native frame traces. Markdown uses jsdom/DOMPurify and must not be treated as Chrome or WebKit timing.

| Workload                                     |   Median |  Maximum |
| -------------------------------------------- | -------: | -------: |
| Diff, 500 fully changed lines per side       |   6.7 ms |  10.9 ms |
| Diff, 1,500 fully changed lines per side     |  64.5 ms |  74.6 ms |
| Diff, 3,000 fully changed lines per side     | 264.7 ms | 288.9 ms |
| Word count, 100,000 UTF-16 units             |   1.8 ms |  13.5 ms |
| Word count, 1,000,000 UTF-16 units           |  21.5 ms |  24.4 ms |
| Markdown parse/sanitize, 10,000 units, jsdom |  24.4 ms |  72.5 ms |
| Markdown parse/sanitize, 50,000 units, jsdom |  98.7 ms | 127.8 ms |
| Novel parse, 3,510,893 units                 |   3.3 ms |   6.4 ms |
| Lunar grid, 42 cells                         |   3.1 ms |   9.0 ms |

The novel parser and calendar grid do not justify an immediate Worker rewrite from these measurements. Prioritize actual bottlenecks: diff, streamed/large Markdown, full editor transactions, repeated IPC, and overlapping requests. Keep an immediate input state and independently update expensive derived views.

## Repair order and acceptance targets

1. **Data and command correctness:** rename no-clobber, safe Hosts/DNS operations, storage recovery/readiness, English JSON, stale writes, compound stock identity, truthful weather states.
2. **Responsiveness and lifetime:** bounded diff Worker, shared request-generation/disposal patterns, polling coalescing/visibility, editor/Markdown scheduling, transaction-safe persistence and index ordering.
3. **Consistent UI and standards:** missing translations and tokens, IME/selection behavior, responsive toolbars, public API boundaries, typed plugin data, remaining large components and repeated patterns.
4. **Native acceptance:** instrument a packaged Release build; measure from invocation to first usable content and from input to paint, separately from background data completion. Repeat cold/warm starts and open/close cycles with realistic populated data.

Proposed measurable targets, not results already achieved:

- Visible input feedback p95 under 100 ms; aim for a 16.7 ms frame budget at 60 Hz, with no avoidable main-thread task over 50 ms during typing or dragging.
- Warm plugin invocation to usable local controls p95 under 100 ms; report cold startup separately and attribute module parse, storage, native IPC, and first paint.
- OCR: show capture controls immediately; for a declared reference image/hardware after permission grant, target capture-to-result p95 under 1 second. Measure first recognition both before and after warmup. Do not hide first-use permissions, queue wait, image decode, or capture behind an engine-only timing.
- At least 100 open/close cycles: no increasing active timer/listener/request counts; settled memory reaches a stable plateau. Hidden plugins perform only explicitly required background work.
- Failure matrix: network timeout/offline, denied TCC, full disk/read failure, unavailable database, rapid clear/switch/close, process failure, large input, and multiwindow edits must preserve data and provide a recoverable state.

“0 ms” can describe a design aspiration for an already prepared shell, but it is not a physically meaningful guarantee for cold module loading, OS permissions, image capture, or recognition. The release decision should use these bounded acceptance tests instead of a blanket “perfect” label.
