<!-- @author ygw -->
<!-- 截图工具 — 首页：快捷截图按钮 + 缩略历史 + 插件设置 -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, inject, type Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { useRoute } from 'vue-router';
import {
  Camera, Monitor, AppWindow, Scan, Loader2,
  Trash2, Settings, ChevronLeft, X,
} from 'lucide-vue-next';
import { logger } from '@/utils/logger';

// ═══════════ 类型 ═══════════

interface ScreenshotRecord {
  id: string;
  path: string;
  thumbnail: string;
  width: number;
  height: number;
  created_at: string;
}

// ═══════════ 状态 ═══════════

const initialCommand = inject<Ref<string>>('initialCommand');
const route = useRoute();
const history = ref<ScreenshotRecord[]>([]);
const isCapturing = ref(false);
const showSettings = ref(false);
const historyDays = ref(30);

// ═══════════ 截图操作 ═══════════

/**
 * 执行截图 — 隐藏主窗口后调用系统截图，截图成功后弹出独立编辑器
 * @param mode 截图模式
 */
async function doCapture(mode: 'area' | 'fullscreen' | 'window') {
  isCapturing.value = true;
  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    await win.hide();
    await new Promise(r => setTimeout(r, 200));

    const cmd = mode === 'area' ? 'capture_area' : mode === 'fullscreen' ? 'capture_fullscreen' : 'capture_window';
    const path = await invoke<string>(cmd);

    // 截图成功后弹出独立编辑器窗口
    await openEditorWindow(path);
  } catch (e: any) {
    if (!String(e).includes('取消')) {
      logger.error('screenshot', `${mode}截图失败`, e);
    }
    // 截图取消或失败时恢复主窗口
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const win = getCurrentWebviewWindow();
      await win.show();
    } catch {}
  } finally {
    isCapturing.value = false;
  }
}

/**
 * 弹出独立截图编辑器窗口
 * @param filePath 截图文件路径
 */
async function openEditorWindow(filePath: string) {
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const editorId = `screenshot-editor-${Date.now()}`;
    const encodedPath = encodeURIComponent(filePath);

    new WebviewWindow(editorId, {
      url: `/#/screenshot-editor?file=${encodedPath}`,
      width: 720,
      height: 520,
      minWidth: 400,
      minHeight: 300,
      decorations: false,
      transparent: true,
      shadow: true,
      resizable: true,
      skipTaskbar: false,
      title: '截图编辑器',
    });

    logger.info('screenshot', `弹出独立编辑窗口: ${editorId}`);
  } catch (e) {
    logger.error('screenshot', '创建编辑器窗口失败', e);
  }
}

// ═══════════ 历史记录 ═══════════

async function loadHistory() {
  try {
    history.value = await invoke<ScreenshotRecord[]>('get_screenshot_history', { limit: 50 });
  } catch (e) {
    logger.error('screenshot', '加载历史记录失败', e);
  }
}

async function deleteRecord(id: string) {
  try {
    await invoke('delete_screenshot', { id });
    history.value = history.value.filter(r => r.id !== id);
  } catch (e) {
    logger.error('screenshot', '删除记录失败', e);
  }
}

async function openRecord(record: ScreenshotRecord) {
  try {
    await openEditorWindow(record.path);
  } catch (e) {
    logger.error('screenshot', '打开截图失败', e);
  }
}

// ═══════════ 插件设置 ═══════════

async function loadSettings() {
  try {
    const val = await invoke<string | null>('db_get', { pluginId: 'screenshot', key: 'history_days' });
    if (val) historyDays.value = parseInt(val) || 30;
  } catch {}
}

async function saveHistoryDays() {
  try {
    await invoke('db_put', { pluginId: 'screenshot', key: 'history_days', value: String(historyDays.value) });
  } catch {}
}

async function clearHistory() {
  try {
    for (const r of history.value) {
      await invoke('delete_screenshot', { id: r.id });
    }
    history.value = [];
  } catch (e) {
    logger.error('screenshot', '清除历史失败', e);
  }
}

// ═══════════ 生命周期 ═══════════

onMounted(async () => {
  await loadSettings();
  await loadHistory();

  // 快捷键或关键字直接触发截图
  const cmd = initialCommand?.value;
  if (cmd === 'area') await doCapture('area');
  else if (cmd === 'fullscreen') await doCapture('fullscreen');
  else if (cmd === 'window') await doCapture('window');
});
</script>

