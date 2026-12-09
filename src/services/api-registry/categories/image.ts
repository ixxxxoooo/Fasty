// @author ixxxxoooo
/** 图片处理 API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const imageApi: Record<string, ApiDefinition> = {
  'image.store': { invoke: 'store_image_asset', mapArgs: (bytes: number[]) => ({ bytes }) },
  'image.copyFile': {
    invoke: 'copy_image_file',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'image.saveFile': {
    invoke: 'save_image_file',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (source: string, destination: string) => ({ source, destination }),
  },
  'image.getInfo': {
    invoke: 'image_get_info',
    permission: 'image.process',
    mapArgs: (path: string) => ({ path }),
  },
  'image.resize': {
    invoke: 'image_resize',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, width: number, height: number, maintainAspect?: boolean) => ({
      inputPath,
      outputPath,
      width,
      height,
      maintainAspect,
    }),
  },
  'image.crop': {
    invoke: 'image_crop',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, x: number, y: number, width: number, height: number) => ({
      inputPath,
      outputPath,
      x,
      y,
      width,
      height,
    }),
  },
  'image.rotate': {
    invoke: 'image_rotate',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, degrees: number) => ({ inputPath, outputPath, degrees }),
  },
  'image.flip': {
    invoke: 'image_flip',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, horizontal: boolean) => ({ inputPath, outputPath, horizontal }),
  },
  'image.convert': {
    invoke: 'image_convert',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, quality?: number) => ({ inputPath, outputPath, quality }),
  },
  'image.watermark': {
    invoke: 'image_watermark',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, text: string, position?: string, opacity?: number) => ({
      inputPath,
      outputPath,
      text,
      position,
      opacity,
    }),
  },
  'image.adjust': {
    invoke: 'image_adjust',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, brightness?: number, contrast?: number) => ({
      inputPath,
      outputPath,
      brightness,
      contrast,
    }),
  },
  'image.blur': {
    invoke: 'image_blur',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string, sigma: number) => ({ inputPath, outputPath, sigma }),
  },
  'image.grayscale': {
    invoke: 'image_grayscale',
    permission: 'image.process',
    mapArgs: (inputPath: string, outputPath: string) => ({ inputPath, outputPath }),
  },
  'image.getDimensions': {
    invoke: 'get_image_dimensions',
    permission: 'image.process',
    mapArgs: (path: string) => ({ path }),
  },
};

export const imageSdkMethods: SdkMethodMeta[] = [
  { method: 'image.store', path: 'image.store', params: ['bytes'] },
  { method: 'image.copyFile', path: 'image.copyFile', params: ['path'] },
  { method: 'image.saveFile', path: 'image.saveFile', params: ['source', 'destination'] },
  { method: 'image.getInfo', path: 'image.getInfo', params: ['path'] },
  {
    method: 'image.resize',
    path: 'image.resize',
    params: ['inputPath', 'outputPath', 'width', 'height', 'maintainAspect'],
  },
  { method: 'image.crop', path: 'image.crop', params: ['inputPath', 'outputPath', 'x', 'y', 'width', 'height'] },
  { method: 'image.rotate', path: 'image.rotate', params: ['inputPath', 'outputPath', 'degrees'] },
  { method: 'image.flip', path: 'image.flip', params: ['inputPath', 'outputPath', 'horizontal'] },
  { method: 'image.convert', path: 'image.convert', params: ['inputPath', 'outputPath', 'quality'] },
  {
    method: 'image.watermark',
    path: 'image.watermark',
    params: ['inputPath', 'outputPath', 'text', 'position', 'opacity'],
  },
  { method: 'image.adjust', path: 'image.adjust', params: ['inputPath', 'outputPath', 'brightness', 'contrast'] },
  { method: 'image.blur', path: 'image.blur', params: ['inputPath', 'outputPath', 'sigma'] },
  { method: 'image.grayscale', path: 'image.grayscale', params: ['inputPath', 'outputPath'] },
  { method: 'image.getDimensions', path: 'image.getDimensions', params: ['path'] },
];
