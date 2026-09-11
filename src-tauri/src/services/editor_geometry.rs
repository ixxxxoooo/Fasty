// @author ixxxxoooo
//! 截图编辑器窗口几何：让画布内容叠在选区 / 钉图原位上。

/// 内容锚点（Cocoa 屏幕坐标，原点在屏幕左下，单位为点）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ContentAnchor {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// 根据内容锚点与窗口尺寸，计算编辑窗 frame，使画布区域叠在锚点上。
///
/// - `win_w` / `win_h`：窗口逻辑点尺寸
/// - `chrome_top`：标题栏 + 工具栏高度（画布上方）
///
/// 返回 Cocoa 坐标下的窗口 `(x, y, width, height)`。
pub fn editor_frame_over_content(
    content: &ContentAnchor,
    win_w: f64,
    win_h: f64,
    chrome_top: f64,
) -> (f64, f64, f64, f64) {
    let body_h = (win_h - chrome_top).max(1.0);
    let img_offset_x = (win_w - content.width).max(0.0) / 2.0;
    let img_offset_y = (body_h - content.height).max(0.0) / 2.0;
    let win_x = content.x - img_offset_x;
    // 画布在窗口内距底边 img_offset_y，内容底边应对齐 content.y
    let win_y = content.y - img_offset_y;
    (win_x, win_y, win_w, win_h)
}

/// 由拖拽起止点（Cocoa）构造规范化内容锚点；边长过小则返回 None。
pub fn anchor_from_drag(down: (f64, f64), up: (f64, f64)) -> Option<ContentAnchor> {
    let x = down.0.min(up.0);
    let y = down.1.min(up.1);
    let width = (down.0 - up.0).abs();
    let height = (down.1 - up.1).abs();
    if width < 2.0 || height < 2.0 {
        return None;
    }
    Some(ContentAnchor {
        x,
        y,
        width,
        height,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn places_chrome_above_exact_fit_content() {
        let content = ContentAnchor {
            x: 100.0,
            y: 200.0,
            width: 400.0,
            height: 300.0,
        };
        let (x, y, w, h) = editor_frame_over_content(&content, 424.0, 388.0, 88.0);
        assert_eq!((w, h), (424.0, 388.0));
        // 水平居中：左右各 12
        assert!((x - 88.0).abs() < 1e-9);
        // 垂直：body=300，无 letterbox，窗口底边 = content.y
        assert!((y - 200.0).abs() < 1e-9);
    }

    #[test]
    fn centers_content_when_window_is_forced_wider() {
        let content = ContentAnchor {
            x: 50.0,
            y: 100.0,
            width: 200.0,
            height: 100.0,
        };
        let (x, y, w, h) = editor_frame_over_content(&content, 820.0, 360.0, 88.0);
        assert_eq!((w, h), (820.0, 360.0));
        assert!((x - (50.0 - 310.0)).abs() < 1e-9);
        // body_h = 272，letterbox (272-100)/2 = 86
        assert!((y - (100.0 - 86.0)).abs() < 1e-9);
    }

    #[test]
    fn drag_anchor_normalizes_and_rejects_tiny_drags() {
        let a = anchor_from_drag((120.0, 80.0), (20.0, 180.0)).unwrap();
        assert_eq!(
            a,
            ContentAnchor {
                x: 20.0,
                y: 80.0,
                width: 100.0,
                height: 100.0
            }
        );
        assert!(anchor_from_drag((10.0, 10.0), (10.5, 11.0)).is_none());
    }
}