<template>
  <div class="screenshot-plugin">
    <!-- 截图按钮 -->
    <div class="capture-buttons">
      <button class="capture-btn primary" @click="doCapture('area')" :disabled="isCapturing">
        <Scan :size="18" />
        <div class="btn-text">
          <span class="btn-title">区域截图</span>
          <span class="btn-desc">框选屏幕区域</span>
        </div>
      </button>
      <button class="capture-btn" @click="doCapture('window')" :disabled="isCapturing">
        <AppWindow :size="18" />
        <div class="btn-text">
          <span class="btn-title">窗口截图</span>
          <span class="btn-desc">点击选择窗口</span>
        </div>
      </button>
      <button class="capture-btn" @click="doCapture('fullscreen')" :disabled="isCapturing">
        <Monitor :size="18" />
        <div class="btn-text">
          <span class="btn-title">全屏截图</span>
          <span class="btn-desc">截取整个屏幕</span>
        </div>
      </button>
    </div>

    <div v-if="isCapturing" class="capturing-hint">
      <Loader2 :size="14" class="spin" /> 正在截图，请在屏幕上操作...
    </div>

    <!-- 历史记录（紧凑） -->
    <div class="history-section">
      <div class="history-header">
        <span class="history-title">截图历史</span>
        <span class="history-count">{{ history.length }} 张</span>
        <div class="history-spacer" />
        <button class="icon-btn" @click="showSettings = !showSettings" title="设置">
          <Settings :size="13" />
        </button>
      </div>

      <!-- 插件内设置面板 -->
      <div v-if="showSettings" class="settings-panel">
        <div class="setting-row">
          <span class="setting-label">历史保留天数</span>
          <input type="number" v-model.number="historyDays" min="1" max="365" class="setting-input" @change="saveHistoryDays" />
        </div>
        <div class="setting-row">
          <span class="setting-label">清除全部历史</span>
          <button class="setting-btn danger" @click="clearHistory">清除</button>
        </div>
      </div>

      <div v-if="history.length > 0" class="history-grid">
        <div v-for="record in history" :key="record.id" class="history-item" @click="openRecord(record)">
          <div class="thumb-wrap">
            <img :src="`data:image/png;base64,${record.thumbnail}`" alt="截图" class="thumb-img" />
            <div class="thumb-overlay">
              <button class="thumb-action" @click.stop="deleteRecord(record.id)" title="删除">
                <Trash2 :size="11" />
              </button>
            </div>
          </div>
          <div class="history-meta">
            <span class="meta-size">{{ record.width }}×{{ record.height }}</span>
            <span class="meta-time">{{ record.created_at.slice(5, 16) }}</span>
          </div>
        </div>
      </div>
      <div v-else class="empty-history">
        <Camera :size="20" />
        <p>暂无截图记录</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.screenshot-plugin { display:flex; flex-direction:column; height:100%; overflow:hidden; }

/* 截图按钮 */
.capture-buttons { display:flex; gap:8px; padding:12px 12px 8px; flex-shrink:0; }
.capture-btn { flex:1; display:flex; align-items:center; gap:10px; padding:10px 12px; border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-bg-primary); color:var(--color-text-primary); cursor:pointer; transition:all 0.15s; }
.capture-btn:hover { border-color:var(--color-accent); background:color-mix(in srgb, var(--color-accent) 5%, var(--color-bg-primary)); }
.capture-btn.primary { border-color:var(--color-accent); color:var(--color-accent); }
.capture-btn:disabled { opacity:0.5; cursor:not-allowed; }
.btn-text { display:flex; flex-direction:column; gap:1px; }
.btn-title { font-size:12px; font-weight:600; }
.btn-desc { font-size:10px; color:var(--color-text-tertiary); }
.capturing-hint { display:flex; align-items:center; justify-content:center; gap:6px; padding:6px; font-size:11px; color:var(--color-text-tertiary); }

/* 历史记录 — 紧凑 */
.history-section { flex:1; display:flex; flex-direction:column; padding:0 12px 8px; overflow:hidden; min-height:0; }
.history-header { display:flex; align-items:center; gap:6px; padding:4px 0 6px; }
.history-title { font-size:11px; font-weight:600; color:var(--color-text-secondary); }
.history-count { font-size:10px; color:var(--color-text-tertiary); }
.history-spacer { flex:1; }
.icon-btn { width:22px; height:22px; border:none; border-radius:var(--radius-sm); background:transparent; color:var(--color-text-tertiary); cursor:pointer; display:flex; align-items:center; justify-content:center; }
.icon-btn:hover { background:var(--color-bg-tertiary); color:var(--color-text-primary); }

/* 插件内设置 */
.settings-panel { padding:8px 10px; margin-bottom:6px; background:var(--color-bg-tertiary); border-radius:var(--radius-md); }
.setting-row { display:flex; align-items:center; justify-content:space-between; padding:4px 0; }
.setting-label { font-size:11px; color:var(--color-text-secondary); }
.setting-input { width:60px; padding:2px 6px; border:1px solid var(--color-border); border-radius:var(--radius-sm); font-size:11px; text-align:center; background:var(--color-bg-primary); color:var(--color-text-primary); }
.setting-btn { padding:3px 10px; border:1px solid var(--color-border); border-radius:var(--radius-sm); font-size:10px; cursor:pointer; background:var(--color-bg-primary); color:var(--color-text-secondary); }
.setting-btn.danger:hover { background:var(--color-error); color:#fff; border-color:var(--color-error); }

/* 历史网格 — 紧凑 */
.history-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(90px, 1fr)); gap:6px; overflow-y:auto; flex:1; min-height:0; }
.history-item { border:1px solid var(--color-border-light); border-radius:var(--radius-sm); overflow:hidden; cursor:pointer; transition:border-color 0.1s; }
.history-item:hover { border-color:var(--color-accent); }
.thumb-wrap { position:relative; background:var(--color-bg-tertiary); aspect-ratio:4/3; overflow:hidden; }
.thumb-img { width:100%; height:100%; object-fit:cover; }
.thumb-overlay { position:absolute; inset:0; display:flex; align-items:flex-start; justify-content:flex-end; padding:3px; opacity:0; transition:opacity 0.15s; }
.history-item:hover .thumb-overlay { opacity:1; }
.thumb-action { display:flex; align-items:center; justify-content:center; width:18px; height:18px; border:none; background:rgba(0,0,0,0.5); color:#fff; border-radius:var(--radius-sm); cursor:pointer; }
.thumb-action:hover { background:var(--color-error); }
.history-meta { display:flex; justify-content:space-between; padding:3px 5px; font-size:9px; color:var(--color-text-tertiary); }
.empty-history { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; color:var(--color-text-tertiary); }
.empty-history p { font-size:11px; }

.spin { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
