// @author ixxxxoooo
//! 内容锚点几何：截图选区 / 钉图画面在屏幕上的位置（Cocoa 全局点坐标）。

/// 内容锚点（Cocoa 屏幕坐标，原点在屏幕左下，单位为点）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ContentAnchor {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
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
