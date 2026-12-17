<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useUiStore } from '@/stores/ui';
import { copyText } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const ui = useUiStore();
const copied = ref(false);

const open = computed({
  get: () => ui.shareOpen,
  set: (value: boolean) => { ui.shareOpen = value; },
});

watch(() => ui.shareOpen, value => {
  if (value) copied.value = false;
});

function selectAll(event: Event) {
  const el = event.target as HTMLTextAreaElement;
  el.select();
}

async function copy() {
  const ok = await copyText(ui.shareText);
  if (ok) {
    copied.value = true;
    ui.toast('已复制到剪贴板', 'success');
    ui.shareOpen = false;
  } else {
    ui.toast('复制失败，请长按文本手动复制', 'error');
  }
}
</script>

<template>
  <BaseDialog v-model:open="open" :title="ui.shareTitle" subtitle="浏览器未允许自动复制，请手动复制下方内容" :width="480">
    <textarea
      class="textarea share-area"
      readonly
      rows="4"
      :value="ui.shareText"
      aria-label="分享内容"
      @focus="selectAll"
      @click="selectAll"
    />
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="ui.shareOpen = false">关闭</button>
      <button type="button" class="btn btn-primary" @click="copy">
        <AppIcon name="copy" :size="16" />
        {{ copied ? '已复制' : '复制内容' }}
      </button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.share-area {
  min-height: 110px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-2);
  word-break: break-all;
}
</style>
