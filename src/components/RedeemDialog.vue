<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { api, errorMessage } from '@/api/http';
import type { Order } from '@/api/types';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const props = defineProps<{
  open: boolean;
  order: Order | null;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'done', order: Order): void;
}>();

const app = useAppStore();
const orders = useOrdersStore();

const sessionText = ref('');
const parsing = ref(false);
const parsedAccount = ref('');
const parseError = ref('');
const submitting = ref(false);
const submitError = ref('');
let parseTimer: number | undefined;

const open = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

watch(() => props.open, value => {
  if (value) {
    sessionText.value = '';
    parsedAccount.value = '';
    parseError.value = '';
    submitError.value = '';
    parsing.value = false;
    submitting.value = false;
  } else if (parseTimer) {
    window.clearTimeout(parseTimer);
    parsing.value = false;
  }
});

watch(sessionText, value => {
  parsedAccount.value = '';
  parseError.value = '';
  submitError.value = '';
  if (parseTimer) window.clearTimeout(parseTimer);
  const text = value.trim();
  if (!text) {
    parsing.value = false;
    return;
  }
  parsing.value = true;
  parseTimer = window.setTimeout(async () => {
    try {
      const res = await api<{ account: string }>('/api/session/parse', { method: 'POST', body: { session: text } });
      if (sessionText.value.trim() === text) parsedAccount.value = res.account;
    } catch (err) {
      if (sessionText.value.trim() === text) parseError.value = errorMessage(err, 'Session 无法识别');
    } finally {
      if (sessionText.value.trim() === text) parsing.value = false;
    }
  }, 420);
});

onBeforeUnmount(() => {
  if (parseTimer) window.clearTimeout(parseTimer);
});

function switchAccount() {
  sessionText.value = '';
  parsedAccount.value = '';
  parseError.value = '';
}

async function submit() {
  const order = props.order;
  if (!order || submitting.value) return;
  const text = sessionText.value.trim();
  submitError.value = '';
  if (!text) {
    parseError.value = '请粘贴 Session 后再提交';
    return;
  }
  if (parsing.value) return;
  if (!parsedAccount.value) {
    parseError.value = parseError.value || 'Session 无法识别，请检查后重试';
    return;
  }
  submitting.value = true;
  try {
    const updated = await orders.redeemOrder(order.id, text);
    emit('done', updated);
    open.value = false;
  } catch (err) {
    submitError.value = errorMessage(err, '提交失败，请稍后重试');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BaseDialog
    v-model:open="open"
    title="提交 Session 完成兑换"
    :subtitle="app.isDemo ? '支付已完成，粘贴 Session 后系统将自动为你充值' : '支付已完成，提交 Session 后将为你完成充值'"
    :width="540"
    :closable="!submitting"
    :close-on-backdrop="!submitting"
  >
    <div v-if="order" class="order-brief">
      <span class="brief-icon"><AppIcon name="card" :size="18" /></span>
      <div class="brief-main">
        <strong>{{ order.productTitle }}</strong>
        <span>{{ order.skuName }} · 订单号 {{ order.orderNo }}</span>
      </div>
      <span class="brief-amount">¥{{ order.total.toFixed(2) }}</span>
    </div>

    <template v-if="parsedAccount">
      <div class="account-box">
        <span class="account-ok"><AppIcon name="check" :size="16" /></span>
        <div class="account-info">
          <small>已识别充值账户</small>
          <strong>{{ parsedAccount }}</strong>
        </div>
        <button type="button" class="link account-switch" :disabled="submitting" @click="switchAccount">切换</button>
      </div>
    </template>
    <template v-else>
      <label class="field-label" for="redeem-session">粘贴 Session</label>
      <textarea
        id="redeem-session"
        v-model="sessionText"
        class="textarea session-input"
        rows="5"
        spellcheck="false"
        :placeholder="app.isDemo
          ? '粘贴完整 Session 文本。演示输入示例：demo-session:you@example.com，或含 &quot;email&quot; 字段的 JSON'
          : '粘贴完整的 ChatGPT Session JSON（chatgpt.com/api/auth/session 的返回内容，需包含账号邮箱与 accessToken）'"
        :disabled="submitting"
      />
      <p v-if="parsing" class="parse-hint">正在识别 Session…</p>
      <p v-else-if="parseError" class="field-error" role="alert">{{ parseError }}</p>
    </template>

    <p class="safe-tip">
      <AppIcon name="shield" :size="14" />
      <span v-if="app.isDemo">仅需 Session，不需要账号密码或邮箱验证码。演示模式不会真正使用 Session，仅从文本中识别账号邮箱用于展示。</span>
      <span v-else>仅需 Session，不需要账号密码或邮箱验证码。Session 会加密保存并仅用于为你的账号完成本次充值，建议充值完成后在 GPT 设置中退出所有设备并重新登录。</span>
    </p>

    <div v-if="submitError" class="submit-error" role="alert">
      <AppIcon name="info" :size="16" />
      <span>{{ submitError }}</span>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="open = false">稍后再说</button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="submitting || parsing || !parsedAccount"
        @click="submit"
      >{{ submitting ? '提交中…' : '提交并开始充值' }}</button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.order-brief {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card-2);
}

.brief-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: var(--purple-soft);
  color: var(--indigo);
}

.brief-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.brief-main strong {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.brief-main span { font-size: 12px; color: var(--muted); }

.brief-amount {
  flex: none;
  font-size: 15px;
  font-weight: 800;
  color: var(--ink);
}

.field-label {
  display: block;
  margin: 14px 0 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
}

.session-input {
  min-height: 108px;
  font-size: 13px;
  line-height: 1.55;
}

.parse-hint {
  margin-top: 7px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.account-box {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  padding: 11px 12px;
  border: 1px solid color-mix(in srgb, var(--success) 35%, var(--line));
  border-radius: 13px;
  background: var(--teal-soft);
}

.account-ok {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--success);
  color: #fff;
}

.account-info { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.35; }
.account-info small { font-size: 11.5px; color: var(--teal-text); }

.account-info strong {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
  word-break: break-all;
}

.account-switch {
  flex: none;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 13px;
}

.safe-tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line-soft);
  background: var(--card-2);
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--muted);
}

.safe-tip :deep(svg) { flex: none; margin-top: 2px; color: var(--success); }

.submit-error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--rose-soft);
  color: var(--danger);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.55;
}

.submit-error :deep(svg) { flex: none; margin-top: 2px; }
</style>
