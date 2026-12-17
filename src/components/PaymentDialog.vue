<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { errorMessage } from '@/api/http';
import type { Order, PaymentInfo } from '@/api/types';
import { useCountdown } from '@/composables/useCountdown';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { fmtDuration, fmtMoney, fmtPrice, PAYMENT_LABEL } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';
import ProductIcon from './ProductIcon.vue';

const props = defineProps<{
  open: boolean;
  order: Order | null;
  payment?: PaymentInfo | null;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'update:order', order: Order): void;
  (e: 'paid', order: Order): void;
  (e: 'cancelled', order: Order): void;
}>();

const app = useAppStore();
const orders = useOrdersStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();

const isDemo = computed(() => app.isDemo);
const payMethods = computed(() => app.payMethods);

const local = ref<Order | null>(null);
const qr = ref<PaymentInfo | null>(null);
const paying = ref(false);
const switching = ref(false);
const confirmCancel = ref(false);
const cancelPending = ref(false);
const failMsg = ref('');
const paidNotified = ref(false);

const cd = useCountdown();
let pendingTimer: number | undefined;
let deliverTimer: number | undefined;

const open = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

const title = computed(() => {
  switch (local.value?.status) {
    case 'pending_payment': return '扫码支付';
    case 'delivering': return '正在充值';
    case 'awaiting_redeem': return '支付成功';
    case 'delivered': return local.value?.productKind === 'tool' ? '订单已完成' : '充值完成';
    case 'cancelled': return '订单已取消';
    case 'refunding':
    case 'refunded': return '订单售后中';
    default: return '订单状态';
  }
});

function stopPending() {
  if (pendingTimer !== undefined) {
    window.clearInterval(pendingTimer);
    pendingTimer = undefined;
  }
  cd.stop();
}

function stopDeliver() {
  if (deliverTimer !== undefined) {
    window.clearInterval(deliverTimer);
    deliverTimer = undefined;
  }
}

function stopTimers() {
  stopPending();
  stopDeliver();
}

function applyOrder(order: Order) {
  local.value = order;
  if (order.payment) qr.value = order.payment;
  emit('update:order', order);
}

function onExpired() {
  pollPending(true);
}

async function pollPending(force = false) {
  const cur = local.value;
  if (!cur || cur.status !== 'pending_payment' || paying.value) return;
  if (!force && document.hidden) return;
  try {
    const order = await orders.getOrder(cur.id);
    if (!local.value || local.value.id !== order.id) return;
    if (order.status !== 'pending_payment') {
      applyOrder(order);
      stopPending();
      if (order.status === 'cancelled') {
        emit('cancelled', order);
      } else {
        if (!paidNotified.value) {
          paidNotified.value = true;
          emit('paid', order);
        }
        if (order.status === 'delivering') startDeliverPolling();
      }
    }
  } catch {
    /* 网络抖动时忽略，下次轮询继续 */
  }
}

function startPendingTimers() {
  stopTimers();
  if (qr.value) cd.startUntil(qr.value.expiresAt, onExpired);
  pendingTimer = window.setInterval(() => { pollPending(); }, 2000);
}

async function pollDeliver() {
  const cur = local.value;
  if (!cur || cur.status !== 'delivering') {
    stopDeliver();
    return;
  }
  try {
    const order = await orders.getOrder(cur.id);
    if (!local.value || local.value.id !== order.id) return;
    applyOrder(order);
    if (order.status !== 'delivering') {
      stopDeliver();
      if (order.status === 'delivered') {
        ui.toast(order.productKind === 'benefit-card' ? '优惠权益卡已发放到账户' : '充值完成，订阅权益已到账', 'success');
      }
    }
  } catch {
    /* ignore */
  }
}

function startDeliverPolling() {
  stopDeliver();
  deliverTimer = window.setInterval(() => { pollDeliver(); }, isDemo.value ? 1000 : 4000);
}

function init(order: Order, payment: PaymentInfo | null) {
  stopTimers();
  local.value = order;
  qr.value = payment;
  paying.value = false;
  switching.value = false;
  confirmCancel.value = false;
  cancelPending.value = false;
  failMsg.value = '';
  paidNotified.value = false;
  if (order.status === 'pending_payment') startPendingTimers();
  else if (order.status === 'delivering') startDeliverPolling();
}

