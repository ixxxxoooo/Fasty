# Performance, Reliability, and Plugin Architecture Audit

Date: 2026-09-10

Author: ixxxxoooo

Reviewed commit: `e6592add8122fa8737df575a7882bcc4f6503dfa`

The project has useful foundations: lazy plugin components, a cached launcher, asynchronous Rust work for many expensive commands, SQLite WAL with separate readers, and frame-coalesced screenshot rendering. However, data persistence, event isolation, OCR cold readiness, and several interaction paths still contain release-relevant defects. Passing the current tests does not establish responsiveness or reliable recovery.

This document records the baseline audit before fixes. Application behavior was not changed during that audit. The subsequent implementation and current validation are recorded in [the remediation report](2026-09-10-remediation.md). Priorities below distinguish P1 release blockers from P2 correctness, responsiveness, and recovery improvements. Timings are observations on this machine, not latency guarantees.

## Verification and scope

| Check                                            | Result                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                      | 79 suites, 422 tests passed                                                                                   |
| Temporary behavior probes against actual modules | 8/8 reproduced the documented defects                                                                         |
| `pnpm build`                                     | Type checking and production frontend build passed; generated SDK contained 135 methods                       |
| `cargo check`                                    | Passed; existing future-compatibility warning for `nom 1.2.4`                                                 |
| `pnpm lint`                                      | Failed: 170 errors and 112 warnings; errors are largely formatting rules, not 170 separate functional defects |
| Plugin manifests and entry files                 | 40/40 have the required fields, existing Vue entries, and local spec files                                    |
| Cross-plugin direct imports                      | None found in the scanned TypeScript/Vue import statements                                                    |
| Native interaction measurement                   | No end-to-end window, compositor, input-latency, or clean-install performance trace collected                 |

Sources reviewed include startup, routing, plugin lifecycle and bridge, persistence, search, clipboard history, OCR, note editors, SQL formatting, and AI streaming. This is not exhaustive functional certification of every command in all 40 plugins. Rust compilation was checked; the full Rust test suite was not run in this audit.

Evidence: [measurements](2026-09-10-evidence/measurements.json), [behavior probe source](2026-09-10-evidence/auditProbes.spec.ts.txt), [probe output](2026-09-10-evidence/behavior-probes.log), and [synthetic OCR fixture](2026-09-10-evidence/ocr-fixture.png).

The probes deliberately assert the current incorrect behavior. They were temporarily run as `src/__tests__/auditProbes.spec.ts` and then removed from normal test discovery. To reproduce, copy the archived source to that path and run `pnpm exec vitest run src/__tests__/auditProbes.spec.ts`; remove the temporary file afterward. Convert these into assertions of the desired behavior when implementing fixes.

## P1 findings

### F01. Sticky Notes and AI Portal call the database API with the wrong signature

Locations: `plugins/sticky-notes/composables/useStickyNotesData.ts:128`, `plugins/ai-portal/aiPortalSettings.ts:76`, `src/services/api-registry/categories/db.ts:9`, and `src/services/fasty-api/api-caller.ts:18`.

The public contract is `db.put(key, value)` and `db.get(key)`, with the plugin ID injected by the host. These callers pass `(pluginId, key, value)` and `(pluginId, key)`. The actual mapper turns `put('sticky-notes', 'notes_v3', payload)` into `{key: 'sticky-notes', value: 'notes_v3'}` and discards the payload. The settings write then overwrites that same key with `settings_v3`. Reads return a key-name string instead of JSON. AI Portal has the same defect.

LocalStorage and the host's generic `data` save can conceal this problem; this finding does not claim that every note is currently lost. The dedicated SQLite recovery path is nevertheless broken. Production `any[]` signatures and permissive DB mocks allow both the build and existing tests to pass.

Fix the call sites, generate typed SDK/API signatures from one contract, validate arguments, and test the real mapper-to-invoke boundary. Cover recovery when localStorage is unavailable. Handle already-written invalid values without deleting valid fallback data.

### F02. External plugins receive clipboard content without permission checks

Locations: `src/services/plugin-bridge.ts:324`, `src/services/api-registry/events.ts:6`, and `src-tauri/src/services/clipboard_service.rs:317`.

