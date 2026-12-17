<script setup lang="ts">
import { useUiStore } from '@/stores/ui';
import AppIcon from './AppIcon.vue';

const ui = useUiStore();

const iconFor = (tone: 'info' | 'success' | 'error') => (tone === 'success' ? 'check' : 'info');
</script>

<template>
  <Teleport to="body">
    <div class="toast-host" aria-live="polite">
      <TransitionGroup name="toast">
        <button
          v-for="t in ui.toasts"
          :key="t.id"
          type="button"
          class="toast"
          :class="`toast--${t.tone}`"
          role="status"
          @click="ui.dismissToast(t.id)"
        >
          <AppIcon :name="iconFor(t.tone)" :size="16" />
          <span>{{ t.text }}</span>
        </button>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-host {
  position: fixed;
  top: 20px;
  left: 50%;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100vw - 32px);
  transform: translateX(-50%);
  pointer-events: none;
}

.toast {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 10px 16px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  text-align: left;
  box-shadow: var(--shadow-float);
  pointer-events: auto;
}

.toast span { min-width: 0; }
.toast--info :deep(svg) { color: var(--indigo); }
.toast--success { border-color: color-mix(in srgb, var(--success) 40%, var(--line)); }
.toast--success :deep(svg) { color: var(--success); }
.toast--error { border-color: color-mix(in srgb, var(--danger) 45%, var(--line)); }
.toast--error :deep(svg) { color: var(--danger); }

.toast-enter-active,
.toast-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.toast-enter-from,
.toast-leave-to { opacity: 0; transform: translateY(-8px); }
</style>
