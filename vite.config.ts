// @author ixxxxoooo
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    // mermaid.core / cynefin 等为懒加载库 chunk（非首屏），500KB 阈值对其豁免
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // 拆分 vue 全家桶与图标库为独立 vendor chunk，减小主入口体积并利于缓存
        manualChunks: {
          'vue-vendor': ['vue', 'vue-i18n', 'pinia', 'vue-router'],
          lucide: ['lucide-vue-next'],
        },
      },
    },
  },
});
