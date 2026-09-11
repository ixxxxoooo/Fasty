// @author ixxxxoooo
import type { ShapesApi } from '../useScreenshotCanvas';
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';
import { useScreenshotCanvas } from '../useScreenshotCanvas';

const frames = new Map<number, FrameRequestCallback>();
let frameId = 0;
beforeEach(() => {
  frames.clear();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => vi.unstubAllGlobals());
function paint(): void {
  const queued = [...frames.values()];
  frames.clear();
  queued.forEach(callback => callback(0));
}
function setup() {
  let api!: ReturnType<typeof useScreenshotCanvas>;
  const shapes: ShapesApi = {
    currentTool: ref('select'),
    currentColor: ref('red'),
    currentLineWidth: ref(2),
    currentFontSize: ref(16),
    currentFill: ref(''),
    currentFillAlpha: ref(0.4),
    currentArrowSize: ref(4),
    currentFontFamily: ref('system-ui'),
    currentTextBackground: ref(''),
    currentHighlightAlpha: ref(0.35),
    currentMosaicMode: ref('block'),
    currentMosaicBlockSize: ref(12),
    shapes: ref([]),
    isDrawing: ref(false),
    currentShape: ref(null),
    stepCounter: ref(0),
    selectedId: ref(null),
    selectedShape: ref(null),
    pushUndo: vi.fn(),
    drawShape: vi.fn(),
    nextShapeId: vi.fn(() => 1),
    selectShapeAt: vi.fn(() => false),
    moveSelected: vi.fn(),
    resizeSelected: vi.fn(),
  };
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useScreenshotCanvas({
          shapesApi: shapes,
          editImage: ref(new Image()),
          imgW: ref(800),
          imgH: ref(600),
          dpr: ref(2),
        });
        return () => null;
      },
    }),
  );
  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    scale: vi.fn(),
    restore: vi.fn(),
  };
  const el = document.createElement('canvas');
  vi.spyOn(el, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  const setWidth = vi.spyOn(el, 'width', 'set');
  const setHeight = vi.spyOn(el, 'height', 'set');
  api.canvasRef.value = el;
  return { api, wrapper, context, setWidth, setHeight, el, shapes };
}

describe('screenshot canvas rendering', () => {
  it('coalesces pointer updates without reallocating an unchanged canvas', () => {
    const { api, wrapper, context, setWidth, setHeight } = setup();
    api.redrawCanvas();
    api.redrawCanvas();
    api.redrawCanvas();
    expect(context.drawImage).not.toHaveBeenCalled();
    paint();
    expect(context.drawImage).toHaveBeenCalledOnce();
    api.redrawCanvas();
    paint();
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(setWidth).toHaveBeenCalledOnce();
    expect(setHeight).toHaveBeenCalledOnce();
    expect(context.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
    wrapper.unmount();
  });

  it('draws the first frame synchronously while the native window is hidden', () => {
    const { api, wrapper, context } = setup();
    api.redrawCanvas();
    api.flushCanvas();
    expect(context.drawImage).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    wrapper.unmount();
  });

  it('cancels queued paints on unmount', () => {
    const { api, wrapper, context } = setup();
    api.redrawCanvas();
    wrapper.unmount();
    paint();
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it('captures pan gestures without capturing normal native window dragging', () => {
    const { api, wrapper, el } = setup();
    el.setPointerCapture = vi.fn();
    const event = {
      button: 0,
      pointerId: 1,
      clientX: 20,
      clientY: 30,
      preventDefault: vi.fn(),
    } as unknown as PointerEvent;
    api.onMouseDown(event);
    expect(el.setPointerCapture).not.toHaveBeenCalled();
    api.spaceDown.value = true;
    api.onMouseDown(event);
    expect(el.setPointerCapture).toHaveBeenCalledWith(1);
    expect(api.isPanning.value).toBe(true);
    api.onMouseUp();
    expect(api.isPanning.value).toBe(false);
    wrapper.unmount();
  });
});
