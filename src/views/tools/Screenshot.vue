<!-- @author ygw -->
<!-- 截图工具首页 — 快捷截图按钮 + 紧凑历史网格 + 点击预览大图 + 插件设置 -->
<script setup lang="ts">
import { ref, onMounted, inject, type Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import {
  Camera, Monitor, AppWindow, Scan, Loader2,
  Trash2, Settings, X, ZoomIn,
} from 'lucide-vue-next';
import { logger } from '@/utils/logger';

interface ScreenshotRecord {
  id: string;
  path: string;
  thumbnail: string;
  width: number;
  height: number;
  created_at: string;
}

const initialCommand = inject<Ref<string>>('initialCommand');
const history = ref<ScreenshotRecord[]>([]);
const isCapturing = ref(false);
const showSettings = ref(false);
const historyDays = ref(30);
/** 预览大图 */
const previewRecord = ref<ScreenshotRecord | null>(null);
const previewDataUrl = ref('');
const isLoadingPreview = ref(false);

// ═══════════ 截图操作 ═══════════

async function doCapture(mode: 'area' | 'fullscreen' | 'window') {
  isCapturing.value = true;
  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    await win.hide();
    await new Promise(r => setTimeout(r, 200));

    const cmd = mode === 'area' ? 'capture_area' : mode === 'fullscreen' ? 'capture_fullscreen' : 'capture_window';
    const path = await invoke<string>(cmd);
    await openEditorWindow(path);
  } catch (e: any) {
    if (!String(e).includes('取消')) logger.error('screenshot', `${mode}截图失败`, e);
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      await getCurrentWebviewWindow().show();
    } catch {}
  } finally {
    isCapturing.value = false;
  }
}

async function openEditorWindow(filePath: string) {
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const editorId = `screenshot-editor-${Date.now()}`;
    new WebviewWindow(editorId, {
      url: `/#/screenshot-editor?file=${encodeURIComponent(filePath)}`,
      width: 720, height: 520,
      minWidth: 400, minHeight: 300,
      decorations: false, transparent: true, shadow: true,
      resizable: true, skipTaskbar: false, title: '截图编辑器',
    });
  } catch (e) {
    logger.error('screenshot', '创建编辑器窗口失败', e);
  }
}

// ═══════════ 历史 ═══════════

async function loadHistory() {
  try {
    history.value = await invoke<ScreenshotRecord[]>('get_screenshot_history', { limit: 50 });
  } catch (e) {
    logger.error('screenshot', '加载历史记录失败', e);
  }
}

async function deleteRecord(id: string, e: Event) {
  e.stopPropagation();
  try {
    await invoke('delete_screenshot', { id });
    history.value = history.value.filter(r => r.id !== id);
    if (previewRecord.value?.id === id) previewRecord.value = null;
  } catch (e) {
    logger.error('screenshot', '删除记录失败', e);
  }
}

/** 点击预览大图 */
async function showPreview(record: ScreenshotRecord) {
  previewRecord.value = record;
  isLoadingPreview.value = true;
  try {
    previewDataUrl.value = await invoke<string>('read_image_as_base64', { path: record.path });
  } catch {
    previewDataUrl.value = `data:image/png;base64,${record.thumbnail}`;
  } finally {
    isLoadingPreview.value = false;
  }
}

/** 打开编辑器 */
function openInEditor(record: ScreenshotRecord) {
  void openEditorWindow(record.path);
}

// ═══════════ 设置 ═══════════

async function loadSettings() {
  try {
    const val = await invoke<string | null>('db_get', { pluginId: 'screenshot', key: 'history_days' });
    if (val) historyDays.value = parseInt(val) || 30;
  } catch {}
}
async function saveHistoryDays() {
  try { await invoke('db_put', { pluginId: 'screenshot', key: 'history_days', value: String(historyDays.value) }); } catch {}
}
async function clearHistory() {
  for (const r of history.value) { try { await invoke('delete_screenshot', { id: r.id }); } catch {} }
  history.value = [];
  previewRecord.value = null;
}

