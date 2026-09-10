# Performance and Reliability Remediation

Date: 2026-09-10

Author: ixxxxoooo

Baseline: `e6592add8122fa8737df575a7882bcc4f6503dfa`

This implementation addresses the concrete defects in the [baseline audit](2026-09-10-performance-reliability.md). It does not certify every plugin operation or establish a zero-latency guarantee.

## Implemented changes

| Finding                           | Resulting behavior                                                                                                                                                                                                                                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F01: Invalid database calls       | Sticky Notes and AI Portal use the correct key/value contract. Runtime validation rejects obsolete arity. A typed database client binds background writes to their original plugin, including Memo fallback saves. Existing fallback data is preserved.                                                                |
| F02: Unfiltered plugin events     | Clipboard delivery checks permission. Lifecycle, notification, sub-input, and stream delivery checks ownership. Rust stream/notification payloads carry plugin IDs. Sub-input commands and callbacks are scoped.                                                                                                       |
| F03: OCR cold initialization      | The build links an Objective-C Vision bridge into the application. A persistent Rust worker executes actual Chinese/English warmup at startup. No runtime Swift compilation or recognition subprocess is needed. A bounded queue, input limits, native cancellation timer, and response timeout contain slow requests. |
| F04: Sticky Notes synchronization | Compare local revisions before merging snapshots. Apply newer remote content to the editor and retain deletion tombstones so older stored snapshots cannot recreate deleted notes.                                                                                                                                     |
| F05: SQL comments                 | Minification preserves line-comment boundaries and block comments rather than joining executable statements into comments.                                                                                                                                                                                             |
| F06: Note input cost              | Coalesce HTML/Markdown conversion after 300 ms idle or 1,500 ms continuous input. Flush before switching or destroying the editor. Preserve separate HTML snapshots while the lazy converter loads. Avoid cloning all Memo notes on each edit.                                                                         |
| F07: Search dependencies          | Local launcher results publish independently of dictionary/main-push work. Invalidate old queries immediately, reduce debounce to 50 ms, and move dictionary work off Rust async workers.                                                                                                                              |
| F08: SQL UI blocking              | Formatting and minification run in a lazy Web Worker. Cancel obsolete work on edits, terminate on timeout/unmount, and prevent stale output from replacing newer SQL.                                                                                                                                                  |
| F09: Clipboard races              | Apply only the latest matching query/category response. Use shallow lists and immediate keyboard scrolling.                                                                                                                                                                                                            |
| F10: Late resource registration   | Dispose late-arriving bridge, clipboard, sticky-sync, and sub-input listeners. Guard plugin initialization after navigation/unmount and stop assigning stale loaded data.                                                                                                                                              |
| F11: OCR stale results            | Invalidate cleared, replaced, or unmounted recognition results; guard screenshot/editor/pin paths and localize recognition errors.                                                                                                                                                                                     |
| F12: AI stuck busy state          | Release the composer on invoke rejection and settle aborts promptly. Capture caller identity for stream creation, permission checks, and cancellation across navigation.                                                                                                                                               |
| F13: Failure recovery             | Add a built-in plugin error boundary with retry, external-plugin loading failure/retry, bounded async component loading, and honest unsaved state when both durable storage paths fail. New edits stay dirty when an older save completes.                                                                             |
| F14: Logging overhead             | API logs contain bounded metadata instead of eagerly serializing full payloads.                                                                                                                                                                                                                                        |

Additional standards changes: lazy Chinese locale loading, English locale-key parity, style extraction from three oversized plugin SFCs, repository formatting fixes, and CI gates for lint and production frontend builds. The SDK remains generated from the shared registry; no separate handwritten API contract was introduced for external plugins.

## Validation

- Frontend: **86 suites / 445 tests passed**.
- Rust: **190 tests passed**, including real Chinese/English image recognition through the base64 → bounded queue → native Vision → decoded result path.
- Production frontend build and TypeScript check passed; SDK generation completed.
- Repository ESLint: **0 errors / 105 warnings** (baseline: 170 errors / 112 warnings). Remaining warnings mostly concern long functions/composables; this is not full compliance with every architectural rule.
- `git diff --check` passed.
- Regression coverage includes stale responses, ownership filtering, asynchronous cleanup, note deletion snapshots, simultaneous edit/save, dual-storage failure, deferred conversion across note switches, SQL comment boundaries, worker cancellation, and plugin error recovery.

## OCR measurements

Same synthetic 2,000 × 480 image and `zh-Hans` / `en` accurate recognition configuration:

| Stage                       |            Baseline Swift helper |                            Native bridge |
| --------------------------- | -------------------------------: | ---------------------------------------: |
| Runtime compilation         |            1,642 ms when missing |                                  Removed |
| Real model warmup           |                             None |                   445.6 ms in background |
| First measured recognition  | 989 ms in a fresh helper process |                    243.1 ms after warmup |
| Following four recognitions | 219–238 ms in separate processes | 113.6–151.8 ms in the persistent process |

Both implementations recognized the expected two lines. These are stage measurements with different readiness conditions, not an end-to-end comparison or a clean-system cold-start claim. A user invoking OCR before background warmup finishes still waits for the remaining initialization. Capture, image size, language models, machine load, queueing, IPC, and UI painting also affect visible latency.

Evidence: [machine-readable results](2026-09-10-evidence/remediation-measurements.json), [native benchmark source](2026-09-10-evidence/native-ocr-benchmark.m), and [raw benchmark output](2026-09-10-evidence/native-ocr-benchmark.log).

Reproduce the native stage measurement from the repository root:

```sh
clang -O2 -fobjc-arc src-tauri/native-ocr.m docs/audits/2026-09-10-evidence/native-ocr-benchmark.m -framework AppKit -framework Foundation -framework Vision -o /tmp/fasty-native-ocr-benchmark
/tmp/fasty-native-ocr-benchmark src-tauri/tests/fixtures/ocr.png
```

## Remaining acceptance work

- Measure a packaged Release build on a clean consumer Mac, including app launch → OCR readiness and first user request → painted result. Record p50/p95, memory, and CPU with representative screenshots and large images.
- Measure native input-to-paint latency, scrolling, editor dragging, and switching under large datasets. Unit tests and worker isolation cannot establish subjective smoothness or frame budgets.
- Native Vision cancellation is cooperative. The 15-second response timeout prevents an indefinitely waiting frontend, but an unresponsive native request can still occupy the single worker; automatic process-level crash recovery is not implemented.
- Deferred note conversion and synchronous localStorage snapshots still run on the UI thread when flushed. Very large notes/pools require separate stress measurements and may warrant incremental persistence or a worker-friendly representation.
- Finish legacy long-function, private-store dependency, `any`, and design-token cleanup identified by the audit. Current changes preserve the dual built-in/external plugin architecture, but are not exhaustive certification of all 40 plugins.
- Verify simultaneous multiwindow note editing and crash/forced-quit durability in the native app. Timestamp merges and tombstones cover stale snapshots; they are not transactional conflict resolution across processes.
