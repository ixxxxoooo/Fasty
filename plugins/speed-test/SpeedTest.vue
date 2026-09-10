<!-- @author ixxxxoooo -->
<!-- 测网速 — 国内+国外同测；过程中实时刷新数值（参考 LibreSpeed / Speedtest 仪表风格） -->
<script setup lang="ts">
import { listen } from '@tauri-apps/api/event';
import { Activity, Download, Globe2, MapPin, Play, RotateCcw, Upload } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

type Phase = 'idle' | 'cn-ping' | 'cn-down' | 'intl-ping' | 'intl-down' | 'intl-up' | 'done' | 'error';

interface RegionMetrics {
  pingMs: number | null
  downloadMbps: number | null
  uploadMbps: number | null
}

const { t } = useI18n();

const phase = ref<Phase>('idle');
const cn = ref<RegionMetrics>({ pingMs: null, downloadMbps: null, uploadMbps: null });
const intl = ref<RegionMetrics>({ pingMs: null, downloadMbps: null, uploadMbps: null });
const progress = ref(0);
const liveMbps = ref(0);
const liveLabel = ref('Mbps');
const errorMsg = ref('');
const running = ref(false);

const CN_PING = 'https://www.baidu.com';
const CN_DOWN = 'https://cdn.bootcdn.net/ajax/libs/jquery/3.7.1/jquery.min.js';
const INTL_PING = 'https://speed.cloudflare.com/__down?bytes=0';
const INTL_DOWN = 'https://speed.cloudflare.com/__down?bytes=200000000';
const INTL_UP = 'https://speed.cloudflare.com/__up';
/** 下载/上传测速时长（毫秒） */
const TEST_DURATION_MS = 5000;

/** 测速进度事件取消函数 */
let unlistenProgress: (() => void) | null = null;

onMounted(async () => {
  // 监听 Rust 流式测速进度，实时刷新速度表
  unlistenProgress = await listen<{
    phase: string
    mbps: number
    bytes: number
    elapsed_ms: number
  }>('speed-test-progress', (e) => {
    if (e.payload.phase === 'download' || e.payload.phase === 'upload') {
      setLiveSpeed(e.payload.mbps);
    }
  });
});

onUnmounted(() => {
  if (unlistenProgress)
    unlistenProgress();
});

const statusText = computed(() => {
  switch (phase.value) {
    case 'cn-ping':
      return t('speedTest.cnPing');
    case 'cn-down':
      return t('speedTest.cnDown');
    case 'intl-ping':
      return t('speedTest.intlPing');
    case 'intl-down':
      return t('speedTest.intlDown');
    case 'intl-up':
      return t('speedTest.intlUp');
    case 'done':
      return t('speedTest.completed');
    case 'error':
      return errorMsg.value || t('speedTest.failed');
    default:
      return t('speedTest.idleHint');
  }
});

const heroDisplay = computed(() => {
  if (phase.value === 'idle')
    return '—';
  if (phase.value.includes('ping')) {
    const v = phase.value.startsWith('cn') ? cn.value.pingMs : intl.value.pingMs;
    if (v == null)
      return '…';
    return v >= 100 ? v.toFixed(0) : v.toFixed(1);
  }
  if (liveMbps.value > 0) {
    return liveMbps.value >= 100 ? liveMbps.value.toFixed(0) : liveMbps.value.toFixed(1);
  }
  if (phase.value === 'done') {
    const v = intl.value.downloadMbps ?? cn.value.downloadMbps;
    if (v == null)
      return '—';
    return v >= 100 ? v.toFixed(0) : v.toFixed(1);
  }
  return '…';
});

const heroUnit = computed(() => {
  if (phase.value.includes('ping'))
    return t('speedTest.msUnit');
  return liveLabel.value;
});

const gaugePct = computed(() => Math.min(100, Math.max(0, progress.value)));

