<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { useUiStore } from '@/stores/ui';
import { copyText } from '@/utils/format';
import AppIcon from './AppIcon.vue';

const ui = useUiStore();
const route = useRoute();
const open = ref(false);

function close() {
  open.value = false;
}

function onFavorite() {
  const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  ui.toast(`按 ${isMac ? '⌘ + D' : 'Ctrl + D'} 可将本站加入浏览器收藏夹`, 'info', 3200);
  close();
}

async function onShare() {
  const url = window.location.href;
  const ok = await copyText(url);
  close();
  if (ok) {
    ui.toast('分享已复制', 'success');
  } else {
    ui.openShareManual(url, '复制分享内容');
  }
}

function onService() {
  close();
  ui.openCustomerService();
}

function onTop() {
  close();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function onCopyRoute() {
  const url = `${window.location.origin}${route.fullPath}`;
  const ok = await copyText(url);
  ui.toast(ok ? '当前页面链接已复制' : '复制失败，请手动复制地址栏链接', ok ? 'success' : 'error');
  close();
}
</script>

<template>
  <aside class="quick-rail" :class="{ 'is-open': open }" aria-label="快捷操作">
    <Transition name="rail">
      <div v-if="open" class="rail-panel">
        <button type="button" class="rail-item" title="收藏本站" @click="onFavorite">
          <AppIcon name="bookmark" :size="18" />
          <span>收藏</span>
        </button>
        <button type="button" class="rail-item" title="分享本站" @click="onShare">
          <AppIcon name="share" :size="18" />
          <span>分享</span>
        </button>
        <button type="button" class="rail-item" title="复制当前页面" @click="onCopyRoute">
          <AppIcon name="copy" :size="18" />
          <span>本页</span>
        </button>
        <button type="button" class="rail-item" title="专属客服" @click="onService">
          <AppIcon name="headset" :size="18" />
          <span>客服</span>
        </button>
        <button type="button" class="rail-item" title="返回顶部" @click="onTop">
          <AppIcon name="arrow-up" :size="18" />
          <span>顶部</span>
        </button>
      </div>
    </Transition>

    <button
      type="button"
      class="rail-toggle"
      :aria-expanded="open"
      :aria-label="open ? '收起快捷栏' : '展开快捷栏'"
      @click="open = !open"
    >
      <AppIcon :name="open ? 'chevron-down' : 'chevron-up'" :size="18" />
      <span class="rail-toggle-text">{{ open ? '收起' : '快捷' }}</span>
    </button>
  </aside>
</template>

<style scoped>
.quick-rail {
  position: fixed;
  right: 22px;
  bottom: 26px;
  z-index: 45;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.rail-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--card);
  box-shadow: var(--shadow-float);
}

.rail-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 48px;
  height: 48px;
  padding: 0;
  border: none;
  border-radius: 12px;
  background: var(--card-2);
  color: var(--ink-2);
  font-size: 11px;
  font-weight: 600;
  transition: background 0.2s, color 0.2s;
}

.rail-item:hover {
  background: var(--purple-soft);
  color: var(--indigo);
}

.rail-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 42px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--indigo);
  font-size: 13px;
  font-weight: 700;
  box-shadow: var(--shadow-float);
  transition: transform 0.2s, border-color 0.2s;
}

.rail-toggle:hover {
  transform: translateY(-2px);
  border-color: var(--indigo);
}

.rail-enter-active,
.rail-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.rail-enter-from,
.rail-leave-to { opacity: 0; transform: translateY(10px) scale(0.96); }

@media (max-width: 767px) {
  .quick-rail { right: 12px; bottom: calc(74px + env(safe-area-inset-bottom, 0px)); }
  .rail-item { width: 44px; height: 44px; }
  .rail-toggle { height: 38px; padding: 0 12px; font-size: 12px; }
}
</style>