let wasOpen = false;

watch(
  () => [props.open, props.order?.id, props.order?.status] as const,
  () => {
    if (props.open && props.order) {
      if (!wasOpen || !local.value || local.value.id !== props.order.id || local.value.status !== props.order.status) {
        init(props.order, props.payment ?? props.order.payment ?? null);
      }
      wasOpen = true;
    } else if (!props.open) {
      wasOpen = false;
      stopTimers();
    }
  },
  { immediate: true },
);

onBeforeUnmount(stopTimers);

async function simulate(result: 'success' | 'fail') {
  const cur = local.value;
  if (!cur || paying.value) return;
  paying.value = true;
  failMsg.value = '';
  confirmCancel.value = false;
  try {
    const res = await orders.payOrder(cur.id, result);
    if (res.order) applyOrder(res.order);
    if (!res.paid) {
      failMsg.value = res.message || '支付未完成，请重新扫码或切换支付方式';
      ui.toast('模拟支付失败', 'error');
      return;
    }
    ui.toast('支付成功', 'success');
    stopPending();
    if (!paidNotified.value) {
      paidNotified.value = true;
      emit('paid', res.order);
    }
    if (res.order.status === 'delivering') startDeliverPolling();
  } catch (err) {
    failMsg.value = errorMessage(err, '支付请求失败，请稍后重试');
    try {
      const latest = await orders.getOrder(cur.id);
      if (local.value && local.value.id === latest.id) {
        applyOrder(latest);
        if (latest.status !== 'pending_payment') {
          stopPending();
          if (latest.status === 'cancelled') emit('cancelled', latest);
        }
      }
    } catch {
      /* ignore */
    }
  } finally {
    paying.value = false;
  }
}

async function switchTo(method: 'alipay' | 'wechat') {
  const cur = local.value;
  if (!cur || switching.value || paying.value || cur.paymentMethod === method) return;
  switching.value = true;
  failMsg.value = '';
  try {
    const res = await orders.switchPayment(cur.id, method);
    local.value = res.order;
    qr.value = res.payment;
    emit('update:order', res.order);
    if (local.value.status === 'pending_payment' && qr.value) {
      cd.startUntil(qr.value.expiresAt, onExpired);
    }
    ui.toast(`已切换为${PAYMENT_LABEL[method]}`, 'success');
  } catch (err) {
    failMsg.value = errorMessage(err, '切换支付方式失败，请稍后重试');
  } finally {
    switching.value = false;
  }
}

async function doCancel() {
  const cur = local.value;
  if (!cur || cancelPending.value) return;
  cancelPending.value = true;
  try {
    const order = await orders.cancelOrder(cur.id);
    stopTimers();
    applyOrder(order);
    confirmCancel.value = false;
    emit('cancelled', order);
    ui.toast('订单已取消，优惠已退回', 'success');
    emit('update:open', false);
  } catch (err) {
    failMsg.value = errorMessage(err, '取消订单失败，请稍后重试');
    confirmCancel.value = false;
  } finally {
    cancelPending.value = false;
  }
}

function goOrders() {
  emit('update:open', false);
  router.push('/orders');
}

function goShop() {
  emit('update:open', false);
  if (route.path.startsWith('/orders')) router.push('/');
  else window.scrollTo({ top: 0, behavior: 'smooth' });
}

function close() {
  emit('update:open', false);
}
</script>

