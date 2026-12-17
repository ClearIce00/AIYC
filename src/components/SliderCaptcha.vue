<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { fetchSliderChallenge, verifySliderChallenge } from '@/api/captcha';
import { errorMessage } from '@/api/http';
import type { SliderChallenge } from '@/api/types';
import AppIcon from './AppIcon.vue';

const HANDLE = 46;

const emit = defineEmits<{
  (e: 'verified', ticket: string): void;
}>();

const trackRef = ref<HTMLElement | null>(null);
const handleRef = ref<HTMLButtonElement | null>(null);
const challenge = ref<SliderChallenge | null>(null);
const trackWidth = ref(0);
const offset = ref(0);
const loading = ref(false);
const status = ref<'idle' | 'dragging' | 'verifying' | 'success' | 'error'>('idle');
const error = ref('');

let resizeObserver: ResizeObserver | null = null;
let activePointer: number | null = null;
let startX = 0;
let startOffset = 0;

const maxOffset = computed(() => Math.max(0, trackWidth.value - HANDLE));
const percent = computed(() => (maxOffset.value > 0 ? (offset.value / maxOffset.value) * 100 : 0));
const slotLeft = computed(() => ((challenge.value?.targetPercent ?? 0) / 100) * maxOffset.value);

const hintText = computed(() => {
  if (status.value === 'success') return '安全验证通过';
  if (status.value === 'verifying') return '正在校验滑块位置…';
  if (status.value === 'error') return error.value || '滑块未对齐，请重试';
  if (loading.value) return '正在加载安全验证…';
  return '按住滑块拖动到虚线框内完成验证';
});

const handleIcon = computed(() => {
  if (status.value === 'success') return 'check';
  if (status.value === 'verifying') return 'clock';
  return 'arrow-right';
});

function measure() {
  trackWidth.value = trackRef.value?.clientWidth || 0;
}

async function loadChallenge(keepError = false) {
  loading.value = true;
  if (!keepError) error.value = '';
  try {
    challenge.value = await fetchSliderChallenge();
    if (status.value !== 'success') status.value = error.value ? 'error' : 'idle';
  } catch (err) {
    error.value = errorMessage(err, '安全验证加载失败，请点击“换一张”重试');
    status.value = 'error';
  } finally {
    loading.value = false;
  }
}

function reload() {
  if (loading.value || status.value === 'verifying' || status.value === 'success') return;
  offset.value = 0;
  error.value = '';
  status.value = 'idle';
  void loadChallenge();
}

function onPointerDown(event: PointerEvent) {
  if (loading.value || status.value === 'verifying' || status.value === 'success' || !challenge.value) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  activePointer = event.pointerId;
  startX = event.clientX;
  startOffset = offset.value;
  error.value = '';
  status.value = 'dragging';
  try {
    handleRef.value?.setPointerCapture(event.pointerId);
  } catch {
    /* 部分环境不支持指针捕获，忽略即可 */
  }
  event.preventDefault();
}

function onPointerMove(event: PointerEvent) {
  if (activePointer === null || event.pointerId !== activePointer) return;
  const next = startOffset + (event.clientX - startX);
  offset.value = Math.max(0, Math.min(maxOffset.value, next));
  event.preventDefault();
}