Every bridge subscribes to all `FORWARDED_EVENTS` and forwards the payload to its iframe. `clipboard-change` contains the complete clipboard entry. This path never checks `clipboard.read`; API-call permission checks do not protect event delivery. The probe created an unprivileged bridge, delivered synthetic clipboard content, and observed it forwarded without any permission-check invocation.

The iframe's missing `allow-same-origin` is a good isolation measure, but the bridge explicitly transports this data across that boundary. Global plugin lifecycle and stream events also require recipient/ownership review.

Define permissions and recipient rules for events, filter before forwarding, and use targeted delivery where possible. Add a matrix test proving that a plugin cannot receive another plugin's stream or privileged clipboard data.

### F03. OCR first use depends on a runtime Swift compiler and does not warm Vision

Locations: `src-tauri/src/commands/media.rs:217`, `:232`, `:249`, and `:290`; packaging: `src-tauri/build.rs` and `src-tauri/tauri.conf.json`.

The app compiles the OCR helper with `swiftc` on the user's machine when its cache is missing. The background warmup only ensures that this executable exists. It never performs text recognition. Each real request starts a fresh process. A clean consumer Mac without the Swift developer toolchain cannot reliably execute this path.

Warmup and first recognition can also enter `ensure_ocr_binary()` concurrently: the warmup does not take the request mutex. Both write the same source and output path, without atomic publication or a readiness state. Cache validity only checks existence, so changing the embedded Swift source does not invalidate an older helper.

Package a signed helper during the application build, or call Vision through an in-process native bridge. Perform a real recognition request on bundled synthetic text during background warmup; use the same language/accuracy configuration as production. Prefer a persistent worker or dedicated native queue, with explicit readiness, timeout, cancellation, and crash recovery. Do not block the launcher on warmup.

### F04. Sticky Notes synchronization compares a remote note with itself

Location: `plugins/sticky-notes/composables/useStickyNotesData.ts:284`.

`mergeRemoteNotes()` first replaces `allNotes.value` with the incoming notes, then obtains `local` through `currentNote`. The computed now reads the remote record. Therefore `remote.updatedAt <= local.updatedAt` is always true for the matching note, and `applyNoteToEditor()` is skipped. The probe confirmed that the model changed from `old` to `new` while the editor-update callback was never called.

The stale editor can overwrite the newer remote content on the next keystroke. Replacing the whole pool also discards any newer local entries missing from an older snapshot.

Capture local versions before mutation, merge by stable note ID and revision, update the active editor only for a genuinely newer record, and preserve selection. Cover simultaneous edits, stale snapshots, self-originated events, and deletion tombstones.

### F05. SQL minification changes executable semantics after line comments

Locations: `plugins/sql-formatter/sqlFormatUtils.ts:113` and `:203`.

Observed actual output:

```sql
-- Input
select 1; -- first query
select 2;

-- Output
SELECT 1; -- first query SELECT 2;
```

Whitespace collapsing removes the newline that terminates the line comment. The second statement is now commented out. Quoted-string handling does not protect comment boundaries.

Use a dialect-aware tokenizer for minification, preserving necessary line terminators and special comments/hints. Add semantic cases for `--`, MySQL `#`, block comments, and string literals.

## P2 findings

### F06. Note editing performs expensive work on every input

Locations: `plugins/sticky-notes/composables/useStickyNotesEditor.ts:30`, `plugins/sticky-notes/composables/useStickyNotesData.ts:114`, `plugins/memo/composables/useMemoEditor.ts:34`, and `plugins/memo/composables/useMemoData.ts:76`.

Every Sticky Notes editor update exports the entire HTML document, converts it through Turndown, serializes the full note pool into synchronous localStorage, issues two DB calls, and broadcasts synchronization. Other windows parse the pool again. Memo also converts the whole document and deep-clones all notes through `JSON.parse(JSON.stringify(...))`; its deep watcher repeats synchronization even though final persistence is debounced.

The cost grows with document size, note count, and open windows. A debounce around SQLite alone does not remove synchronous conversion/serialization from the input path.

Keep interactive editor updates local, coalesce conversion and persistence, save changed notes instead of whole pools, and serialize writes per document. Add a maximum flush interval plus explicit flush on blur/close, without changing the visible editor's document on each keystroke. Measure input-to-paint with large notes and multiple windows.

