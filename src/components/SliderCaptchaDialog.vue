<script setup lang="ts">
import BaseDialog from './BaseDialog.vue';
import SliderCaptcha from './SliderCaptcha.vue';

withDefaults(defineProps<{
  open: boolean;
  email?: string;
  loading?: boolean;
}>(), {
  email: '',
  loading: false,
});

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'verified', ticket: string): void;
}>();
</script>

<template>
  <BaseDialog
    :open="open"
    :width="420"
    title="滑块安全验证"
    subtitle="为防止验证码被恶意刷取，发送验证码前请先完成滑块验证"
    :closable="!loading"
    :close-on-backdrop="!loading"
    @update:open="emit('update:open', $event)"
  >
    <p class="captcha-lead">
      即将向 <strong>{{ email }}</strong> 发送 6 位验证码。请按住滑块拖动到虚线框内，验证通过后会自动发送。
    </p>
    <SliderCaptcha v-if="open" @verified="emit('verified', $event)" />
    <p v-if="loading" class="captcha-sending" role="status">安全验证通过，正在发送验证码…</p>
  </BaseDialog>
</template>

<style scoped>
.captcha-lead {
  margin-bottom: 14px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--muted);
  word-break: break-all;
}

.captcha-lead strong { color: var(--ink); font-weight: 700; }

.captcha-sending {
  margin-top: 10px;
  font-size: 13px;
  font-weight: 600;
  color: var(--indigo);
  text-align: center;
}
</style>