function releasePointer(event: PointerEvent) {
  if (activePointer !== null && event.pointerId === activePointer) {
    try {
      handleRef.value?.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    activePointer = null;
  }
}

function onPointerUp(event: PointerEvent) {
  if (activePointer === null || event.pointerId !== activePointer) return;
  releasePointer(event);
  if (status.value !== 'dragging') return;
  if (offset.value <= 2) {
    offset.value = 0;
    status.value = 'idle';
    return;
  }
  void submit();
}

function onPointerCancel(event: PointerEvent) {
  if (activePointer === null || event.pointerId !== activePointer) return;
  releasePointer(event);
  if (status.value === 'dragging') {
    offset.value = 0;
    status.value = 'idle';
  }
}

async function submit() {
  const current = challenge.value;
  if (!current || status.value === 'verifying' || status.value === 'success') return;
  status.value = 'verifying';
  error.value = '';
  try {
    const res = await verifySliderChallenge(current.id, Number(percent.value.toFixed(1)));
    offset.value = (current.targetPercent / 100) * maxOffset.value;
    status.value = 'success';
    emit('verified', res.ticket);
  } catch (err) {
    error.value = errorMessage(err, '滑块未对齐，请重试');
    status.value = 'error';
    offset.value = 0;
    await loadChallenge(true);
  }
}

function nudge(next: number) {
  if (loading.value || status.value === 'verifying' || status.value === 'success' || !challenge.value) return;
  error.value = '';
  status.value = 'dragging';
  offset.value = Math.max(0, Math.min(maxOffset.value, next));
}

function onKeydown(event: KeyboardEvent) {
  const step = Math.max(4, Math.round(maxOffset.value * 0.03));
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    event.preventDefault();
    nudge(offset.value + step);
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
    event.preventDefault();
    nudge(offset.value - step);
  } else if (event.key === 'Home') {
    event.preventDefault();
    nudge(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    nudge(maxOffset.value);
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (offset.value > 2 && status.value !== 'verifying' && status.value !== 'success') void submit();
  }
}

watch(maxOffset, value => {
  if (offset.value > value) offset.value = value;
});

onMounted(() => {
  measure();
  if (typeof ResizeObserver !== 'undefined' && trackRef.value) {
    resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(trackRef.value);
  }
  void loadChallenge();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<template>
  <div class="slider-captcha" :class="`is-${status}`" :data-status="status" :data-target="challenge?.targetPercent ?? ''">
    <div class="slider-head">
      <span class="slider-title"><AppIcon name="shield" :size="15" /> 滑块安全验证</span>
      <button
        type="button"
        class="slider-refresh"
        :disabled="loading || status === 'verifying' || status === 'success'"
        @click="reload"
      >
        <AppIcon name="refresh" :size="13" />
        换一张
      </button>
    </div>

    <div
      ref="trackRef"
      class="slider-track"
      :style="{ '--handle-w': `${HANDLE}px` }"
    >
      <div class="slider-fill" :style="{ width: `${offset + HANDLE}px` }" />
      <div
        v-if="challenge"
        class="slider-slot"
        :style="{ left: `${slotLeft}px` }"
        aria-hidden="true"
      >
        <AppIcon name="shield" :size="17" />
      </div>
      <button
        ref="handleRef"
        type="button"
        class="slider-handle"
        :style="{ transform: `translateX(${offset}px)` }"
        role="slider"
        aria-label="拖动滑块完成安全验证"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuenow="Math.round(percent)"
        :disabled="loading || status === 'verifying' || status === 'success'"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @keydown="onKeydown"
      >
        <AppIcon :name="handleIcon" :size="18" />
      </button>
    </div>

    <p
      class="slider-hint"
      :class="{ 'is-error': status === 'error', 'is-success': status === 'success' }"
      role="status"
    >
      {{ hintText }}
    </p>
  </div>
</template>

<style scoped>
.slider-captcha {
  user-select: none;
  -webkit-user-select: none;
}

.slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.slider-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
}

.slider-title :deep(svg) { color: var(--indigo); }

.slider-refresh {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--indigo);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s, opacity 0.2s;
}

.slider-refresh:hover:not(:disabled) { background: var(--purple-soft); }
.slider-refresh:disabled { opacity: 0.5; cursor: not-allowed; }

.slider-track {
  position: relative;
  height: 50px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: color-mix(in srgb, var(--indigo) 6%, var(--card-2));
  overflow: hidden;
}

.slider-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: 13px;
  background: color-mix(in srgb, var(--indigo) 15%, transparent);
  transition: width 0.18s ease;
  pointer-events: none;
}

.slider-slot {
  position: absolute;
  top: 0;
  bottom: 0;
  width: var(--handle-w, 46px);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px dashed color-mix(in srgb, var(--amber-text) 62%, transparent);
  border-radius: 13px;
  background: var(--amber-soft);
  color: var(--amber-text);
  transition: opacity 0.2s;
  pointer-events: none;
}

.slider-handle {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--handle-w, 46px);
  height: 100%;
  padding: 0;
  border: none;
  border-radius: 13px;
  background: var(--primary-gradient);
  color: #fff;
  box-shadow: 0 6px 14px rgba(79, 70, 229, 0.3);
  cursor: grab;
  touch-action: none;
  transition: transform 0.18s ease, background 0.25s ease, box-shadow 0.2s;
}

.slider-handle:focus-visible {
  outline: 2px solid var(--indigo);
  outline-offset: 2px;
}

.slider-handle:disabled { cursor: default; }

.slider-captcha.is-dragging .slider-handle {
  cursor: grabbing;
  transition: background 0.25s ease, box-shadow 0.2s;
}
.slider-captcha.is-dragging .slider-fill { transition: none; }
.slider-captcha.is-dragging .slider-slot { opacity: 0.75; }

.slider-captcha.is-verifying .slider-handle {
  background: linear-gradient(135deg, #6d6af0, #4f46e5);
  cursor: progress;
}

.slider-captcha.is-success .slider-handle {
  background: linear-gradient(135deg, #18a673, #3ad29a);
  box-shadow: 0 6px 14px rgba(24, 166, 115, 0.32);
}

.slider-captcha.is-success .slider-fill { background: color-mix(in srgb, var(--success) 16%, transparent); }
.slider-captcha.is-success .slider-slot { opacity: 0; }

.slider-captcha.is-error .slider-track { border-color: color-mix(in srgb, var(--danger) 55%, var(--line)); }

.slider-hint {
  min-height: 1.4em;
  margin-top: 8px;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--muted);
}

.slider-hint.is-error { color: var(--danger); font-weight: 600; }
.slider-hint.is-success { color: var(--success); font-weight: 600; }

/* 拖拽/成功位移不加过渡，避免跟手延迟（仅键盘操作使用过渡） */
.slider-captcha.is-dragging .slider-handle,
.slider-captcha.is-success .slider-handle {
  transition: background 0.25s ease, box-shadow 0.2s;
}
</style>
