// @author ixxxxoooo
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=native-ocr.m");
        cc::Build::new()
            .file("native-ocr.m")
            .flag("-fobjc-arc")
            .compile("fasty_native_ocr");
        println!("cargo:rerun-if-changed=native/screenshot.m");
        cc::Build::new()
            .file("native/screenshot.m")
            .flag("-fobjc-arc")
            .compile("fasty_native_screenshot");
        for file in [
            "native/capture-overlay.h",
            "native/capture-overlay.m",
            "native/capture-overlay-editor.m",
        ] {
            println!("cargo:rerun-if-changed={file}");
        }
        cc::Build::new()
            .files(["native/capture-overlay.m", "native/capture-overlay-editor.m"])
            .flag("-fobjc-arc")
            .compile("fasty_native_overlay");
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
            .compile("fasty_native_pin");
        println!("cargo:rustc-link-lib=framework=QuartzCore");
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ScreenCaptureKit");
        println!("cargo:rustc-link-lib=framework=ImageIO");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        println!("cargo:rustc-link-lib=framework=CoreImage");
        println!("cargo:rustc-link-lib=framework=CoreVideo");
        println!("cargo:rustc-link-lib=framework=Vision");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rustc-link-lib=framework=UniformTypeIdentifiers");
    }
    tauri_build::build()
}
