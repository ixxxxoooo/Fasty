// @author ixxxxoooo
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'path';

export default defineConfig({
  plugins: [vue()],
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'plugins/**/*.{test,spec}.{ts,tsx}'],
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@tauri-apps/api/core': resolve(__dirname, 'src/__mocks__/tauri-api-core.ts'),
      '@tauri-apps/api/window': resolve(__dirname, 'src/__mocks__/tauri-api-window.ts'),
      '@tauri-apps/api/event': resolve(__dirname, 'src/__mocks__/tauri-api-event.ts'),
      '@tauri-apps/api/webviewWindow': resolve(__dirname, 'src/__mocks__/tauri-api-webviewWindow.ts'),
    },
  },
});