### F07. Local launcher results wait for dictionary completion

Locations: `src/stores/search.ts:157`, `src-tauri/src/commands/tools.rs:97`, and `src-tauri/src/services/dictionary/mod.rs:120`.

For ordinary English application names such as `chrome`, `runSearch()` waits for both local search and `runMainPush()` before publishing local results. The probe held dictionary completion pending and confirmed that already-resolved application results remained hidden. This adds to the fixed 120 ms search debounce.

Dictionary lookup calls the system dictionary even when a local entry exists. Its async Rust command runs synchronous dictionary/SQLite work directly rather than using `spawn_blocking`; first dictionary initialization may also import the embedded dictionary.

Publish local results independently, give optional dictionary results a separate lifecycle and budget, and move blocking dictionary work off async workers. Invalidate request generations when the input changes, not only when the delayed request starts. Preserve the selected item by ID when optional results arrive.

### F08. Automatic SQL formatting blocks the UI thread

Locations: `plugins/sql-formatter/SqlFormatter.vue:56`, `:109`, and `src/composables/useCodeEditor.ts:229`.

Formatting runs synchronously after a 100/300 ms timer, then replaces the entire editor document. Debouncing schedules this work later but does not make it nonblocking. Actual `formatSql()` timings in Node were 15 ms for 7.6 KB, 97 ms for 76.9 KB, and 460 ms for 388.9 KB. WebKit timing will differ, but the UI-thread execution path is confirmed.

Use a worker for large inputs, reject stale results, provide cancellation, and preserve editor selection/undo state. Consider explicit formatting or a size-based automatic-format limit. Chunk lazy loading by itself cannot solve execution-time stalls.

### F09. Clipboard requests can overwrite a newer category or query

Location: `plugins/clipboard-history/composables/useClipboardHistoryData.ts:58`.

Search, category changes, polling, clipboard events, and window-show events all call `loadEntries()`. There is no request generation or cancellation guard. The probe resolved the image-category request first and an older all-items request second: the active category stayed `image`, but the displayed entry became text.

Snapshot query/category parameters, reject stale completions, coalesce duplicate refreshes, and keep selection by ID. The unconditional 3-second refresh should be reconciled with event-driven updates and window visibility. Consider immediate keyboard scrolling rather than repeatedly scheduling smooth scrolling during key repeat.

### F10. Async listener setup can complete after teardown

Locations: `src/services/plugin-bridge.ts:324` and `plugins/clipboard-history/composables/useClipboardHistoryLifecycle.ts:41`.

The bridge starts an asynchronous sequence of listener registrations. Cleanup only removes listeners already collected; later resolutions append new listeners after cleanup. The immediate-teardown probe left listeners registered. Clipboard lifecycle setup similarly awaits input registration and data loading before creating additional listeners and a polling interval, with no disposed check.

Track a disposed/generation flag. Dispose any resource immediately if it resolves after teardown, and stop subsequent setup. Register cleanup ownership before awaiting setup. Cover rapid open/close and delayed IPC; merely finding an `onUnmounted` block is insufficient.

### F11. OCR clearing does not invalidate the active request; failures lack boundaries

Locations: `plugins/ocr/composables/useOcrRecognition.ts:153`, `:210`, `src-tauri/src/commands/media.rs:183`, and `:290`.

Clearing the preview does not cancel or invalidate recognition. The probe cleared an in-flight request and observed its text reappear with no source image. The native helper uses `try? handler.perform`, so Vision errors can become an apparently successful empty result. `cmd.output()` has no application-level timeout while holding the global OCR mutex; a hung process can block subsequent requests.

Use request IDs and cancellation for clear/unmount/replacement. Distinguish no text from engine errors, validate language/input limits, return structured errors, bound the queue, kill timed-out workers, and clean temporary images after use. The same service must cover OCR plugin, screenshot preview/editor, and pin-window callers.

### F12. AI request rejection can leave the composer permanently busy

Locations: `plugins/ai-chat/composables/useAiChatStream.ts:161`, `:190`, `:206`, and `src/services/fasty-api/fasty-ai.ts:122`.

