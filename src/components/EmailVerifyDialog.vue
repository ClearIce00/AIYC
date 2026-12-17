<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { errorMessage } from '@/api/http';
import type { VerifyResult } from '@/api/types';
import { useCountdown } from '@/composables/useCountdown';
import { useUserStore } from '@/stores/user';
import { fmtDuration } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';
import SliderCaptcha from './SliderCaptcha.vue';

const props = withDefaults(defineProps<{
  open: boolean;
  email: string;
  purpose?: 'login' | 'checkout';
  devCode?: string;
  cooldown?: number;
  expiresIn?: number;
}>(), {
  purpose: 'login',
  devCode: '',
  cooldown: 60,
  expiresIn: 600,
});

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'verified', result: VerifyResult): void;
}>();

const user = useUserStore();
const digits = ref<string[]>(['', '', '', '', '', '']);
const inputs = ref<HTMLInputElement[]>([]);
const error = ref('');
const info = ref('');
const verifying = ref(false);
const resending = ref(false);
const captchaOpen = ref(false);
const localDevCode = ref(props.devCode);

const resendCd = useCountdown();
const expireCd = useCountdown();

function setInputRef(el: Element | null, index: number) {
  if (el) inputs.value[index] = el as HTMLInputElement;
}

function focusAt(index: number) {
  const target = inputs.value[Math.max(0, Math.min(5, index))];
  target?.focus();
  target?.select();
}

function resetState() {
  digits.value = ['', '', '', '', '', ''];
  error.value = '';
  info.value = '';
  verifying.value = false;
  resending.value = false;
  captchaOpen.value = false;
}

function beginTimers() {
  resendCd.start(props.cooldown);
  expireCd.start(props.expiresIn);
  nextTick(() => window.setTimeout(() => focusAt(0), 80));
}

watch(() => props.devCode, value => {
  localDevCode.value = value;
});

watch(() => props.open, value => {
  if (value) {
    resetState();
    localDevCode.value = props.devCode || localDevCode.value;
    beginTimers();
  } else {
    resendCd.stop();
    expireCd.stop();
    captchaOpen.value = false;
  }
});

function applyDigits(raw: string, startIndex: number) {
  const chars = raw.replace(/\D/g, '').slice(0, 6 - startIndex).split('');
  if (!chars.length) return;
  const next = [...digits.value];
  chars.forEach((ch, offset) => { next[startIndex + offset] = ch; });
  digits.value = next;
  if (next.every(d => d !== '')) {
    submit();
    return;
  }
  const focusIndex = Math.min(5, startIndex + chars.length);
  nextTick(() => focusAt(focusIndex));
}

function onInput(event: Event, index: number) {
  const el = event.target as HTMLInputElement;
  const raw = el.value;
  el.value = '';
  error.value = '';
  if (raw.length > 1) {
    applyDigits(raw, index);
    return;
  }
  const digit = raw.replace(/\D/g, '');
  const next = [...digits.value];
  next[index] = digit;
  digits.value = next;
  if (digit) {
    if (next.every(d => d !== '')) submit();
    else focusAt(index + 1);
  }
}

function onKeydown(event: KeyboardEvent, index: number) {
  if (event.key === 'Backspace') {
    event.preventDefault();
    const next = [...digits.value];
    if (next[index]) {
      next[index] = '';
      digits.value = next;
    } else if (index > 0) {
      next[index - 1] = '';
      digits.value = next;
      focusAt(index - 1);
    }
    return;
  }
  if (event.key === 'ArrowLeft' && index > 0) {
    event.preventDefault();
    focusAt(index - 1);
  } else if (event.key === 'ArrowRight' && index < 5) {
    event.preventDefault();
    focusAt(index + 1);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    submit();
  }
}

function onPaste(event: ClipboardEvent, index: number) {
  event.preventDefault();
  const text = event.clipboardData?.getData('text') || '';
  const clean = text.replace(/\D/g, '');
  if (!clean) return;
  if (clean.length >= 6) {
    digits.value = clean.slice(0, 6).split('');
    error.value = '';
    submit();
    return;
  }
  applyDigits(clean, index);
}

async function submit() {
  if (verifying.value) return;
  const code = digits.value.join('');
  if (!/^\d{6}$/.test(code)) {
    error.value = '请输入完整的 6 位数字验证码';
    return;
  }
  verifying.value = true;
  error.value = '';
  info.value = '';
  try {
    const res = await user.verify(props.email, code, props.purpose);
    emit('verified', res);
    emit('update:open', false);
  } catch (err) {
    error.value = errorMessage(err, '验证失败，请稍后重试');
    digits.value = ['', '', '', '', '', ''];
    nextTick(() => focusAt(0));
  } finally {
    verifying.value = false;
  }
}

function fillDevCode() {
  if (!localDevCode.value) return;
  digits.value = localDevCode.value.slice(0, 6).split('');
  error.value = '';
  submit();
}

function resend() {
  if (resending.value || resendCd.remaining.value > 0 || captchaOpen.value) return;
  error.value = '';
  info.value = '';
  captchaOpen.value = true;
}

