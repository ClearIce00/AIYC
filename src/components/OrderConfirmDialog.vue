<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { api, errorMessage } from '@/api/http';
import type { PreviewResult, Product, Sku } from '@/api/types';
import { useUserStore } from '@/stores/user';
import { fmtPrice, PAYMENT_LABEL } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const props = defineProps<{
  open: boolean;
  product: Product;
  sku: Sku;
  quantity: number;
  preview: PreviewResult | null;
  paymentMethod: 'alipay' | 'wechat';
  submitting: boolean;
  error: string;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'confirm', payload: { redeemMode: 'now' | 'later'; session?: string }): void;
}>();

const user = useUserStore();

const redeemMode = ref<'now' | 'later'>('now');
const sessionText = ref('');
const parsing = ref(false);
const parsedAccount = ref('');
const parseError = ref('');
let parseTimer: number | undefined;

const open = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

const canChooseMode = computed(() => props.product.kind === 'subscription' || props.product.kind === 'upgrade');
const requiresSessionForNow = computed(() => canChooseMode.value && props.sku.price > 0);
const needsSession = computed(() => requiresSessionForNow.value && redeemMode.value === 'now');

const subtotal = computed(() => props.preview?.subtotal ?? props.sku.price * props.quantity);
const couponDiscount = computed(() => props.preview?.couponDiscount ?? 0);
const benefitDiscount = computed(() => props.preview?.benefitDiscount ?? 0);
const discountTotal = computed(() => couponDiscount.value + benefitDiscount.value);
const payable = computed(() => props.preview?.total ?? 0);

const skuLabel = computed(() => (props.quantity > 1 ? `${props.sku.name} ×${props.quantity}` : props.sku.name));
const couponText = computed(() => (
  props.preview?.coupon
    ? `满${props.preview.coupon.threshold}减${props.preview.coupon.discount}元`
    : '未使用'
));
const redeemAccountText = computed(() => {
  if (!requiresSessionForNow.value) return '无需填写';
  if (redeemMode.value === 'later') return '稍后兑换';
  return parsedAccount.value || '待校验';
});
const canSubmit = computed(() => !props.submitting && !parsing.value && (!needsSession.value || !!parsedAccount.value));

const modeNote = computed(() => {
  if (requiresSessionForNow.value) return '';
  if (props.product.kind === 'benefit-card') return '权益卡无需填写 Session，支付成功后自动发放至账户。';
  if (props.product.kind === 'tool') return '该商品为免费自助服务，无需支付，提交后订单直接完成。';
  return '该商品无需填写 Session，支付成功后系统会自动处理。';
});

watch(() => props.open, value => {
  if (value) {
    redeemMode.value = 'now';
    sessionText.value = '';
    parsedAccount.value = '';
    parseError.value = '';
    parsing.value = false;
  } else if (parseTimer) {
    window.clearTimeout(parseTimer);
    parsing.value = false;
  }
});

watch(redeemMode, mode => {
  if (mode === 'later') parseError.value = '';
});

