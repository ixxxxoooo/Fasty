<!-- @author ygw -->
<!-- 测网速 — 国内+国外同测；过程中实时刷新数值（参考 LibreSpeed / Speedtest 仪表风格） -->
<script setup lang="ts">
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Download, Upload, Activity, Play, RotateCcw, Globe2, MapPin } from 'lucide-vue-next';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

type Phase =
  | 'idle'
  | 'cn-ping' | 'cn-down'
  | 'intl-ping' | 'intl-down' | 'intl-up'
  | 'done'
  | 'error';

interface RegionMetrics {
  pingMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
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
const INTL_DOWN = 'https://speed.cloudflare.com/__down?bytes=';
const INTL_UP = 'https://speed.cloudflare.com/__up';

const statusText = computed(() => {
  switch (phase.value) {
    case 'cn-ping': return t('speedTest.cnPing');
    case 'cn-down': return t('speedTest.cnDown');
    case 'intl-ping': return t('speedTest.intlPing');
    case 'intl-down': return t('speedTest.intlDown');
    case 'intl-up': return t('speedTest.intlUp');
    case 'done': return t('speedTest.completed');
    case 'error': return errorMsg.value || t('speedTest.failed');
    default: return t('speedTest.idleHint');
  }
});

const heroDisplay = computed(() => {
  if (phase.value === 'idle') return '—';
  if (phase.value.includes('ping')) {
    const v = phase.value.startsWith('cn') ? cn.value.pingMs : intl.value.pingMs;
    if (v == null) return '…';
    return v >= 100 ? v.toFixed(0) : v.toFixed(1);
  }
  if (liveMbps.value > 0) {
    return liveMbps.value >= 100 ? liveMbps.value.toFixed(0) : liveMbps.value.toFixed(1);
  }
  if (phase.value === 'done') {
    const v = intl.value.downloadMbps ?? cn.value.downloadMbps;
    if (v == null) return '—';
    return v >= 100 ? v.toFixed(0) : v.toFixed(1);
  }
  return '…';
});

const heroUnit = computed(() => {
  if (phase.value.includes('ping')) return t('speedTest.msUnit');
  return liveLabel.value;
});

const gaugePct = computed(() => Math.min(100, Math.max(0, progress.value)));

function fmt(v: number | null, unit: string): string {
  if (v == null) return '—';
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${unit}`;
}

function setLiveSpeed(mbps: number) {
  liveMbps.value = mbps;
  liveLabel.value = t('speedTest.unit');
}

/**
 * 测延迟：每轮结束后立刻刷新面板数值
 */
async function measurePing(
  url: string,
  onSample: (ms: number) => void,
  rounds = 5,
): Promise<number> {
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
 * 测下载：分段累计，实时更新 Mbps
 */
async function measureDownload(
  url: string,
  onLive: (mbps: number) => void,
  bytes = 2 * 1024 * 1024,
): Promise<number> {
  const isCf = url.includes('__down?bytes=');
  const rounds = isCf ? 1 : 8;
  let totalBytes = 0;
  const t0 = performance.now();

  for (let i = 0; i < rounds; i++) {
    const finalUrl = isCf
      ? `${url}${bytes}&t=${Date.now()}`
      : `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}_${i}`;
    const resp = await fasty.httpRequest({
      url: finalUrl,
      method: 'GET',
      timeout: 30000,
    });
    totalBytes += typeof resp.body === 'string' ? resp.body.length : bytes;
    const elapsed = (performance.now() - t0) / 1000;
    if (elapsed > 0.05) {
      onLive((totalBytes * 8) / elapsed / 1_000_000);
    }
  }
  const elapsed = (performance.now() - t0) / 1000;
  return elapsed > 0 ? (totalBytes * 8) / elapsed / 1_000_000 : 0;
}

/**
 * 测上传：分块发送并实时估算
 */
async function measureUpload(onLive: (mbps: number) => void): Promise<number> {
  const totalBytes = 1 * 1024 * 1024;
  const chunkSize = 128 * 1024;
  const chunk = 'x'.repeat(chunkSize);
  let sent = 0;
  const t0 = performance.now();

  while (sent < totalBytes) {
    const next = Math.min(chunkSize, totalBytes - sent);
    await fasty.httpRequest({
      url: `${INTL_UP}?t=${Date.now()}_${sent}`,
      method: 'POST',
      body: chunk.slice(0, next),
      headers: { 'Content-Type': 'application/octet-stream' },
      timeout: 30000,
    });
    sent += next;
    const elapsed = (performance.now() - t0) / 1000;
    if (elapsed > 0.05) {
      onLive((sent * 8) / elapsed / 1_000_000);
    }
  }
  const elapsed = (performance.now() - t0) / 1000;
  return elapsed > 0 ? (totalBytes * 8) / elapsed / 1_000_000 : 0;
}

async function runTest() {
  if (running.value) return;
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
    const cnDown = await measureDownload(CN_DOWN, (mbps) => {
      setLiveSpeed(mbps);
      cn.value = { ...cn.value, downloadMbps: mbps };
    });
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
    const intlDown = await measureDownload(
      INTL_DOWN,
      (mbps) => {
        setLiveSpeed(mbps);
        intl.value = { ...intl.value, downloadMbps: mbps };
      },
      3 * 1024 * 1024,
    );
    intl.value = { ...intl.value, downloadMbps: intlDown };
    setLiveSpeed(intlDown);
    progress.value = 78;

    phase.value = 'intl-up';
    liveMbps.value = 0;
    const intlUp = await measureUpload((mbps) => {
      setLiveSpeed(mbps);
      intl.value = { ...intl.value, uploadMbps: mbps };
    });
    intl.value = { ...intl.value, uploadMbps: intlUp };
    setLiveSpeed(intlUp);
    progress.value = 100;

    phase.value = 'done';
    liveMbps.value = intlDown;
  } catch (e) {
    phase.value = 'error';
    errorMsg.value = e instanceof Error ? e.message : String(e);
    logger.error('speed-test', '测速失败', e);
  } finally {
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
          <path
            class="arc-bg"
            d="M20 100 A80 80 0 0 1 180 100"
            fill="none"
            stroke-width="12"
            stroke-linecap="round"
          />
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
      <p class="status">{{ statusText }}</p>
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

<style scoped>
.speed-test {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 16px 16px;
  overflow: auto;
  background:
    radial-gradient(120% 70% at 50% -20%, color-mix(in srgb, var(--color-accent) 16%, transparent), transparent 55%),
    var(--color-bg-primary);
}

.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.meter {
  position: relative;
  width: min(280px, 100%);
  height: 132px;
}
.meter.active .arc-fg {
  filter: drop-shadow(0 0 8px color-mix(in srgb, var(--color-accent) 50%, transparent));
}
.meter-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.arc-bg {
  stroke: var(--color-bg-tertiary);
}
.arc-fg {
  stroke: var(--color-accent);
  stroke-dasharray: 251.2;
  stroke-dashoffset: 251.2;
  transition: stroke-dashoffset 0.25s ease;
}
.meter-readout {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1;
}
.num {
  font-size: 42px;
  font-weight: 700;
  font-family: var(--font-mono);
  letter-spacing: -0.04em;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.unit {
  margin-top: 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-text-tertiary);
}
.status {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.board {
  display: grid;
  grid-template-columns: 1fr 1.15fr;
  gap: 10px;
}
.panel {
  border-radius: 14px;
  padding: 12px;
  border: 1px solid var(--color-border-light);
  background: color-mix(in srgb, var(--color-bg-secondary) 92%, transparent);
}
.panel.intl {
  background:
    linear-gradient(160deg, color-mix(in srgb, #3b82f6 9%, transparent), transparent 50%),
    color-mix(in srgb, var(--color-bg-secondary) 92%, transparent);
}
.panel header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  color: var(--color-text-primary);
}
.panel header strong {
  font-size: 13px;
  font-weight: 650;
}
.panel header span {
  margin-left: auto;
  font-size: 10px;
  color: var(--color-text-tertiary);
  letter-spacing: 0.04em;
}
.stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.stats.triple {
  grid-template-columns: repeat(3, 1fr);
}
.stat {
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: auto auto;
  column-gap: 6px;
  row-gap: 2px;
  padding: 8px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--color-bg-primary) 75%, transparent);
  transition: box-shadow 0.2s, border-color 0.2s;
  border: 1px solid transparent;
}
.stat.pulse {
  border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-accent) 18%, transparent);
}
.stat svg { grid-row: 1 / span 2; align-self: center; }
.c-ping { color: #0ea5e9; }
.c-down { color: #22c55e; }
.c-up { color: #f59e0b; }
.stat em {
  font-style: normal;
  font-size: 10px;
  color: var(--color-text-tertiary);
}
.stat b {
  font-size: 13px;
  font-weight: 700;
  font-family: var(--font-mono);
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

.actions {
  margin-top: auto;
  display: flex;
  justify-content: center;
  gap: 8px;
}
.go {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 148px;
  height: 40px;
  padding: 0 20px;
  border: none;
  border-radius: 999px;
  background: var(--color-accent);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.go:disabled { opacity: 0.55; cursor: not-allowed; }
.reset {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.reset:disabled { opacity: 0.45; cursor: not-allowed; }

@media (max-width: 560px) {
  .board { grid-template-columns: 1fr; }
  .stats.triple { grid-template-columns: 1fr 1fr 1fr; }
}
</style>
