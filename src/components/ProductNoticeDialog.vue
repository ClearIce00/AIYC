<script setup lang="ts">
import { computed, watch } from 'vue';
import { useCountdown } from '@/composables/useCountdown';
import BaseDialog from './BaseDialog.vue';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

const { remaining, start, stop } = useCountdown();
const ready = computed(() => remaining.value <= 0);

const open = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

watch(() => props.open, value => {
  if (value) start(3);
  else stop();
}, { immediate: true });

function close() {
  if (!ready.value) return;
  open.value = false;
}
</script>

<template>
  <BaseDialog
    :open="open"
    :closable="ready"
    :close-on-backdrop="ready"
    title="充值前温馨提示"
    :width="520"
  >
    <div class="notice-intro">
      <p>近期，小部分使用 <strong class="hl-red">QQ 邮箱或 163 邮箱新注册的 ChatGPT 账号</strong> 容易出现限流。（出现机率 约5%左右）</p>
      <p><strong class="hl-blue">建议优先使用 Gmail（谷歌邮箱）注册 ChatGPT 账号，再进行订阅充值。</strong></p>
      <p>如已使用 QQ 邮箱或 163 邮箱注册了 ChatGPT 账号，建议先静置几天，确认使用正常后再订阅充值。</p>
    </div>

    <hr class="notice-divider">

    <div class="notice-section">
      <h4>一、关于订阅质保</h4>
      <p>本站提供 <strong class="hl-blue">30 天订阅质保</strong>，自充值成功之日起计算。质保期内，如因充值渠道原因导致订阅提前失效，我们将按售后承诺核实处理。</p>
    </div>

    <div class="notice-section">
      <h4>二、关于账号封禁</h4>
      <p>每个人的使用方式、登录环境和操作习惯不同，本站无法干预账号的日常使用。因个人使用或平台风控导致的账号封禁、停用等情况，<strong class="hl-red">不在质保范围内</strong>。</p>
    </div>

    <div class="notice-section">
      <h4>三、关于使用体验</h4>
      <p>回答质量波动（俗称“降智”）、限流、响应缓慢或额度受限，可能与任务复杂度、平台负载、网络环境、多人共享 IP 等因素有关。订阅权益正常时，此类问题<strong class="hl-red">不在质保范围内</strong>。</p>
    </div>

    <template #footer>
      <button type="button" class="btn btn-primary btn-block" :disabled="!ready" @click="close">
        {{ ready ? '我已知悉，继续浏览' : `我已知悉，继续浏览（${remaining}s）` }}
      </button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.notice-intro p,
.notice-section p {
  font-size: 14px;
  line-height: 1.75;
  color: var(--ink-2);
}

.notice-intro p + p { margin-top: 8px; }

.hl-red { font-weight: 700; color: var(--danger); }
.hl-blue { font-weight: 700; color: var(--blue-text); }

.notice-divider {
  margin: 14px 0;
  border: none;
  border-top: 1px solid var(--line-soft);
}

.notice-section + .notice-section { margin-top: 12px; }

.notice-section h4 {
  margin-bottom: 4px;
  font-size: 14.5px;
  font-weight: 800;
  color: var(--ink);
}
</style>