async function onResendCaptcha(ticket: string) {
  if (resending.value) return;
  resending.value = true;
  error.value = '';
  info.value = '';
  try {
    const res = await user.sendCode(props.email, props.purpose, ticket);
    localDevCode.value = res.devCode || '';
    digits.value = ['', '', '', '', '', ''];
    captchaOpen.value = false;
    info.value = `验证码已重新发送至 ${res.email}`;
    resendCd.start(res.cooldown);
    expireCd.start(res.expiresIn);
    nextTick(() => focusAt(0));
  } catch (err) {
    captchaOpen.value = false;
    error.value = errorMessage(err, '验证码发送失败，请稍后重试');
  } finally {
    resending.value = false;
  }
}

function onOpenChange(value: boolean) {
  emit('update:open', value);
}
</script>

<template>
  <BaseDialog
    :open="open"
    :width="480"
    :title="purpose === 'login' ? '邮箱验证码' : '认证通知邮箱'"
    :closable="!verifying"
    :close-on-backdrop="!verifying"
    @update:open="onOpenChange"
  >
    <p class="verify-lead">
      验证码已发送至 <strong>{{ email }}</strong>，请在
      <span :class="{ danger: expireCd.remaining.value <= 60 && expireCd.remaining.value > 0 }">{{ fmtDuration(expireCd.remaining.value) }}</span>
      内输入 6 位数字验证码。
    </p>

    <div class="code-row">
      <input
        v-for="(digit, index) in digits"
        :key="index"
        :ref="el => setInputRef(el as Element | null, index)"
        class="code-cell"
        :class="{ 'is-filled': !!digit, 'is-error': !!error }"
        :value="digit"
        type="text"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="1"
        :aria-label="`验证码第 ${index + 1} 位`"
        :disabled="verifying"
        @input="onInput($event, index)"
        @keydown="onKeydown($event, index)"
        @paste="onPaste($event, index)"
        @focus="($event.target as HTMLInputElement).select()"
      >
    </div>

    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
    <p v-else-if="info" class="verify-info success" role="status">{{ info }}</p>

    <div class="verify-actions">
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        :disabled="resendCd.remaining.value > 0 || resending || captchaOpen"
        @click="resend"
      >
        {{ captchaOpen ? '请先完成滑块验证' : resending ? '发送中…' : resendCd.remaining.value > 0 ? `重新发送（${resendCd.remaining.value}s）` : '重新发送验证码' }}
      </button>
      <button type="button" class="btn btn-primary btn-sm" :disabled="verifying" @click="submit">
        {{ verifying ? '验证中…' : '验证并继续' }}
      </button>
    </div>

    <div v-if="captchaOpen" class="resend-captcha">
      <SliderCaptcha @verified="onResendCaptcha" />
      <div class="resend-captcha-foot">
        <small>重新发送验证码前需完成滑块安全验证</small>
        <button type="button" class="link" :disabled="resending" @click="captchaOpen = false">取消</button>
      </div>
    </div>
    <p v-if="resending" class="verify-info" role="status">安全验证通过，正在发送验证码…</p>

    <div v-if="localDevCode" class="dev-code">
      <span class="dev-code-tag">演示模式</span>
      <span class="dev-code-text">未接入真实邮件，本次验证码：<strong>{{ localDevCode }}</strong></span>
      <button type="button" class="link dev-code-btn" :disabled="verifying" @click="fillDevCode">一键填入</button>
    </div>
  </BaseDialog>
</template>

<style scoped>
.verify-lead {
  font-size: 14px;
  line-height: 1.7;
  color: var(--muted);
}

.verify-lead strong { color: var(--ink); font-weight: 700; }

.code-row {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 10px;
  margin-top: 18px;
}

.code-cell {
  width: 100%;
  height: 56px;
  padding: 0;
  border: 1.5px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  color: var(--ink);
  font-size: 24px;
  font-weight: 700;
  text-align: center;
  caret-color: var(--indigo);
  transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
}

.code-cell:focus {
  outline: none;
  border-color: var(--indigo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--indigo) 16%, transparent);
}

.code-cell.is-filled {
  border-color: color-mix(in srgb, var(--indigo) 55%, var(--line));
  background: var(--purple-soft);
}

.code-cell.is-error { border-color: var(--danger); }
.code-cell:disabled { opacity: 0.7; }

.verify-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 18px;
}

.verify-info { margin-top: 8px; font-size: 13px; font-weight: 500; }

.resend-captcha {
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card-2);
}

.resend-captcha-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--muted);
}

.resend-captcha-foot .link {
  padding: 0;
  border: none;
  background: transparent;
  font-size: 12.5px;
  color: var(--indigo);
}

.dev-code {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
  padding: 10px 12px;
  border: 1px dashed color-mix(in srgb, var(--amber-text) 45%, var(--line));
  border-radius: 12px;
  background: var(--amber-soft);
  font-size: 13px;
  color: var(--amber-text);
}

.dev-code-tag {
  padding: 1px 7px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--amber-text) 16%, transparent);
  font-size: 11px;
  font-weight: 700;
}

.dev-code-text { flex: 1; min-width: 160px; }

.dev-code-text strong {
  margin-left: 2px;
  font-size: 15px;
  letter-spacing: 0.12em;
  color: var(--ink);
}

.dev-code-btn {
  padding: 0;
  border: none;
  background: transparent;
  font-size: 13px;
  color: var(--indigo);
}

@media (max-width: 420px) {
  .code-row { gap: 6px; }
  .code-cell { height: 48px; font-size: 20px; border-radius: 10px; }
  .verify-actions { flex-direction: column-reverse; align-items: stretch; }
}
</style>