<template>
  <BaseDialog
    v-model:open="open"
    :title="title"
    :subtitle="local ? `订单号 ${local.orderNo}` : ''"
    :width="500"
    :closable="!paying && !cancelPending"
    :close-on-backdrop="!paying && !cancelPending"
  >
    <template v-if="local">
      <!-- 待支付 -->
      <div v-if="local.status === 'pending_payment'" class="pay-pending">
        <div class="amount-row">
          <span>应付金额</span>
          <strong>{{ fmtMoney(local.total) }}</strong>
        </div>

        <div class="method-tabs" role="tablist" aria-label="支付方式">
          <button
            v-for="method in payMethods"
            :key="method"
            type="button"
            class="method-tab"
            :class="{ 'is-active': local.paymentMethod === method }"
            role="tab"
            :aria-selected="local.paymentMethod === method"
            :disabled="paying || switching"
            @click="switchTo(method)"
          >
            {{ PAYMENT_LABEL[method] }}
          </button>
        </div>
        <p v-if="!payMethods.length" class="field-error" role="alert">在线收款渠道暂未开通，暂无法支付，请联系站点客服。</p>

        <div class="qr-wrap">
          <div class="qr-frame">
            <img v-if="qr?.qrDataUrl" :src="qr.qrDataUrl" alt="支付二维码" width="204" height="204">
            <span v-else class="qr-empty">二维码生成中…</span>
          </div>
          <span class="qr-method">{{ PAYMENT_LABEL[local.paymentMethod] }}扫码支付</span>
        </div>

        <p class="countdown" :class="{ 'is-urgent': cd.remaining.value <= 60 }">
          <AppIcon name="clock" :size="15" />
          支付剩余 <strong>{{ fmtDuration(cd.remaining.value) }}</strong>
        </p>
        <p class="scan-tip">超时未支付订单将自动取消，占用的优惠券与权益次数会自动退回。</p>

        <div v-if="isDemo" class="demo-panel">
          <div class="demo-head">
            <span class="demo-tag">演示模式</span>
            <span>不会产生真实扣款，点击按钮模拟支付结果</span>
          </div>
          <div class="demo-actions">
            <button type="button" class="btn btn-primary" :disabled="paying || cancelPending" @click="simulate('success')">
              {{ paying ? '处理中…' : '模拟支付成功' }}
            </button>
            <button type="button" class="btn btn-secondary" :disabled="paying || cancelPending" @click="simulate('fail')">
              模拟支付失败
            </button>
          </div>
          <p v-if="failMsg" class="field-error" role="alert">{{ failMsg }}</p>
        </div>
        <div v-else class="real-pay-panel">
          <p class="real-pay-tip">
            <AppIcon name="shield" :size="15" />
            请使用{{ PAYMENT_LABEL[local.paymentMethod] }}扫描上方二维码完成支付，支付成功后页面会自动更新。
          </p>
          <div class="real-pay-actions">
            <button type="button" class="btn btn-secondary btn-sm" :disabled="switching || cancelPending" @click="pollPending(true)">
              我已支付，刷新状态
            </button>
          </div>
          <p v-if="failMsg" class="field-error" role="alert">{{ failMsg }}</p>
        </div>

        <div v-if="confirmCancel" class="confirm-box">
          <p>确定取消这笔订单吗？</p>
          <small>取消后占用的优惠券与权益卡次数会自动退回，订单不可恢复。</small>
          <div class="confirm-actions">
            <button type="button" class="btn btn-secondary btn-sm" :disabled="cancelPending" @click="confirmCancel = false">再想想</button>
            <button type="button" class="btn btn-danger btn-sm" :disabled="cancelPending" @click="doCancel">
              {{ cancelPending ? '取消中…' : '确认取消订单' }}
            </button>
          </div>
        </div>
        <button v-else type="button" class="link cancel-link" :disabled="paying" @click="confirmCancel = true">取消订单</button>
      </div>

      <!-- 充值中 -->
      <div v-else-if="local.status === 'delivering'" class="pay-state">
        <span class="state-icon state-icon--progress"><span class="spinner" /></span>
        <strong class="state-title">支付成功，正在为您充值</strong>
        <p class="state-desc">{{ local.deliveryNote || (isDemo ? '系统正在自动提交充值通道，预计 1–2 分钟完成，请稍候…' : '支付成功，正在为您充值，完成后订单状态会自动更新，请稍候…') }}</p>

        <ol class="progress-steps">
          <li class="is-done"><span><AppIcon name="check" :size="13" /></span>订单支付成功</li>
          <li class="is-done"><span><AppIcon name="check" :size="13" /></span>{{ isDemo ? '已提交充值通道' : '已提交充值处理' }}</li>
          <li class="is-active"><span class="step-dot" />充值到账中…</li>
        </ol>

        <div class="order-brief">
          <span class="brief-icon" :class="`brief-icon--${local.productIcon}`">
            <ProductIcon :icon="local.productIcon" :size="26" />
          </span>
          <div class="brief-main">
            <strong>{{ local.productTitle }}</strong>
            <span>{{ local.skuName }} · ×{{ local.quantity }} · 实付 ¥{{ fmtPrice(local.total) }}</span>
          </div>
        </div>
        <p class="state-hint">页面会自动刷新进度，也可以关闭弹窗后在“我的订单”中查看。</p>
      </div>

      <!-- 待兑换 -->
      <div v-else-if="local.status === 'awaiting_redeem'" class="pay-state">
        <span class="state-icon state-icon--ok"><AppIcon name="check" :size="30" /></span>
        <strong class="state-title">支付成功，等待兑换</strong>
        <p class="state-desc">{{ local.deliveryNote || '请在“我的订单”中点击“去兑换”，粘贴 Session 完成充值。' }}</p>
        <div class="state-actions">
          <button type="button" class="btn btn-secondary" @click="close">稍后再说</button>
          <button type="button" class="btn btn-primary" @click="goOrders">前往我的订单</button>
        </div>
      </div>

      <!-- 已完成 -->
      <div v-else-if="local.status === 'delivered'" class="pay-state">
        <span class="state-icon state-icon--ok"><AppIcon name="check" :size="30" /></span>
        <strong class="state-title">{{ local.productKind === 'tool' ? '订单已完成' : '充值完成' }}</strong>
        <p class="state-desc">{{ local.deliveryNote || '充值已完成，请登录 GPT 官网核对订阅状态。' }}</p>

        <div class="order-brief">
          <span class="brief-icon" :class="`brief-icon--${local.productIcon}`">
            <ProductIcon :icon="local.productIcon" :size="26" />
          </span>
          <div class="brief-main">
            <strong>{{ local.productTitle }}</strong>
            <span>{{ local.skuName }} · ×{{ local.quantity }} · 实付 ¥{{ fmtPrice(local.total) }}</span>
          </div>
        </div>

        <div class="state-actions">
          <button type="button" class="btn btn-secondary" @click="close">继续购物</button>
          <button type="button" class="btn btn-primary" @click="goOrders">查看订单</button>
        </div>
      </div>

      <!-- 已取消 -->
      <div v-else-if="local.status === 'cancelled'" class="pay-state">
        <span class="state-icon state-icon--muted"><AppIcon name="close" :size="28" /></span>
        <strong class="state-title">订单已取消</strong>
        <p class="state-desc">
          {{ local.cancelReason === 'expired' ? '订单超时未支付，已自动取消，占用的优惠券与权益次数已退回。' : '订单已取消，占用的优惠券与权益次数已退回。' }}
        </p>
        <div class="state-actions">
          <button type="button" class="btn btn-secondary" @click="close">关闭</button>
          <button type="button" class="btn btn-primary" @click="goShop">重新选购</button>
        </div>
      </div>

      <!-- 其他状态 -->
      <div v-else class="pay-state">
        <span class="state-icon state-icon--muted"><AppIcon name="info" :size="28" /></span>
        <strong class="state-title">订单状态已更新</strong>
        <p class="state-desc">{{ local.deliveryNote || '请前往“我的订单”查看最新进度。' }}</p>
        <div class="state-actions">
          <button type="button" class="btn btn-secondary" @click="close">关闭</button>
          <button type="button" class="btn btn-primary" @click="goOrders">查看订单</button>
        </div>
      </div>
    </template>
  </BaseDialog>
