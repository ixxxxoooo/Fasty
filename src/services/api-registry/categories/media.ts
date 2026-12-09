// @author ixxxxoooo
/** TTS / OCR API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const mediaApi: Record<string, ApiDefinition> = {
  'tts.speak': {
    invoke: 'tts_speak',
    permission: 'media.tts',
    mapArgs: (text: string, rate?: number, voice?: string) => ({ text, rate, voice }),
  },
  'tts.stop': {
    invoke: 'tts_stop',
    mapArgs: () => ({}),
  },
  'tts.getVoices': {
    invoke: 'tts_get_voices',
    mapArgs: () => ({}),
  },
  'ocr.recognize': {
    invoke: 'ocr_recognize',
    permission: 'media.ocr',
    injectPluginId: true,
    mapArgs: (imagePath: string, languages?: string[]) => ({ imagePath, languages }),
  },
};

export const mediaSdkMethods: SdkMethodMeta[] = [
  { method: 'tts.speak', path: 'tts.speak', params: ['text', 'rate', 'voice'] },
  { method: 'tts.stop', path: 'tts.stop', params: [] },
  { method: 'tts.getVoices', path: 'tts.getVoices', params: [] },
  { method: 'ocr.recognize', path: 'ocr.recognize', params: ['imagePath', 'languages'] },
];
