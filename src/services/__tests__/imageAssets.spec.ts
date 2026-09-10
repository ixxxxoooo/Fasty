// @author ixxxxoooo
import { invoke } from '@tauri-apps/api/core';
import { expect, it, vi } from 'vitest';
import { storeImageBlob } from '../imageAssets';

it('uploads binary image bytes without a Base64 or URL conversion', async () => {
  vi.mocked(invoke).mockResolvedValue('/tmp/asset.png');
  const blob = { arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer } as Blob;
  expect(await storeImageBlob(blob)).toBe('/tmp/asset.png');
  expect(invoke).toHaveBeenCalledWith('store_image_asset', new Uint8Array([137, 80, 78, 71]));
});