function fmt(v: number | null, unit: string): string {
  if (v == null)
    return '—';
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${unit}`;
}

function setLiveSpeed(mbps: number) {
  liveMbps.value = mbps;
  liveLabel.value = t('speedTest.unit');
}

/**
 * 测延迟：每轮结束后立刻刷新面板数值
 */
async function measurePing(url: string, onSample: (ms: number) => void, rounds = 5): Promise<number> {
  const samples: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const t0 = performance.now();
    await fasty.httpRequest({
      url: `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}_${i}`,
      method: 'GET',
      timeout: 10000,
    });
    const ms = performance.now() - t0;
    samples.push(ms);
    const sorted = [...samples].sort((a, b) => a - b);
    onSample(sorted[Math.floor(sorted.length / 2)]);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

/**
 * 测下载：交给 Rust 流式下载测速（边收边丢边计时），进度事件实时刷新速度表
 * @param url 下载测速 URL
 */
async function measureDownload(url: string): Promise<number> {
  const result = await fasty.speedTest.download(url, TEST_DURATION_MS);
  return result?.mbps ?? 0;
}

/**
 * 测上传：交给 Rust 流式上传测速
 */
async function measureUpload(): Promise<number> {
  const result = await fasty.speedTest.upload(INTL_UP, TEST_DURATION_MS);
  return result?.mbps ?? 0;
}

async function runTest() {
  if (running.value)
    return;
  running.value = true;
  errorMsg.value = '';
  cn.value = { pingMs: null, downloadMbps: null, uploadMbps: null };
  intl.value = { pingMs: null, downloadMbps: null, uploadMbps: null };
  progress.value = 0;
  liveMbps.value = 0;

  try {
    phase.value = 'cn-ping';
    progress.value = 5;
    const cnPing = await measurePing(CN_PING, (ms) => {
      cn.value = { ...cn.value, pingMs: ms };
    });
    cn.value = { ...cn.value, pingMs: cnPing };
    progress.value = 18;

    phase.value = 'cn-down';
    liveMbps.value = 0;
    const cnDown = await measureDownload(CN_DOWN);
    cn.value = { ...cn.value, downloadMbps: cnDown };
    setLiveSpeed(cnDown);
    progress.value = 40;

    phase.value = 'intl-ping';
    const intlPing = await measurePing(INTL_PING, (ms) => {
      intl.value = { ...intl.value, pingMs: ms };
    });
    intl.value = { ...intl.value, pingMs: intlPing };
    progress.value = 52;

    phase.value = 'intl-down';
    liveMbps.value = 0;
    const intlDown = await measureDownload(INTL_DOWN);
    intl.value = { ...intl.value, downloadMbps: intlDown };
    setLiveSpeed(intlDown);
    progress.value = 78;

    phase.value = 'intl-up';
    liveMbps.value = 0;
    const intlUp = await measureUpload();
    intl.value = { ...intl.value, uploadMbps: intlUp };
    setLiveSpeed(intlUp);
    progress.value = 100;

    phase.value = 'done';
    liveMbps.value = intlDown;
  }
  catch (e) {
    phase.value = 'error';
    errorMsg.value = e instanceof Error ? e.message : String(e);
    logger.error('speed-test', '测速失败', e);
  }
  finally {
    running.value = false;
  }
}

function reset() {
  phase.value = 'idle';
  cn.value = { pingMs: null, downloadMbps: null, uploadMbps: null };
  intl.value = { pingMs: null, downloadMbps: null, uploadMbps: null };
  progress.value = 0;
  liveMbps.value = 0;
  errorMsg.value = '';
}
</script>

<template>
  <div class="speed-test">
    <div class="hero">
      <div class="meter" :class="{ active: running }">
        <svg viewBox="0 0 200 120" class="meter-svg">
          <path class="arc-bg" d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke-width="12" stroke-linecap="round" />
          <path
            class="arc-fg"
            d="M20 100 A80 80 0 0 1 180 100"
            fill="none"
            stroke-width="12"
            stroke-linecap="round"
            :style="{ strokeDashoffset: 251.2 - (251.2 * gaugePct) / 100 }"
          />
        </svg>
        <div class="meter-readout">
          <span class="num">{{ heroDisplay }}</span>
          <span class="unit">{{ heroUnit }}</span>
        </div>
      </div>
      <p class="status">
        {{ statusText }}
      </p>
    </div>

    <div class="board">
      <section class="panel">
        <header>
          <MapPin :size="13" />
          <strong>{{ $t('speedTest.domestic') }}</strong>
          <span>{{ $t('speedTest.chinaSub') }}</span>
        </header>
        <div class="stats">
          <div class="stat" :class="{ pulse: phase === 'cn-ping' }">
            <Activity :size="13" class="c-ping" />
            <em>{{ $t('speedTest.latency') }}</em>
            <b>{{ fmt(cn.pingMs, t('speedTest.msUnit')) }}</b>
          </div>
          <div class="stat" :class="{ pulse: phase === 'cn-down' }">
            <Download :size="13" class="c-down" />
            <em>{{ $t('speedTest.download') }}</em>
            <b>{{ fmt(cn.downloadMbps, t('speedTest.unit')) }}</b>
          </div>
        </div>
      </section>

      <section class="panel intl">
        <header>
          <Globe2 :size="13" />
          <strong>{{ $t('speedTest.international') }}</strong>
          <span>{{ $t('speedTest.globalSub') }}</span>
        </header>
        <div class="stats triple">
          <div class="stat" :class="{ pulse: phase === 'intl-ping' }">
            <Activity :size="13" class="c-ping" />
            <em>{{ $t('speedTest.latency') }}</em>
            <b>{{ fmt(intl.pingMs, t('speedTest.msUnit')) }}</b>
          </div>
          <div class="stat" :class="{ pulse: phase === 'intl-down' }">
            <Download :size="13" class="c-down" />
            <em>{{ $t('speedTest.download') }}</em>
            <b>{{ fmt(intl.downloadMbps, t('speedTest.unit')) }}</b>
          </div>
          <div class="stat" :class="{ pulse: phase === 'intl-up' }">
            <Upload :size="13" class="c-up" />
            <em>{{ $t('speedTest.upload') }}</em>
            <b>{{ fmt(intl.uploadMbps, t('speedTest.unit')) }}</b>
          </div>
        </div>
      </section>
    </div>

    <div class="actions">
      <button class="go" :disabled="running" @click="runTest">
        <Play :size="15" />
        {{ running ? $t('speedTest.testing') : $t('speedTest.start') }}
      </button>
      <button class="reset" :disabled="running" @click="reset">
        <RotateCcw :size="14" />
      </button>
    </div>
  </div>
</template>

<style scoped src="./SpeedTest.css"></style>