onMounted(async () => {
  await loadSettings();
  await loadHistory();
  const cmd = initialCommand?.value;
  if (cmd === 'area') await doCapture('area');
  else if (cmd === 'fullscreen') await doCapture('fullscreen');
  else if (cmd === 'window') await doCapture('window');
});
</script>

<template>
  <div class="screenshot-plugin">
    <!-- 截图按钮 -->
    <div class="capture-row">
      <button class="cap-btn primary" @click="doCapture('area')" :disabled="isCapturing">
        <Scan :size="16" /><span>区域截图</span>
      </button>
      <button class="cap-btn" @click="doCapture('window')" :disabled="isCapturing">
        <AppWindow :size="16" /><span>窗口截图</span>
      </button>
      <button class="cap-btn" @click="doCapture('fullscreen')" :disabled="isCapturing">
        <Monitor :size="16" /><span>全屏截图</span>
      </button>
    </div>

    <div v-if="isCapturing" class="capturing-hint">
      <Loader2 :size="13" class="spin" /> 正在截图…
    </div>

    <!-- 主体：左侧历史列表 + 右侧预览 -->
    <div class="body">
      <!-- 历史列表 -->
      <div class="history-col">
        <div class="history-head">
          <span class="h-title">历史 ({{ history.length }})</span>
          <button class="icon-btn" @click="showSettings = !showSettings" title="设置"><Settings :size="12" /></button>
        </div>

        <div v-if="showSettings" class="settings-panel">
          <div class="s-row"><span>保留天数</span><input type="number" v-model.number="historyDays" min="1" max="365" class="s-input" @change="saveHistoryDays" /></div>
          <div class="s-row"><span>清除全部</span><button class="s-btn" @click="clearHistory">清除</button></div>
        </div>

        <div v-if="history.length > 0" class="history-list">
          <div
            v-for="record in history" :key="record.id"
            :class="['h-item', { active: previewRecord?.id === record.id }]"
            @click="showPreview(record)"
          >
            <img :src="`data:image/png;base64,${record.thumbnail}`" class="h-thumb" />
            <div class="h-info">
              <span class="h-size">{{ record.width }}×{{ record.height }}</span>
              <span class="h-time">{{ record.created_at.slice(5, 16) }}</span>
            </div>
            <button class="h-del" @click="deleteRecord(record.id, $event)" title="删除"><Trash2 :size="11" /></button>
          </div>
        </div>
        <div v-else class="empty"><Camera :size="18" /><span>暂无记录</span></div>
      </div>

      <!-- 预览区域 -->
      <div class="preview-col">
        <template v-if="previewRecord">
          <div class="preview-wrap">
            <img v-if="!isLoadingPreview" :src="previewDataUrl" class="preview-img" />
            <div v-else class="preview-loading"><Loader2 :size="20" class="spin" /></div>
          </div>
          <div class="preview-actions">
            <span class="preview-meta">{{ previewRecord.width }}×{{ previewRecord.height }} · {{ previewRecord.created_at }}</span>
            <button class="p-btn" @click="openInEditor(previewRecord)" title="打开编辑器"><ZoomIn :size="14" /> 编辑</button>
          </div>
        </template>
        <div v-else class="preview-empty">
          <Camera :size="28" />
          <p>点击左侧截图可预览</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.screenshot-plugin { display:flex; flex-direction:column; height:100%; overflow:hidden; }

/* 截图按钮行 */
.capture-row { display:flex; gap:6px; padding:10px 12px 6px; flex-shrink:0; }
.cap-btn { flex:1; display:flex; align-items:center; justify-content:center; gap:6px; padding:8px; border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-bg-primary); color:var(--color-text-primary); cursor:pointer; font-size:12px; font-weight:500; transition:all 0.12s; }
.cap-btn:hover { border-color:var(--color-accent); background:color-mix(in srgb, var(--color-accent) 6%, var(--color-bg-primary)); }
.cap-btn.primary { border-color:var(--color-accent); color:var(--color-accent); }
.cap-btn:disabled { opacity:0.5; cursor:not-allowed; }
.capturing-hint { display:flex; align-items:center; justify-content:center; gap:5px; padding:4px; font-size:11px; color:var(--color-text-tertiary); }

