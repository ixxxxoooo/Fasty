<!-- @author ixxxxoooo -->
<!-- 批量重命名 — 正则替换、序号添加、大小写转换、实时预览 -->
<script setup lang="ts">
import { FolderOpen, Play, RefreshCw } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();

interface FileItem {
  name: string
  path: string
  newName: string
  changed: boolean
}

const files = ref<FileItem[]>([]);
const searchPattern = ref('');
const replaceWith = ref('');
const useRegex = ref(false);
const caseSensitive = ref(false);
const selectedDir = ref('');
const renameMode = ref<'replace' | 'prefix' | 'suffix' | 'case' | 'number'>('replace');
const caseType = ref<'upper' | 'lower' | 'capitalize'>('lower');
const numberStart = ref(1);
const numberStep = ref(1);
const numberPad = ref(2);
const prefix = ref('');
const suffix = ref('');

/** 选择文件夹 */
async function selectFolder() {
  try {
    const result = await fasty.showOpenDialog({
      directory: true,
      multiple: false,
      title: t('batchRename.selectFolder'),
    });
    if (result && result.length > 0) {
      selectedDir.value = result[0];
      await loadFiles();
    }
  }
  catch (e) {
    logger.error('batch-rename', '选择文件夹失败', e);
  }
}

/** 加载文件列表 */
async function loadFiles() {
  if (!selectedDir.value)
    return;
  try {
    const entries = await fasty.fs.readDir(selectedDir.value);
    files.value = entries
      .filter((e: any) => !e.is_dir && !e.name.startsWith('.'))
      .map((e: any) => ({ name: e.name, path: e.path, newName: e.name, changed: false }));
    updatePreview();
  }
  catch (e) {
    logger.error('batch-rename', '读取目录失败', e);
  }
}