`fasty.ai.chatStream()` returns an abortable Promise. `sendMessage()` records its abort callback but never awaits or catches that Promise. Its surrounding synchronous try/catch cannot handle a later permission/IPC rejection. If that failure arrives without a channel error event, `isStreaming` remains true and subsequent sends are blocked. The probe simulated exactly this path; pressing stop also left the busy flag set.

Observe the Promise rejection and converge success, error, and abort through one idempotent finalizer. Handle abort before the backend request ID arrives, and retain partial output where appropriate. Longer streaming replies also reparse and sanitize the entire accumulated Markdown on updates; add a measured rendering cadence and cache completed blocks.

### F13. Plugin failures are logged without a usable recovery screen

Locations: `src/main.ts:21`, `src/utils/pluginRegistry.ts:136`, `src/views/plugins/composables/useExternalPluginLoader.ts:128`, and `src/views/plugins/PluginView.vue:299`.

The global Vue error handler logs exceptions. The async plugin component has a loading placeholder but no error component or retry policy. External-loader failure sets its HTML to null, which renders the same loading state indefinitely. There is no plugin-local `onErrorCaptured` recovery boundary in the scanned host code.

Provide localized error states with retry, return-to-launcher, and safe disposal. Logging alone does not restore the UI. Storage status also needs an audit: Memo sets `saved` even after both DB attempts fail, and can do so when its local backup failed too (`useMemoData.ts:156`). Keep unsaved state when no durable write succeeds.

### F14. Disabled debug output still serializes every API payload

Location: `src/services/fasty-api/api-caller.ts:35`.

`JSON.stringify(args).slice(0, 120)` executes before `logger.debug()` decides whether to log. Production calls still serialize complete base64 images and large DB payloads just to discard the string. Slicing afterward does not limit this work.

Use lazy log arguments or guard log construction by level. Log bounded metadata such as payload length and request ID, without serializing the full content. Check this path together with clipboard-image IPC and persistence costs.

## Plugin-standard findings

| Area                                                         | Assessment                                                                                                                                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Required manifest fields, `.vue` entries, test-file presence | Passed structural checks for all 40 built-ins; test-file presence does not establish comprehensive behavior coverage                                                                                   |
| Plugin-to-plugin imports                                     | No direct cross-plugin imports found                                                                                                                                                                   |
| Icon registration                                            | Existing icon/registry tests passed in the full suite                                                                                                                                                  |
| External iframe isolation                                    | Sandbox omits `allow-same-origin`; event permission bypass in F02 remains                                                                                                                              |
| Public capability boundary                                   | Several built-ins call raw Tauri APIs; clipboard settings import the private settings store directly                                                                                                   |
| Database contract                                            | Broken callers and untyped API facade in F01; current mocks do not enforce argument contracts                                                                                                          |
| Heavy dependency loading                                     | Turndown is statically imported by Memo and Sticky Notes; SQL Formatter statically imports its formatting library; these are within lazy plugin chunks, not proof of eager application startup loading |
| Locale loading                                               | Both language files are statically loaded in `src/locales/index.ts`                                                                                                                                    |
| Locale key parity                                            | 1,627 English and 1,628 Chinese leaf keys; `novelReader.noContent` is missing in English                                                                                                               |
| File size                                                    | `SystemInfo.vue` 678 lines, `ProcessManager.vue` 615, `SpeedTest.vue` 522; their style blocks also exceed 200 lines; `txtParser.ts` is 401 lines                                                       |
| Type and author rules                                        | Production API/bridge files contain `any` exemptions beyond the documented exception; some author annotations occur after imports                                                                      |
| Theme tokens                                                 | Sticky Notes predefined theme colors and inline-style helpers use literal hex/RGBA values outside the Canvas exception                                                                                 |
| Error isolation and cleanup                                  | F10–F13 require functional fixes, not just lint changes                                                                                                                                                |
| Automated enforcement                                        | CI runs frontend and Rust tests but does not run lint/build; ESLint allows 80 function lines as a warning while AGENTS specifies 50                                                                    |

Treat syntax/style violations separately from user-visible failures. Do not eagerly import all plugins to pursue a literal "0 ms" claim: that would shift cost into startup and every independent WebView. Use small shells, selective idle prefetch, and measured readiness targets.