</template>

<style scoped>
/* ---------- 待支付 ---------- */
.pay-pending { display: flex; flex-direction: column; align-items: center; }

.amount-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.amount-row span { font-size: 13px; color: var(--muted); }

.amount-row strong {
  font-size: 30px;
  font-weight: 800;
  line-height: 1.1;
  color: var(--indigo);
  letter-spacing: -0.02em;
}

.method-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  width: 100%;
  max-width: 280px;
  margin-top: 14px;
  padding: 4px;
  border-radius: 12px;
  background: var(--card-2);
  border: 1px solid var(--line);
}

.method-tab {
  height: 34px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--muted);
  font-size: 13px;
  font-weight: 700;
  transition: background 0.2s, color 0.2s, box-shadow 0.2s;
}

.method-tab.is-active {
  background: var(--card);
  color: var(--indigo);
  box-shadow: var(--shadow-soft);
}

.method-tab:disabled { opacity: 0.7; }

.qr-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
}

.qr-frame {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 228px;
  height: 228px;
  padding: 10px;
  border-radius: 18px;
  background: #fff;
  border: 1px solid var(--line);
  box-shadow: 0 8px 22px rgba(37, 30, 82, 0.1);
}

.qr-frame img { width: 100%; height: 100%; object-fit: contain; border-radius: 8px; }

