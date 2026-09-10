// @author ixxxxoooo
// 图片数据仅在首次导入或编辑导出时传输，窗口之间复用文件引用。
import { invoke } from '@tauri-apps/api/core';

export async function storeImageBlob(blob: Blob): Promise<string> {
  return invoke<string>('store_image_asset', new Uint8Array(await blob.arrayBuffer()));
}
export async function storeImageDataUrl(source: string): Promise<string> {
  if (!source.startsWith('data:image/'))
    return source;
  const response = await fetch(source);
  return storeImageBlob(await response.blob());
}