watch(sessionText, value => {
  parsedAccount.value = '';
  parseError.value = '';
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

function confirm() {
  if (!canSubmit.value) return;
  if (needsSession.value) {
    const text = sessionText.value.trim();
    if (!text) {
      parseError.value = '请粘贴 Session，或选择“稍后兑换”';
      return;
    }
    if (parsing.value) return;
    if (!parsedAccount.value) {
      parseError.value = parseError.value || 'Session 无法识别，请检查后重试，或选择“稍后兑换”';
      return;
    }
  }
  emit('confirm', {
    redeemMode: requiresSessionForNow.value ? redeemMode.value : 'later',
    session: needsSession.value ? sessionText.value.trim() : undefined,
  });
}
</script>

<template>
  <BaseDialog v-model:open="open" title="确认订单信息" :width="600" :closable="!submitting" :close-on-backdrop="!submitting">
    <!-- 订单信息卡片 -->
    <div class="order-info-card">
      <dl class="info-grid">
        <dt>商品</dt>
        <dd>{{ product.title }}</dd>
        <dt>规格</dt>
        <dd>{{ skuLabel }}</dd>

        <dt>通知邮箱</dt>
        <dd>{{ user.user?.email || '—' }}</dd>
        <dt>订单金额</dt>
        <dd>¥{{ fmtPrice(subtotal) }}</dd>

        <dt>优惠权益</dt>
        <dd>¥{{ fmtPrice(benefitDiscount) }}</dd>
        <dt>优惠券</dt>
        <dd>{{ couponText }}</dd>

        <dt>券优惠</dt>
        <dd>¥{{ fmtPrice(couponDiscount) }}</dd>
        <dt>优惠合计</dt>
        <dd>{{ discountTotal > 0 ? `- ¥${fmtPrice(discountTotal)}` : '¥0' }}</dd>

        <dt>应付金额</dt>
        <dd class="info-total">¥{{ fmtPrice(payable) }}</dd>
        <dt>兑换账号</dt>
        <dd class="info-account" :class="{ 'is-pending': needsSession && !parsedAccount }">{{ redeemAccountText }}</dd>

        <dt>付款方式</dt>
        <dd>{{ payable > 0 ? PAYMENT_LABEL[paymentMethod] : '无需支付' }}</dd>
      </dl>
    </div>

    <!-- Session 获取步骤 -->
    <div v-if="requiresSessionForNow" class="session-guide">
      <h4 class="guide-title">Session 获取步骤</h4>
      <p>
        第一步：浏览器登录
        <a class="session-link" href="https://chatgpt.com" target="_blank" rel="noopener noreferrer">https://chatgpt.com</a>
        （如果已登录，请忽略）
      </p>
      <p>
        第二步：浏览器打开
        <a class="session-link" href="https://chatgpt.com/api/auth/session" target="_blank" rel="noopener noreferrer">https://chatgpt.com/api/auth/session</a>，复制全部内容
      </p>
    </div>

    <!-- 兑换方式 -->
    <div v-if="requiresSessionForNow" class="mode-block">
      <h4 class="block-title">兑换方式</h4>
      <div class="mode-radios" role="radiogroup" aria-label="兑换方式">
        <button
          type="button"
          class="mode-card"
          :class="{ 'is-active': redeemMode === 'now' }"
          role="radio"
          :aria-checked="redeemMode === 'now'"
          @click="redeemMode = 'now'"
        >
          <span class="mode-radio" />
          <span>马上兑换</span>
        </button>
        <button
          type="button"
          class="mode-card"
          :class="{ 'is-active': redeemMode === 'later' }"
          role="radio"
          :aria-checked="redeemMode === 'later'"
          @click="redeemMode = 'later'"
        >
          <span class="mode-radio" />
          <span>稍后兑换</span>
        </button>
      </div>

      <template v-if="redeemMode === 'now'">
        <p class="mode-desc">粘贴完整 Session 后将自动识别充值账号；付款确认后将按此账号进入充值流程。</p>

        <template v-if="parsedAccount">
          <div class="account-box">
            <span class="account-ok"><AppIcon name="check" :size="16" /></span>
            <div class="account-info">
              <small>已识别充值账户</small>
              <strong>{{ parsedAccount }}</strong>
            </div>
            <button type="button" class="link account-switch" @click="switchAccount">切换</button>
          </div>
        </template>
        <template v-else>
          <textarea
            id="session-input"
            v-model="sessionText"
            class="textarea session-input"
            rows="4"
            spellcheck="false"
            placeholder="请粘贴完整 Session 信息"
            :disabled="submitting"
          />
          <p v-if="parsing" class="parse-hint">正在识别 Session…</p>
          <p v-else-if="parseError" class="field-error" role="alert">{{ parseError }}</p>
        </template>
        <p class="session-foot">Session 仅用于本次兑换，会加密保存；无需提供账号密码或验证码。</p>
      </template>

      <p v-else class="later-tip">
        <AppIcon name="info" :size="15" />
        <span>支付成功后订单会进入“待兑换”，你可以随时在“我的订单”中点击“去兑换”粘贴 Session 完成充值。</span>
      </p>
    </div>

    <p v-else class="mode-note">
      <AppIcon name="info" :size="15" />
      <span>{{ modeNote }}</span>
    </p>

    <div v-if="error" class="submit-error" role="alert">
      <AppIcon name="info" :size="16" />
      <span>{{ error }}</span>
    </div>

    <template #footer>
      <button type="button" class="btn btn-primary confirm-btn" :disabled="!canSubmit" @click="confirm">
        {{ submitting ? '提交中…' : payable > 0 ? '确定并去支付' : '确定并提交' }}
      </button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.order-info-card {
  padding: 18px 20px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--card);
}

.info-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: baseline;
  column-gap: 28px;
  row-gap: 12px;
  margin: 0;
}

.info-grid dt {
  font-size: 13px;
  font-weight: 500;
  color: var(--muted);
  white-space: nowrap;
}

.info-grid dd {
  min-width: 0;
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ink);
  text-align: right;
  overflow-wrap: anywhere;
}

.info-grid dd.info-total {
  font-size: 15px;
  font-weight: 800;
  color: var(--indigo);
}

.info-grid dd.is-pending {
  font-weight: 600;
  color: var(--ink-2);
}

.session-guide {
  margin-top: 14px;
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--card);
}

.guide-title {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.session-guide p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.session-link {
  color: var(--indigo);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}

.session-link:hover { opacity: 0.8; }

.mode-block { margin-top: 18px; }

.block-title {
  margin: 0 0 12px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.mode-radios {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 32px;
}

.mode-card {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink-2);
  transition: color 0.2s;
}

.mode-card:hover { color: var(--ink); }
.mode-card.is-active { color: var(--ink); }

.mode-radio {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 2px solid var(--line);
  border-radius: 50%;
  background: var(--card);
  transition: border-color 0.2s;
}

.mode-card.is-active .mode-radio { border-color: var(--indigo); }

.mode-card.is-active .mode-radio::after {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--indigo);
}

.mode-desc {
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--muted);
}

.session-input {
  min-height: 112px;
  margin-top: 10px;
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.6;
}

.parse-hint {
  margin-top: 7px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.session-foot {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--muted);
}

.account-box {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  padding: 10px 12px;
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
.account-info strong { font-size: 15px; font-weight: 700; color: var(--ink); word-break: break-all; }

.account-switch {
  flex: none;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 13px;
}

.later-tip,
.mode-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--card-2);
  border: 1px solid var(--line-soft);
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--muted);
}

.later-tip :deep(svg),
.mode-note :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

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

.confirm-btn {
  min-width: 132px;
  padding: 0 20px;
}

.confirm-btn:disabled {
  border: 1px solid var(--line-soft);
  background: var(--card-2);
  color: var(--muted);
  box-shadow: none;
  opacity: 1;
}

@media (max-width: 540px) {
  .order-info-card { padding: 14px 14px; }
  .info-grid {
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 14px;
    row-gap: 10px;
  }
  .session-guide { padding: 14px; }
  .mode-radios { gap: 10px 24px; }
  .confirm-btn { width: 100%; }
}
</style>