## OCR measurements and proposed design

The exact embedded Swift source was extracted, compiled with the same `swiftc -O` command into a fresh temporary directory, and run against a synthetic 2,000 × 480 pixel image containing two English/Chinese lines. No user screenshot or clipboard content was used.

| Measurement                                | Observed                           |
| ------------------------------------------ | ---------------------------------- |
| Helper compilation                         | 1,642 ms                           |
| First helper invocation in this experiment | 989 ms                             |
| Following invocations                      | 219 / 238 / 220 / 232 ms           |
| Output                                     | Both lines recognized successfully |

This exposes separate compiler and first-recognition costs. It is not a pristine operating-system cold-start test: system caches were not cleared, compiler caches may exist, and capture, Rust IPC, and UI rendering were excluded. Compiler and recognition timings are separate stage observations, not a measured app startup total. Five invocations do not establish a p95 or p99.

Recommended data flow:

1. The build produces a signed native Vision capability for supported architectures; end users need no compiler.
2. The launcher becomes interactive independently of OCR readiness.
3. A persistent worker/native serial queue performs actual English/Chinese synthetic recognition in the background and records readiness and stage durations.
4. A request receives immediate UI feedback, uses an owned image handle/path where possible, and avoids unnecessary base64 round trips and full-payload logging.
5. Requests carry IDs, input bounds, deadlines, and cancellation. A failed worker is restarted; late results cannot modify a replacement or closed view.
6. Image preprocessing/resize and accuracy mode changes are evaluated against recognition quality, bounding-box mapping, and small-font cases before enabling them.

Keep the default accurate mode initially. Changing `.accurate` to `.fast` is a quality tradeoff, not a substitute for fixing startup and lifecycle work. Required macOS screen-capture authorization is a separate first-use interaction; it cannot be eliminated by warming the OCR engine.

## Implementation order and acceptance targets

1. **Protect correctness and isolation:** F01, F02, F04, F05. Add real API-contract, cross-window sync, permission-matrix, and comment-preservation regression tests before changes.
2. **Make OCR deployable and ready:** F03 and F11. Implement build-time/native delivery and real background warmup, then instrument all OCR entry points.
3. **Remove interaction stalls:** F06–F09 and F14. Separate local search from optional work, move large formatting to workers, coalesce persistence, and reject stale responses.
4. **Make failures recoverable:** F10, F12, F13. Add lifecycle ownership, error boundaries, and reliable saved/error states.
5. **Enforce the standard:** typed generated API, targeted splitting, tokens/i18n, and CI lint/build plus performance regression checks.

Suggested release targets, to be measured rather than claimed as achieved:

| Scenario                                        | Initial acceptance target                                                                                                    |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Typing, selection, common button feedback       | Input-to-paint p95 ≤ 50 ms; no task > 50 ms on the normal input path; sustain the display's frame budget                     |
| Launcher local app/plugin search                | Input-to-results p95 ≤ 100 ms; dictionary/file results must not delay local results                                          |
| Warm launcher show and warm plugin interactions | Visible/interactive p95 ≤ 100 ms on agreed hardware                                                                          |
| First OCR click                                 | Feedback ≤ 50 ms; typical region result p95 ≤ 1 s after image availability, including the first user recognition             |
| OCR already warmed                              | Typical region result p95 ≤ 500 ms, subject to image size and quality validation                                             |
| Large SQL / large notes                         | Editing, selection, cancellation, and window movement remain usable during processing                                        |
| Repeated open/close                             | 100 cycles with listener/timer counts returning to baseline and no continuing memory growth after collection                 |
| Save reliability                                | Close immediately after editing, concurrent windows, disk/localStorage failures: no silent success or acknowledged-data loss |

Measure Release builds on a clean account without Command Line Tools, an ordinary Apple Silicon machine, and Intel if supported. Include immediate use after app launch, first install, sleep/wake, high-DPI screenshots, dense/large images, 100 KB notes, hundreds of notes, long AI replies, and 1 MB SQL. Record sample sizes, p50/p95/p99, long tasks, frame/input timing, memory, worker restarts, and save failures. Validate large inputs with size-specific budgets rather than promising zero latency for every workload.
