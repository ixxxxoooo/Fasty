// @author ixxxxoooo
// 截图编辑器形状选择 / 移动 / 缩放 / 删除 / 图层单测

import type { DrawShape } from '../../types';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { useScreenshotShapes } from '../useScreenshotShapes';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

function setup() {
  const api = useScreenshotShapes({
    editImage: ref(null),
    imgW: ref(800),
    imgH: ref(600),
    dpr: ref(2),
  });
  return api;
}

function rect(x: number, y: number, w: number, h: number, id: number): DrawShape {
  return { id, type: 'rect', x, y, x2: x + w, y2: y + h, color: '#f00', lineWidth: 2 };
}

describe('useScreenshotShapes selection', () => {
  it('hits the topmost shape under a point', () => {
    const api = setup();
    api.shapes.value = [rect(0, 0, 100, 100, 1), rect(50, 50, 100, 100, 2)];
    expect(api.shapeIdAt(60, 60, 4)).toBe(2);
    expect(api.shapeIdAt(10, 10, 4)).toBe(1);
    expect(api.shapeIdAt(500, 500, 4)).toBeNull();
  });

  it('selects a shape and clears on empty click', () => {
    const api = setup();
    api.shapes.value = [rect(0, 0, 100, 100, 1)];
    expect(api.selectShapeAt(10, 10, 4)).toBe(true);
    expect(api.selectedId.value).toBe(1);
    expect(api.selectShapeAt(500, 500, 4)).toBe(false);
    expect(api.selectedId.value).toBeNull();
  });

  it('moves the selected shape including points', () => {
    const api = setup();
    api.shapes.value = [
      {
        id: 1,
        type: 'pen',
        x: 0,
        y: 0,
        color: '#000',
        lineWidth: 2,
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      },
    ];
    api.selectedId.value = 1;
    api.moveSelected(5, -3);
    const s = api.shapes.value[0];
    expect(s.x).toBe(5);
    expect(s.y).toBe(-3);
    expect(s.points![1]).toEqual({ x: 15, y: 7 });
  });

  it('resizes a rectangle via its east handle', () => {
    const api = setup();
    api.shapes.value = [rect(100, 100, 200, 100, 1)];
    api.selectedId.value = 1;
    api.resizeSelected('e', 40, 0, 4);
    const s = api.shapes.value[0];
    expect(s.x).toBe(100);
    expect(s.x2).toBe(340);
    expect(s.y).toBe(100);
    expect(s.y2).toBe(200);
  });

  it('resizes a rectangle via its south-west handle', () => {
    const api = setup();
    api.shapes.value = [rect(100, 100, 200, 100, 1)];
    api.selectedId.value = 1;
    api.resizeSelected('sw', -20, 30, 4);
    const s = api.shapes.value[0];
    expect(s.x).toBe(80);
    expect(s.x2).toBe(300);
    expect(s.y).toBe(100);
    expect(s.y2).toBe(230);
  });

  it('treats text/step/pen resize as a move', () => {
    const api = setup();
    api.shapes.value = [{ id: 1, type: 'text', x: 10, y: 20, color: '#000', lineWidth: 2, text: 'hi', fontSize: 16 }];
    api.selectedId.value = 1;
    api.resizeSelected('se', 8, 8, 4);
    expect(api.shapes.value[0].x).toBe(18);
    expect(api.shapes.value[0].y).toBe(28);
  });

  it('deletes the selected shape and records undo', () => {
    const api = setup();
    api.shapes.value = [rect(0, 0, 10, 10, 1), rect(20, 20, 10, 10, 2)];
    api.selectedId.value = 1;
    api.deleteSelected();
    expect(api.shapes.value.length).toBe(1);
    expect(api.shapes.value[0].id).toBe(2);
    expect(api.selectedId.value).toBeNull();
    api.undo();
    expect(api.shapes.value.length).toBe(2);
  });

  it('reorders layers with bringForward/sendBackward', () => {
    const api = setup();
    api.shapes.value = [rect(0, 0, 10, 10, 1), rect(20, 20, 10, 10, 2), rect(40, 40, 10, 10, 3)];
    api.selectedId.value = 1;
    api.bringForward();
    expect(api.shapes.value.map(s => s.id)).toEqual([2, 1, 3]);
    api.selectedId.value = 3;
    api.sendBackward();
    expect(api.shapes.value.map(s => s.id)).toEqual([2, 3, 1]);
    // 顶层不能再上移 / 底层不能再下移
    api.selectedId.value = 1;
    api.bringForward();
    api.selectedId.value = 2;
    api.sendBackward();
    expect(api.shapes.value.map(s => s.id)).toEqual([2, 3, 1]);
  });

  it('hit-tests line and arrow by distance to segment', () => {
    const api = setup();
    api.shapes.value = [{ id: 1, type: 'arrow', x: 0, y: 0, x2: 100, y2: 0, color: '#000', lineWidth: 4 }];
    expect(api.shapeIdAt(50, 3, 4)).toBe(1);
    expect(api.shapeIdAt(50, 10, 4)).toBeNull();
  });
});
