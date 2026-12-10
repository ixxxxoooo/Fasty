<!-- @author ixxxxoooo -->
<!-- Mermaid 编辑器 — 实时编辑/预览、模板、AI 辅助、导出与悬浮窗 -->
<script setup lang="ts">
import {
  AlertCircle,
  Bot,
  Check,
  ClipboardPaste,
  Columns2,
  Copy,
  Download,
  Eye,
  LayoutTemplate,
  Loader2,
  PanelLeft,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-vue-next';
import CodeEditor from '@/components/editor/CodeEditor.vue';
import { useMermaidEditor } from './composables/useMermaidEditor';

const {
  code,
  svgHtml,
  renderError,
  viewMode,
  layout,
  showTemplates,
  showAi,
  aiPrompt,
  aiMode,
  aiBusy,
  aiDraft,
  copied,
  statusMsg,
  clipboardHint,
  isDark,
  templateOptions,
  panelsClass,
  applyTemplate,
  copyCode,
  importFromClipboard,
  exportSvg,
  exportPng,
  runAi,
  quickFix,
} = useMermaidEditor();
</script>

<template>
  <div class="mermaid-editor">
    <!-- 工具栏 -->
    <div class="toolbar">
      <div class="view-modes">
        <button
          class="mode-btn"
          :class="{ active: viewMode === 'split' }"
          :title="$t('mermaidEditor.split')"
          @click="viewMode = 'split'"
        >
          <Columns2 :size="13" />
        </button>
        <button
          class="mode-btn"
          :class="{ active: viewMode === 'edit' }"
          :title="$t('mermaidEditor.editor')"
          @click="viewMode = 'edit'"
        >
          <Square :size="13" />
        </button>
        <button
          class="mode-btn"
          :class="{ active: viewMode === 'preview' }"
          :title="$t('mermaidEditor.preview')"
          @click="viewMode = 'preview'"
        >
          <Eye :size="13" />
        </button>
        <button
          class="mode-btn"
          :title="$t('mermaidEditor.toggleLayout')"
          @click="layout = layout === 'horizontal' ? 'vertical' : 'horizontal'"
        >
          <PanelLeft :size="13" />
        </button>
      </div>

      <div class="toolbar-group">
        <button
          class="tool-btn"
          :class="{ active: showTemplates }"
          @click="
            showTemplates = !showTemplates;
            showAi = false;
          "
        >
          <LayoutTemplate :size="13" />
          <span>{{ $t('mermaidEditor.templatesTitle') }}</span>
        </button>
        <button
          class="tool-btn"
          :class="{ active: showAi }"
          @click="
            showAi = !showAi;
            showTemplates = false;
          "
        >
          <Sparkles :size="13" />
          <span>AI</span>
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.importClipboard')" @click="importFromClipboard()">
          <ClipboardPaste :size="13" />
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.copyCode')" @click="copyCode">
          <Check v-if="copied" :size="13" class="ok" />
          <Copy v-else :size="13" />
        </button>
        <button class="tool-btn" :title="$t('mermaidEditor.exportSvg')" @click="exportSvg">
          <Download :size="13" />
          <span>SVG</span>
        </button>
        <button class="tool-btn primary" :title="$t('mermaidEditor.exportPng')" @click="exportPng">
          <Download :size="13" />
          <span>PNG</span>
        </button>
      </div>

      <div class="toolbar-spacer" />
      <span v-if="statusMsg" class="status-msg">{{ statusMsg }}</span>
    </div>

    <!-- 剪贴板提示 -->
    <div v-if="clipboardHint" class="clip-hint">
      <span>{{ $t('mermaidEditor.clipboardHint') }}</span>
      <button class="hint-btn" @click="importFromClipboard()">
        {{ $t('mermaidEditor.importNow') }}
      </button>
      <button class="hint-dismiss" @click="clipboardHint = false">
        ×
      </button>
    </div>

    <!-- 模板面板 -->
    <div v-if="showTemplates" class="side-panel">
      <div class="side-title">
        {{ $t('mermaidEditor.templatesTitle') }}
      </div>
      <div class="template-grid">
        <button v-for="tpl in templateOptions" :key="tpl.id" class="template-item" @click="applyTemplate(tpl.id)">
          {{ tpl.label }}
        </button>
      </div>
    </div>

    <!-- AI 面板 -->
    <div v-if="showAi" class="side-panel ai-panel">
      <div class="side-title">
        <Bot :size="14" /> {{ $t('mermaidEditor.aiTitle') }}
      </div>
      <div class="ai-modes">
        <button class="chip" :class="{ active: aiMode === 'generate' }" @click="aiMode = 'generate'">
          {{ $t('mermaidEditor.aiGenerate') }}
        </button>
        <button class="chip" :class="{ active: aiMode === 'optimize' }" @click="aiMode = 'optimize'">
          {{ $t('mermaidEditor.aiOptimize') }}
        </button>
        <button class="chip" :class="{ active: aiMode === 'fix' }" @click="aiMode = 'fix'">
          {{ $t('mermaidEditor.aiFix') }}
        </button>
      </div>
      <textarea
        v-model="aiPrompt"
        class="ai-input"
        :placeholder="aiMode === 'generate' ? $t('mermaidEditor.aiGeneratePh') : $t('mermaidEditor.aiImprovePh')"
        rows="3"
      />
      <div class="ai-actions">
        <button class="primary-btn" :disabled="aiBusy" @click="runAi">
          <Loader2 v-if="aiBusy" :size="13" class="spin" />
          <Wand2 v-else :size="13" />
          {{ aiBusy ? $t('mermaidEditor.aiRunning') : $t('mermaidEditor.aiRun') }}
        </button>
        <button v-if="renderError" class="tool-btn" :disabled="aiBusy" @click="quickFix">
          {{ $t('mermaidEditor.quickFix') }}
        </button>
      </div>
      <pre v-if="aiDraft" class="ai-draft selectable">{{ aiDraft }}</pre>
    </div>

    <!-- 主面板 -->
    <div class="panels" :class="panelsClass">
      <div v-if="viewMode !== 'preview'" class="edit-panel">
        <CodeEditor
          v-model="code"
          language="mermaid"
          :dark="isDark"
          :placeholder="$t('mermaidEditor.editorPlaceholder')"
          min-height="100%"
        />
      </div>
      <div v-if="viewMode !== 'edit'" class="preview-panel">
        <div v-if="renderError" class="error-box">
          <AlertCircle :size="16" />
          <div class="error-body">
            <div class="error-title">
              {{ $t('mermaidEditor.renderError') }}
            </div>
            <pre class="error-detail selectable">{{ renderError }}</pre>
            <button class="hint-btn" :disabled="aiBusy" @click="quickFix">
              <Sparkles :size="12" /> {{ $t('mermaidEditor.quickFix') }}
            </button>
          </div>
        </div>
        <div v-else-if="svgHtml" class="svg-wrap" v-html="svgHtml" />
        <div v-else class="empty-preview">
          {{ $t('mermaidEditor.emptyPreview') }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './MermaidEditor.css';
</style>
