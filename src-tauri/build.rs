// @author ixxxxoooo
fn main() {
    // 构建时间戳：启动时打进日志，用来一眼确认「当前跑的是哪个构建」
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    println!("cargo:rustc-env=FASTY_BUILD_STAMP={stamp}");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        // 与 tauri.conf.json bundle.macOS.minimumSystemVersion 对齐，避免 Vision/AppKit 可用性告警
        const MACOS_MIN: &str = "10.15";
        println!("cargo:rerun-if-changed=native-ocr.m");
        cc::Build::new()
            .file("native-ocr.m")
            .flag("-fobjc-arc")
            .flag(&format!("-mmacosx-version-min={MACOS_MIN}"))
            .compile("fasty_native_ocr");
        for file in [
            "native/screenshot-freeze.h",
            "native/screenshot-freeze.m",
            "native/screenshot-overlay.h",
            "native/screenshot-overlay.m",
            "native/screenshot-overlay-internal.h",
            "native/screenshot-overlay-canvas.m",
            "native/screenshot-annotate.h",
            "native/screenshot-annotate.m",
        ] {
            println!("cargo:rerun-if-changed={file}");
        }
        cc::Build::new()
            .files([
                "native/screenshot-freeze.m",
                "native/screenshot-overlay-canvas.m",
                "native/screenshot-overlay.m",
                "native/screenshot-annotate.m",
            ])
            .flag("-fobjc-arc")
            .flag(&format!("-mmacosx-version-min={MACOS_MIN}"))
            .compile("fasty_native_screenshot");
        for file in [
            "native/image-pin.h",
            "native/image-pin.m",
            "native/image-pin-view.m",
        ] {
            println!("cargo:rerun-if-changed={file}");
        }
        cc::Build::new()
            .files(["native/image-pin.m", "native/image-pin-view.m"])
            .flag("-fobjc-arc")
            .flag(&format!("-mmacosx-version-min={MACOS_MIN}"))
            .compile("fasty_native_pin");
        println!("cargo:rerun-if-changed=native/force-keyboard.h");
        println!("cargo:rerun-if-changed=native/force-keyboard.m");
        cc::Build::new()
            .file("native/force-keyboard.m")
            .flag("-fobjc-arc")
            .flag(&format!("-mmacosx-version-min={MACOS_MIN}"))
            .compile("fasty_native_force_keyboard");
        println!("cargo:rustc-link-lib=framework=QuartzCore");
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ScreenCaptureKit");
        println!("cargo:rustc-link-lib=framework=ImageIO");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        println!("cargo:rustc-link-lib=framework=ApplicationServices");
        println!("cargo:rustc-link-lib=framework=Carbon");
        println!("cargo:rustc-link-lib=framework=Vision");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rustc-env=MACOSX_DEPLOYMENT_TARGET={MACOS_MIN}");
    }
    tauri_build::build()
}
