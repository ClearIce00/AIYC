<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { errorMessage } from '@/api/http';
import type { Order, PaymentInfo } from '@/api/types';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { fmtDuration, fmtMoney, PAYMENT_LABEL } from '@/utils/format';
import { useCountdown } from '@/composables/useCountdown';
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

const FEE_RATE = 0.08;

const app = useAppStore();
const orders = useOrdersStore();
const ui = useUiStore();
const submitting = ref(false);
const submitError = ref('');
const qr = ref<PaymentInfo | null>(null);
let pollTimer: number | undefined;
const countdown = useCountdown();

const open = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const invoiceAmount = computed(() => round2(Math.max(0, Number(props.order?.total) || 0)));
const serviceFee = computed(() => round2(invoiceAmount.value * FEE_RATE));
const payMethod = computed(() => props.order?.paymentMethod || 'wechat');
const awaitingPayment = computed(() => !app.isDemo && !!qr.value);

function stopPoll() {
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
  countdown.stop();
}

function onExpired() {
  stopPoll();
  qr.value = null;
  submitError.value = '支付已超时，请重新点击下方按钮发起支付';
}

function startPoll(orderId: string) {
  stopPoll();
  if (qr.value) countdown.startUntil(qr.value.expiresAt, onExpired);
  pollTimer = window.setInterval(async () => {
    if (document.hidden) return;
    try {
      const latest = await orders.getOrder(orderId);
      if (!props.open || props.order?.id !== orderId) return;
      if (latest.invoiceRequested) {
        stopPoll();
        qr.value = null;
        emit('done', latest);
        ui.toast('开票服务费已支付，开票申请已提交', 'success');
        open.value = false;
      } else if (latest.invoicePayment && !qr.value) {
        qr.value = latest.invoicePayment;
        countdown.startUntil(latest.invoicePayment.expiresAt, onExpired);
      }
    } catch {
      /* 网络抖动时忽略，下次轮询继续 */
    }
  }, 2500);
}

watch(() => props.open, value => {
  if (value) {
    submitError.value = '';
    submitting.value = false;
    qr.value = null;
    stopPoll();
    if (!app.isDemo && props.order?.invoicePayment) {
      qr.value = props.order.invoicePayment;
      startPoll(props.order.id);
    }
  } else {
    stopPoll();
  }
});

onBeforeUnmount(stopPoll);

async function submit() {
  const order = props.order;
  if (!order || submitting.value) return;
  submitting.value = true;
  submitError.value = '';
  try {
    const res = await orders.invoiceOrder(order.id);
    if (res.order.invoiceRequested) {
      emit('done', res.order);
      open.value = false;
      return;
    }
    const payment = res.payment || res.order.invoicePayment || null;
    if (payment) {
      qr.value = payment;
      startPoll(order.id);
    } else if (!app.isDemo) {
      submitError.value = '未获取到支付二维码，请稍后重试';
    }
  } catch (err) {
    submitError.value = errorMessage(err, '开票申请提交失败，请稍后重试');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BaseDialog
    v-model:open="open"
    title="申请开票"
    :subtitle="app.isDemo ? '按订单实付金额另收 8% 开票服务费（演示为模拟支付）' : '按订单实付金额另收 8% 开票服务费'"
    :width="500"
    :closable="!submitting"
    :close-on-backdrop="!submitting"
  >
    <div v-if="order" class="invoice-brief">
      <div class="brief-main">
        <strong>{{ order.productTitle }}</strong>
        <span>{{ order.skuName }} ×{{ order.quantity }} · 订单号 {{ order.orderNo }}</span>
      </div>
      <span class="brief-amount">{{ fmtMoney(order.total) }}</span>
    </div>

    <div v-if="order" class="fee-card">
      <div class="fee-row">
        <span>发票金额（订单实付）</span>
        <strong>{{ fmtMoney(invoiceAmount) }}</strong>
      </div>
      <div class="fee-row fee-row--fee">
        <span>开票服务费（8%）</span>
        <strong>+ {{ fmtMoney(serviceFee) }}</strong>
      </div>
      <div class="fee-row fee-row--total">
        <span>本次需支付</span>
        <strong>{{ fmtMoney(serviceFee) }}</strong>
      </div>
    </div>

    <div v-if="awaitingPayment && qr" class="invoice-pay">
      <div class="invoice-qr">
        <img :src="qr.qrDataUrl" alt="开票服务费支付二维码" width="180" height="180">
      </div>
      <p class="invoice-pay-method">{{ PAYMENT_LABEL[payMethod] }}扫码支付</p>
      <p class="invoice-pay-tip">请使用{{ PAYMENT_LABEL[payMethod] }}扫码支付服务费 <strong>{{ fmtMoney(serviceFee) }}</strong>，支付成功后会自动提交开票申请。</p>
      <p v-if="countdown.remaining.value > 0" class="invoice-pay-cd">支付剩余 {{ fmtDuration(countdown.remaining.value) }}</p>
    </div>

    <div v-if="submitError" class="submit-error" role="alert">
      <AppIcon name="info" :size="16" />
      <span>{{ submitError }}</span>
    </div>

    <div class="invoice-note">
      <AppIcon name="shield" :size="14" />
      <span v-if="app.isDemo">开票服务费按订单实付金额的 8% 另行收取，每单仅可申请一次。演示环境不会真实扣款，确认后视为服务费支付成功并提交开票申请，记录可在订单明细与时间线中查看。</span>
      <span v-else>开票服务费按订单实付金额的 8% 另行收取，每单仅可申请一次。支付成功后自动提交开票申请，记录可在订单明细与时间线中查看。</span>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="open = false">{{ awaitingPayment ? '稍后支付' : '取消' }}</button>
      <button type="button" class="btn btn-primary" :disabled="submitting || awaitingPayment" @click="submit">
        {{ submitting ? '提交中…' : (awaitingPayment ? '等待支付完成…' : `支付服务费 ${fmtMoney(serviceFee)} 并开票`) }}
      </button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.invoice-brief {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card-2);
}

.brief-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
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

.brief-main span { font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }

.brief-amount {
  flex: none;
  font-size: 16px;
  font-weight: 800;
  color: var(--ink);
}

.fee-card {
  margin-top: 12px;
  padding: 4px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card);
}

.fee-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 0;
  font-size: 13.5px;
  color: var(--ink-2);
}

.fee-row + .fee-row { border-top: 1px dashed var(--line-soft); }
.fee-row strong { font-weight: 700; color: var(--ink); white-space: nowrap; }
.fee-row--fee strong { color: var(--amber-text); }
.fee-row--total { font-size: 14.5px; font-weight: 700; color: var(--ink); }
.fee-row--total strong { font-size: 17px; color: var(--indigo); }

.invoice-pay {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 14px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card-2);
  text-align: center;
}

.invoice-qr {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 196px;
  height: 196px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fff;
}

.invoice-qr img { display: block; width: 180px; height: 180px; }

.invoice-pay-method { font-size: 13px; font-weight: 700; color: var(--ink); }

.invoice-pay-tip { font-size: 12.5px; line-height: 1.6; color: var(--muted); }
.invoice-pay-tip strong { color: var(--indigo); }

.invoice-pay-cd { font-size: 12px; color: var(--muted); }

.submit-error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--rose-soft);
  color: var(--danger);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.55;
}

.submit-error :deep(svg) { flex: none; margin-top: 2px; }

.invoice-note {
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

.invoice-note :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }
</style>