.qr-empty { font-size: 13px; color: #66738c; }

.qr-method {
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 12px;
  font-weight: 700;
}

.countdown {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 14px;
  font-size: 13px;
  color: var(--ink-2);
}

.countdown strong {
  font-size: 15px;
  font-weight: 800;
  color: var(--indigo);
  font-variant-numeric: tabular-nums;
}

.countdown.is-urgent strong { color: var(--danger); }

.scan-tip {
  margin-top: 4px;
  font-size: 12px;
  color: var(--muted);
  text-align: center;
}

.demo-panel {
  width: 100%;
  margin-top: 16px;
  padding: 12px 14px;
  border: 1px dashed color-mix(in srgb, var(--amber-text) 45%, var(--line));
  border-radius: 14px;
  background: var(--amber-soft);
}

.demo-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--amber-text);
  font-weight: 500;
}

.demo-tag {
  padding: 1px 7px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--amber-text) 16%, transparent);
  font-size: 11px;
  font-weight: 700;
}

.demo-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 10px;
}

.demo-actions .btn { height: 42px; padding: 0 12px; font-size: 14px; }

.real-pay-panel {
  width: 100%;
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.real-pay-tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--muted);
  text-align: left;
}

.real-pay-tip :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

.real-pay-actions { display: flex; gap: 8px; }

.confirm-box {
  width: 100%;
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--line));
  border-radius: 14px;
  background: var(--rose-soft);
  text-align: left;
}

.confirm-box p { font-size: 14px; font-weight: 700; color: var(--ink); }
.confirm-box small { display: block; margin-top: 3px; font-size: 12px; line-height: 1.55; color: var(--muted); }

.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}

.cancel-link {
  margin-top: 14px;
  padding: 4px 8px;
  border: none;
  background: transparent;
  font-size: 13px;
  color: var(--muted);
}

.cancel-link:hover { color: var(--danger); text-decoration: underline; }

/* ---------- 状态视图 ---------- */
.pay-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding-top: 6px;
  text-align: center;
}

.state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 62px;
  height: 62px;
  border-radius: 50%;
}

.state-icon--ok { background: var(--teal-soft); color: var(--success); }
.state-icon--muted { background: color-mix(in srgb, var(--muted) 14%, transparent); color: var(--muted); }
.state-icon--progress { background: var(--purple-soft); }

.spinner {
  width: 30px;
  height: 30px;
  border: 3px solid color-mix(in srgb, var(--indigo) 22%, transparent);
  border-top-color: var(--indigo);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.state-title { font-size: 19px; font-weight: 800; color: var(--ink); }

.state-desc {
  max-width: 380px;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--muted);
}

.progress-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card-2);
  text-align: left;
}

.progress-steps li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
}

.progress-steps li > span:first-child {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--muted) 16%, transparent);
  color: var(--muted);
}

.progress-steps li.is-done { color: var(--ink-2); }
.progress-steps li.is-done > span:first-child { background: var(--success); color: #fff; }
.progress-steps li.is-active { color: var(--indigo); }
.progress-steps li.is-active > span:first-child { background: var(--purple-soft); }

.step-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--indigo);
  animation: pulse 1s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { transform: scale(0.8); opacity: 0.5; }
  50% { transform: scale(1.15); opacity: 1; }
}

.order-brief {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card-2);
  text-align: left;
}

.brief-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: var(--primary-gradient-soft);
  color: var(--indigo);
}

.brief-icon--codex { background: var(--blue-soft); color: var(--blue-text); }
.brief-icon--gemini { background: var(--amber-soft); color: var(--amber-text); }
.brief-icon--coupon { background: var(--rose-soft); color: #e5484d; }

.brief-main { display: flex; flex-direction: column; min-width: 0; line-height: 1.45; }

.brief-main strong {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.brief-main span { font-size: 12px; color: var(--muted); }

.state-hint { margin-top: 4px; font-size: 12px; color: var(--muted); }

.state-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  width: 100%;
  margin-top: 14px;
}

.state-actions .btn { flex: 1 1 140px; }

@media (max-width: 420px) {
  .demo-actions { grid-template-columns: 1fr; }
  .qr-frame { width: 204px; height: 204px; }
}
</style>