/* 主体 */
.body { flex:1; display:flex; gap:1px; overflow:hidden; min-height:0; background:var(--color-border-light); }

/* 历史列表 */
.history-col { width:200px; min-width:160px; flex-shrink:0; display:flex; flex-direction:column; background:var(--color-bg-primary); overflow:hidden; }
.history-head { display:flex; align-items:center; justify-content:space-between; padding:6px 10px; border-bottom:1px solid var(--color-border-light); }
.h-title { font-size:11px; font-weight:600; color:var(--color-text-secondary); }
.icon-btn { width:20px; height:20px; border:none; border-radius:3px; background:transparent; color:var(--color-text-tertiary); cursor:pointer; display:flex; align-items:center; justify-content:center; }
.icon-btn:hover { background:var(--color-bg-tertiary); }

.settings-panel { padding:6px 10px; background:var(--color-bg-tertiary); border-bottom:1px solid var(--color-border-light); }
.s-row { display:flex; align-items:center; justify-content:space-between; padding:3px 0; font-size:10px; color:var(--color-text-secondary); }
.s-input { width:50px; padding:2px 4px; border:1px solid var(--color-border); border-radius:3px; font-size:10px; text-align:center; background:var(--color-bg-primary); color:var(--color-text-primary); }
.s-btn { padding:2px 8px; border:1px solid var(--color-border); border-radius:3px; font-size:10px; cursor:pointer; background:var(--color-bg-primary); color:var(--color-text-secondary); }
.s-btn:hover { background:var(--color-error); color:#fff; border-color:var(--color-error); }

.history-list { flex:1; overflow-y:auto; min-height:0; }
.h-item { display:flex; align-items:center; gap:8px; padding:6px 10px; cursor:pointer; border-bottom:1px solid var(--color-border-light); transition:background 0.1s; position:relative; }
.h-item:hover { background:var(--color-bg-tertiary); }
.h-item.active { background:color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary)); }
.h-thumb { width:48px; height:36px; object-fit:cover; border-radius:3px; border:1px solid var(--color-border-light); flex-shrink:0; }
.h-info { flex:1; display:flex; flex-direction:column; gap:1px; min-width:0; }
.h-size { font-size:11px; font-weight:500; color:var(--color-text-primary); }
.h-time { font-size:9px; color:var(--color-text-tertiary); }
.h-del { position:absolute; right:6px; top:50%; transform:translateY(-50%); width:18px; height:18px; border:none; border-radius:3px; background:transparent; color:var(--color-text-tertiary); cursor:pointer; display:flex; align-items:center; justify-content:center; opacity:0; transition:opacity 0.1s; }
.h-item:hover .h-del { opacity:1; }
.h-del:hover { background:var(--color-error); color:#fff; }

.empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; color:var(--color-text-tertiary); font-size:11px; }

/* 预览区域 */
.preview-col { flex:1; display:flex; flex-direction:column; background:var(--color-bg-primary); overflow:hidden; }
.preview-wrap { flex:1; display:flex; align-items:center; justify-content:center; overflow:auto; padding:8px; background:var(--color-bg-tertiary); min-height:0; }
.preview-img { max-width:100%; max-height:100%; object-fit:contain; border-radius:4px; box-shadow:0 1px 6px rgba(0,0,0,0.08); }
.preview-loading { display:flex; align-items:center; justify-content:center; flex:1; }
.preview-actions { display:flex; align-items:center; justify-content:space-between; padding:6px 10px; border-top:1px solid var(--color-border-light); flex-shrink:0; }
.preview-meta { font-size:10px; color:var(--color-text-tertiary); }
.p-btn { display:flex; align-items:center; gap:4px; padding:4px 10px; border:1px solid var(--color-border); border-radius:var(--radius-sm); background:var(--color-bg-primary); color:var(--color-text-secondary); font-size:11px; cursor:pointer; }
.p-btn:hover { border-color:var(--color-accent); color:var(--color-accent); }

.preview-empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; color:var(--color-text-tertiary); }
.preview-empty p { font-size:11px; }

.spin { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
