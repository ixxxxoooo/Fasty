# Native screenshot capture and image pins

Date: 2026-09-10

Author: ixxxxoooo

## Implemented behavior

- Full-display capture on macOS 14+ uses `SCScreenshotManager` through ScreenCaptureKit. The display under the pointer is selected, falling back to the main display. Image dimensions use physical display pixels and the cursor is excluded.
- Interactive area/window selection uses the operating system's `/usr/sbin/screencapture` UI. Older macOS full-display capture uses `screencapture -m`, which captures the main display. The display-selection difference between the two OS paths remains an acceptance item.
- Capture executes on a blocking worker, uses unique filenames, rejects concurrent capture sessions, and removes failed output. ScreenCaptureKit completion is bounded by a 15-second wait and protects against late output after timeout. The interactive system tool intentionally remains active while the user selects an area/window.
- Image pins use AppKit `NSPanel` and `NSImageView`, with background decoding and main-thread window creation. They do not create another Vue/WebView instance for the pinned image. Native copy, OCR, close, and return-to-editor actions remain available.
- Image transfer uses managed file assets and binary upload where applicable, reducing repeated Base64/JSON transport. Pins own an image snapshot so source-history deletion does not remove their pixels. Inputs have byte/pixel/path/bounds validation; pins have a count limit and caller ownership checks.
- Editor/pin handoff retains the source until the target is ready. Late or failed creation is cleaned up. Public API registry entries, the built-in facade, and generated SDK were updated together. OCR continues through the compiled native Vision service and its bounded worker.

Core implementation: [capture service](../../src-tauri/src/services/screenshot_capture.rs), [ScreenCaptureKit bridge](../../src-tauri/native/screenshot.m), [pin commands](../../src-tauri/src/commands/image_pin.rs), [AppKit pin](../../src-tauri/native/image-pin.m), [pin view](../../src-tauri/native/image-pin-view.m), and [image assets](../../src-tauri/src/commands/image_assets.rs).

## Recorded validation

The earlier implementation run passed 89 frontend suites / 450 tests, 194 Rust tests, frontend type/build checks, and repository ESLint with 0 errors / 106 warnings. This audit repeated frontend tests and build successfully. Native smoke code opened and closed a synthetic image pin twice: image decode plus panel creation took 53.64 ms and 25.53 ms. See the archived native validation logs in [evidence](2026-09-10-all-plugins-evidence/README.md).

Those two samples are not an end-to-end screenshot benchmark, OCR benchmark, p95, or proof of sustained drag smoothness. They exclude a real screen capture, permission prompts, and user interaction. Existing OCR engine measurements after warmup are documented in the [remediation report](2026-09-10-remediation.md).

## Remaining acceptance work

Test a packaged Release application with first-use and denied Screen Recording permission, area/window cancellation, repeated rapid capture, Retina/non-Retina displays, multiple displays with negative coordinates, Spaces/fullscreen windows, source deletion, pin OCR while closing, and failed return-to-editor handoffs. Trace input-to-paint and settled memory through repeated pin creation/destruction.

The new [all-plugin audit](2026-09-10-all-plugins.md) also identified remaining screenshot-plugin startup ordering: settings/history awaits can delay capture and need disposal checks before later side effects. Native capture and AppKit pins are the appropriate foundation, but they do not remove application-level lifecycle obligations or make all workflows perfect.
