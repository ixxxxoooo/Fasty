// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { API_REGISTRY, SDK_METHODS } from '../api-registry';
import { applyHostPinLabels } from '../nativePinLabels';

describe('native pin API contract', () => {
  it('passes only a file reference and relative geometry with host-owned labels', () => {
    const options = {
      path: '/tmp/image.png',
      anchor: { x: 10, y: 20, width: 500, height: 200 },
      labels: { close: 'injected' },
    };
    const mapped = API_REGISTRY.pinImage.mapArgs(options);
    applyHostPinLabels('pinImage', mapped);
    expect(mapped).toMatchObject({ options: { path: options.path, anchor: options.anchor } });
    expect(JSON.stringify(mapped)).not.toContain('injected');
    expect(API_REGISTRY.pinImage.injectPluginId).toBe(true);
    expect(API_REGISTRY.pinImage.permission).toBe('fs.read');
    expect(SDK_METHODS.find(method => method.method === 'pinImage')?.params).toEqual(['options']);
  });
  it('rejects Base64 and relative paths before creating a window', () => {
    for (const path of ['data:image/png;base64,abc', 'image.png', '']) {
      expect(() => API_REGISTRY.pinImage.mapArgs({ path })).toThrow();
    }
  });
});