/** 更新预览结果 */
function updatePreview() {
  files.value = files.value.map((f, i) => {
    let newName = f.name;
    switch (renameMode.value) {
      case 'replace':
        if (searchPattern.value) {
          if (useRegex.value) {
            try {
              const flags = caseSensitive.value ? 'g' : 'gi';
              const regex = new RegExp(searchPattern.value, flags);
              newName = newName.replace(regex, replaceWith.value);
            }
            catch {
              /* 无效正则 */
            }
          }
          else {
            if (caseSensitive.value) {
              newName = newName.split(searchPattern.value).join(replaceWith.value);
            }
            else {
              const regex = new RegExp(searchPattern.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
              newName = newName.replace(regex, replaceWith.value);
            }
          }
        }
        break;
      case 'prefix':
        newName = prefix.value + newName;
        break;
      case 'suffix': {
        const dot = newName.lastIndexOf('.');
        if (dot > 0) {
          newName = newName.slice(0, dot) + suffix.value + newName.slice(dot);
        }
        else {
          newName = newName + suffix.value;
        }
        break;
      }
      case 'case':
        switch (caseType.value) {
          case 'upper':
            newName = newName.toUpperCase();
            break;
          case 'lower':
            newName = newName.toLowerCase();
            break;
          case 'capitalize':
            newName = newName.charAt(0).toUpperCase() + newName.slice(1).toLowerCase();
            break;
        }
        break;
      case 'number': {
        const dot = newName.lastIndexOf('.');
        const ext = dot > 0 ? newName.slice(dot) : '';
        const baseName = dot > 0 ? newName.slice(0, dot) : newName;
        const num = String(numberStart.value + i * numberStep.value).padStart(numberPad.value, '0');
        newName = `${baseName}_${num}${ext}`;
        break;
      }
    }
    return { ...f, newName, changed: newName !== f.name };
  });
}

/** 是否启用重命名前备份 */
const enableBackup = ref(false);
/** 重命名进度状态 */
const renameProgress = ref({ current: 0, total: 0, running: false });

/** 执行重命名 — 使用 fs.rename 跨平台原子操作，可选备份 */
async function executeRename() {
  const changed = files.value.filter(f => f.changed);
  if (changed.length === 0)
    return;

  renameProgress.value = { current: 0, total: changed.length, running: true };
  let success = 0;
  const errors: string[] = [];

  for (const f of changed) {
    try {
      const newPath = f.path.replace(/[^/]+$/, f.newName);
      // 可选：重命名前备份原文件
      if (enableBackup.value) {
        await fasty.fs.copy(f.path, `${f.path}.bak`);
      }
      // 使用 fs.rename 替代 execCommand('mv')，跨平台且更安全
      await fasty.fs.rename(f.path, newPath);
      success++;
    }
    catch (e) {
      errors.push(`${f.name}: ${String(e)}`);
      logger.error('batch-rename', `重命名失败: ${f.name}`, e);
    }
    renameProgress.value.current++;
  }

  renameProgress.value.running = false;
  if (errors.length > 0) {
    logger.warn('batch-rename', `${errors.length} 个文件重命名失败`);
  }
  logger.info('batch-rename', `成功重命名 ${success}/${changed.length} 个文件`);
  await loadFiles();
}

watch(
  [
    searchPattern,
    replaceWith,
    useRegex,
    caseSensitive,
    renameMode,
    caseType,
    numberStart,
    numberStep,
    numberPad,
    prefix,
    suffix,
  ],
  updatePreview,
);

const changedCount = computed(() => files.value.filter(f => f.changed).length);
</script>

<template>
  <div class="batch-rename">
    <div class="top-bar">
      <button class="folder-btn" @click="selectFolder">
        <FolderOpen :size="14" />
        {{ selectedDir || $t('batchRename.selectFolder') }}
      </button>
      <span v-if="files.length" class="file-count">{{ $t('batchRename.fileCount', { n: files.length }) }}</span>
      <button v-if="selectedDir" class="tool-btn" :title="$t('common.refresh')" @click="loadFiles">
        <RefreshCw :size="14" />
      </button>
    </div>

    <div class="rename-config">
      <div class="mode-tabs">
        <button class="tab" :class="[{ active: renameMode === 'replace' }]" @click="renameMode = 'replace'">
          {{ $t('batchRename.modeReplace') }}
        </button>
        <button class="tab" :class="[{ active: renameMode === 'prefix' }]" @click="renameMode = 'prefix'">
          {{ $t('batchRename.modePrefix') }}
        </button>
        <button class="tab" :class="[{ active: renameMode === 'suffix' }]" @click="renameMode = 'suffix'">
          {{ $t('batchRename.modeSuffix') }}
        </button>
        <button class="tab" :class="[{ active: renameMode === 'case' }]" @click="renameMode = 'case'">
          {{ $t('batchRename.modeCase') }}
        </button>
        <button class="tab" :class="[{ active: renameMode === 'number' }]" @click="renameMode = 'number'">
          {{ $t('batchRename.modeNumber') }}
        </button>
      </div>

      <div class="config-fields">
        <template v-if="renameMode === 'replace'">
          <div class="field-row">
            <input v-model="searchPattern" class="field-input" :placeholder="$t('batchRename.findPlaceholder')">
            <input v-model="replaceWith" class="field-input" :placeholder="$t('batchRename.replacePlaceholder')">
          </div>
          <div class="field-options">
            <label class="opt"><input v-model="useRegex" type="checkbox"> {{ $t('batchRename.useRegex') }}</label>
            <label class="opt"><input v-model="caseSensitive" type="checkbox"> {{ $t('batchRename.caseSensitive') }}</label>
          </div>
        </template>
        <template v-else-if="renameMode === 'prefix'">
          <input v-model="prefix" class="field-input" :placeholder="$t('batchRename.prefixPlaceholder')">
        </template>
        <template v-else-if="renameMode === 'suffix'">
          <input v-model="suffix" class="field-input" :placeholder="$t('batchRename.suffixPlaceholder')">
        </template>
        <template v-else-if="renameMode === 'case'">
          <div class="field-row">
            <button class="case-btn" :class="[{ active: caseType === 'upper' }]" @click="caseType = 'upper'">
              {{ $t('batchRename.caseUpper') }}
            </button>
            <button class="case-btn" :class="[{ active: caseType === 'lower' }]" @click="caseType = 'lower'">
              {{ $t('batchRename.caseLower') }}
            </button>
            <button class="case-btn" :class="[{ active: caseType === 'capitalize' }]" @click="caseType = 'capitalize'">
              {{ $t('batchRename.caseCapitalize') }}
            </button>
          </div>
        </template>
        <template v-else-if="renameMode === 'number'">
          <div class="field-row">
            <label class="num-field">{{ $t('batchRename.numberStart') }} <input v-model.number="numberStart" type="number" class="num-input"></label>
            <label class="num-field">{{ $t('batchRename.numberStep') }} <input v-model.number="numberStep" type="number" class="num-input"></label>
            <label class="num-field">{{ $t('batchRename.numberPad') }}
              <input v-model.number="numberPad" type="number" min="1" max="8" class="num-input"></label>
          </div>
        </template>
      </div>
    </div>

    <div v-if="files.length > 0" class="file-list">
      <div class="list-header">
        <span class="col-old">{{ $t('batchRename.originalName') }}</span>
        <span class="col-arrow" />
        <span class="col-new">{{ $t('batchRename.newName') }}</span>
      </div>
      <div class="list-body">
        <div v-for="f in files" :key="f.path" class="file-row" :class="[{ changed: f.changed }]">
          <span class="col-old">{{ f.name }}</span>
          <span class="col-arrow">→</span>
          <span class="col-new" :class="[{ highlight: f.changed }]">{{ f.newName }}</span>
        </div>
      </div>
    </div>

    <div v-else class="empty-state">
      <FolderOpen :size="24" />
      <p>{{ $t('batchRename.emptyHint') }}</p>
    </div>

    <div v-if="files.length > 0" class="bottom-bar">
      <label class="backup-opt"><input v-model="enableBackup" type="checkbox">
        {{ $t('batchRename.backupBeforeRename') ?? '重命名前备份' }}</label>
      <span class="change-count">{{ $t('batchRename.willRename', { n: changedCount }) }}</span>
      <div v-if="renameProgress.running" class="progress-hint">
        {{ renameProgress.current }}/{{ renameProgress.total }}
      </div>
      <button class="exec-btn" :disabled="changedCount === 0 || renameProgress.running" @click="executeRename">
        <Play :size="14" /> {{ $t('batchRename.executeRename') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.batch-rename {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px;
  gap: 10px;
}
.top-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.folder-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
  max-width: 300px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.file-count {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.tool-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.rename-config {
  flex-shrink: 0;
}
.mode-tabs {
  display: flex;
  gap: 2px;
  margin-bottom: 8px;
}
.tab {
  padding: 4px 10px;
  border: 1px solid var(--color-border-light);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 11px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.tab.active {
  background: var(--color-accent);
  color: #fff;
  border-color: var(--color-accent);
}
.config-fields {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field-row {
  display: flex;
  gap: 6px;
}
.field-input {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 12px;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  outline: none;
}
.field-input:focus {
  border-color: var(--color-accent);
}
.field-options {
  display: flex;
  gap: 12px;
}
.opt {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-secondary);
  cursor: pointer;
}
.case-btn {
  padding: 4px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
}
.case-btn.active {
  background: var(--color-accent);
  color: #fff;
  border-color: var(--color-accent);
}
.num-field {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-secondary);
}
.num-input {
  width: 50px;
  padding: 4px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 11px;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  outline: none;
}
.file-list {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
}
.list-header {
  display: flex;
  align-items: center;
  padding: 6px 10px;
  background: var(--color-bg-secondary);
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  border-bottom: 1px solid var(--color-border-light);
}
.list-body {
  flex: 1;
  overflow-y: auto;
}
.file-row {
  display: flex;
  align-items: center;
  padding: 5px 10px;
  border-bottom: 1px solid var(--color-border-light);
  font-size: 12px;
}
.file-row.changed {
  background: color-mix(in srgb, var(--color-accent) 5%, transparent);
}
.col-old {
  flex: 1;
  color: var(--color-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.col-arrow {
  width: 24px;
  text-align: center;
  color: var(--color-text-tertiary);
  font-size: 11px;
  flex-shrink: 0;
}
.col-new {
  flex: 1;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.col-new.highlight {
  color: var(--color-accent);
  font-weight: 500;
}
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--color-text-tertiary);
}
.empty-state p {
  font-size: 13px;
}
.bottom-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.change-count {
  font-size: 12px;
  color: var(--color-text-tertiary);
}
.exec-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 16px;
  border: none;
  background: var(--color-accent);
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  border-radius: var(--radius-md);
  cursor: pointer;
}
.exec-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.exec-btn:hover:not(:disabled) {
  opacity: 0.9;
}
.backup-opt {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-secondary);
  cursor: pointer;
}
.backup-opt input {
  accent-color: var(--color-accent);
}
.progress-hint {
  font-size: 11px;
  color: var(--color-accent);
  font-variant-numeric: tabular-nums;
}
</style>
