<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ApiError, errorMessage } from '@/api/http';
import type { Order, OrderStatus, PaymentInfo } from '@/api/types';
import AppIcon from '@/components/AppIcon.vue';
import CouponWallet from '@/components/CouponWallet.vue';
import InvoiceDialog from '@/components/InvoiceDialog.vue';
import PaymentDialog from '@/components/PaymentDialog.vue';
import ProductIcon from '@/components/ProductIcon.vue';
import RedeemDialog from '@/components/RedeemDialog.vue';
import RefundDialog from '@/components/RefundDialog.vue';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import {
  copyText, fmtDateTime, fmtMoney, fmtPrice, ORDER_STATUS_META, PAYMENT_LABEL,
} from '@/utils/format';

type TabKey = 'all' | 'pending_payment' | 'awaiting_redeem' | 'delivering' | 'delivered' | 'cancelled' | 'after';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending_payment', label: '待支付' },
  { key: 'awaiting_redeem', label: '待兑换' },
  { key: 'delivering', label: '充值中' },
  { key: 'delivered', label: '已完成' },
  { key: 'cancelled', label: '已取消' },
  { key: 'after', label: '售后' },
];

const REFUND_DAYS = 30;

const app = useAppStore();
const user = useUserStore();
const orders = useOrdersStore();
const ui = useUiStore();
const router = useRouter();

const emptyPayHint = computed(() => {
  const names = app.payMethods.map(m => PAYMENT_LABEL[m]).filter(Boolean);
  return `挑一个心仪的 GPT 订阅服务，认证邮箱后即可下单${names.length ? `，支持 ${names.join(' / ')} 支付` : ''}。`;
});

const tab = ref<TabKey>('all');
const loadError = ref('');
const refreshing = ref(false);
const expanded = ref<Record<string, boolean>>({});

const cancelConfirmId = ref<string | null>(null);
const cancelBusyId = ref<string | null>(null);
const refreshBusyId = ref<string | null>(null);

const payOpen = ref(false);
const payOrder = ref<Order | null>(null);
const payPayment = ref<PaymentInfo | null>(null);

const redeemOpen = ref(false);
const redeemOrder = ref<Order | null>(null);

const refundOpen = ref(false);
const refundOrder = ref<Order | null>(null);

const invoiceOpen = ref(false);
const invoiceOrder = ref<Order | null>(null);

let pollTimer: number | undefined;
let statusMap = new Map<string, OrderStatus>();

function matchTab(order: Order, key: TabKey): boolean {
  if (key === 'all') return true;
  if (key === 'after') return order.status === 'refunding' || order.status === 'refunded';
  return order.status === key;
}

const counts = computed(() => {
  const map = {} as Record<TabKey, number>;
  for (const t of TABS) map[t.key] = 0;
  for (const o of orders.orders) {
    map.all += 1;
    for (const t of TABS) {
      if (t.key !== 'all' && matchTab(o, t.key)) map[t.key] += 1;
    }
  }
  return map;
});

const visibleOrders = computed(() => orders.orders.filter(o => matchTab(o, tab.value)));
const hasActive = computed(() => orders.orders.some(o => o.status === 'delivering' || o.status === 'refunding'));
const showSkeleton = computed(() => orders.loading && !orders.loaded && !loadError.value);

function stopPoll() {
  if (pollTimer) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

function handleAuthError(err: unknown): boolean {
  if (err instanceof ApiError && err.status === 401) {
    stopPoll();
    user.clearLocal();
    orders.reset();
    ui.toast('邮箱身份已失效，请重新认证邮箱', 'info');
    router.replace({ path: '/login', query: { redirect: '/orders' } });
    return true;
  }
  return false;
}

function syncStatuses(notify: boolean): boolean {
  const next = new Map<string, OrderStatus>();
  let settled = false;
  for (const o of orders.orders) {
    const prev = statusMap.get(o.id);
    next.set(o.id, o.status);
    if (!notify || !prev || prev === o.status) continue;
    if (o.status === 'delivered' && prev === 'delivering') {
      settled = true;
      ui.toast(
        o.productKind === 'benefit-card' ? '优惠权益卡已发放到账户' : '充值完成，订阅权益已到账',
        'success',
      );
    } else if (o.status === 'refunded') {
      settled = true;
      ui.toast(app.isDemo ? '退款已完成（模拟），款项将原路退回' : '退款已完成，款项将原路退回', 'success');
    } else if (o.status === 'cancelled' && o.cancelReason === 'expired') {
      settled = true;
      ui.toast(`订单 ${o.orderNo} 超时未支付，已自动取消`, 'info');
    }
  }
  statusMap = next;
  return settled;
}

async function fetchAll(notify: boolean) {
  await orders.fetchOrders();
  const settled = syncStatuses(notify);
  if (settled) await user.refreshMe();
}

async function load(initial = false) {
  if (initial) loadError.value = '';
  refreshing.value = true;
  try {
    await fetchAll(false);
    loadError.value = '';
  } catch (err) {
    if (handleAuthError(err)) return;
    if (initial || !orders.loaded) loadError.value = errorMessage(err, '订单加载失败，请稍后重试');
    else ui.toast(errorMessage(err, '刷新失败，请稍后重试'), 'error');
  } finally {
    refreshing.value = false;
  }
}

function startPoll() {
  if (pollTimer) return;
  pollTimer = window.setInterval(async () => {
    if (document.hidden) return;
    try {
      await fetchAll(true);
      if (!hasActive.value) stopPoll();
    } catch (err) {
      if (handleAuthError(err)) return;
      stopPoll();
    }
  }, app.isDemo ? 1500 : 4000);
}

watch(hasActive, value => {
  if (value) startPoll();
  else stopPoll();
}, { immediate: true });

onMounted(() => {
  load(true);
});

onBeforeUnmount(stopPoll);

/* ------------------------------- 交互 ------------------------------- */
function toggleDetail(id: string) {
  expanded.value = { ...expanded.value, [id]: !expanded.value[id] };
}

function noteClass(order: Order): string {
  if (order.status === 'delivered') return 'oc-note--good';
  if (order.status === 'refunding' || order.status === 'pending_payment' || order.status === 'awaiting_redeem') return 'oc-note--warn';
  return '';
}

function canRefund(order: Order): boolean {
  if (order.status !== 'delivered' || order.productKind === 'tool' || order.total <= 0) return false;
  const base = order.finishedAt || order.createdAt;
  return Date.now() - base <= REFUND_DAYS * 24 * 60 * 60 * 1000;
}

function canRedeemNow(order: Order): boolean {
  return order.productKind === 'subscription' || order.productKind === 'upgrade';
}

async function copyOrderNo(order: Order) {
  const ok = await copyText(order.orderNo);
  if (ok) ui.toast('订单号已复制', 'success');
  else ui.toast('复制失败，请长按手动复制', 'error');
}

function openPay(order: Order) {
  payOrder.value = order;
  payPayment.value = order.payment ?? null;
  payOpen.value = true;
}

function onPayOrderUpdate(o: Order) {
  payOrder.value = o;
}

async function onPaid() {
  try {
    await fetchAll(false);
  } catch (err) {
    if (!handleAuthError(err)) ui.toast(errorMessage(err, '订单状态刷新失败'), 'error');
  }
  await user.refreshMe();
}

async function onPaymentCancelled() {
  try {
    await fetchAll(false);
  } catch (err) {
    if (!handleAuthError(err)) ui.toast(errorMessage(err, '订单状态刷新失败'), 'error');
  }
  await user.refreshMe();
}

async function confirmCancel(order: Order) {
  if (cancelBusyId.value) return;
  cancelBusyId.value = order.id;
  try {
    await orders.cancelOrder(order.id);
    cancelConfirmId.value = null;
    ui.toast('订单已取消，占用的优惠已退回', 'success');
    syncStatuses(false);
    await user.refreshMe();
  } catch (err) {
    if (handleAuthError(err)) return;
    ui.toast(errorMessage(err, '取消订单失败，请稍后重试'), 'error');
  } finally {
    cancelBusyId.value = null;
  }
}

async function refreshOne(order: Order) {
  if (refreshBusyId.value) return;
  refreshBusyId.value = order.id;
  try {
    const updated = await orders.getOrder(order.id);
    if (updated.status === 'delivered' && !expanded.value[order.id]) {
      ui.toast('订单已完成', 'success');
    }
    statusMap.set(order.id, updated.status);
  } catch (err) {
    if (handleAuthError(err)) return;
    ui.toast(errorMessage(err, '刷新订单状态失败'), 'error');
  } finally {
    refreshBusyId.value = null;
  }
}

function openRedeem(order: Order) {
  redeemOrder.value = order;
  redeemOpen.value = true;
}

async function onRedeemed() {
  ui.toast('已提交 Session，正在为您充值', 'success');
  try {
    await fetchAll(false);
  } catch (err) {
    if (handleAuthError(err)) return;
  }
}

function openRefund(order: Order) {
  refundOrder.value = order;
  refundOpen.value = true;
}

async function onRefunded() {
  ui.toast('退款申请已提交，等待后台审核', 'success');
  try {
    await fetchAll(false);
  } catch (err) {
    if (handleAuthError(err)) return;
  }
}

function openInvoice(order: Order) {
  invoiceOrder.value = order;
  invoiceOpen.value = true;
}

function onInvoiced(updated: Order) {
  const fee = updated.invoiceServiceFee;
  ui.toast(
    fee == null ? '开票申请已提交，详情见订单明细' : `开票申请已提交，已支付服务费 ${fmtMoney(fee)}${app.isDemo ? '（模拟）' : ''}`,
    'success',
  );
}
</script>

<template>
  <div class="orders-page shell">
    <!-- 页头 -->
    <section class="orders-head">
      <div class="head-main">
        <span class="head-pill">
          <AppIcon name="list" :size="14" />
          订单中心
        </span>
        <h1>我的订单</h1>
        <p>
          通知邮箱：<strong>{{ user.user?.email || '—' }}</strong>
          <span class="head-dot">·</span>
          查看订单进度、优惠券与权益卡，处理兑换、退款和开票。
        </p>
      </div>
      <button type="button" class="btn btn-secondary head-refresh" :disabled="refreshing" @click="load(false)">
        <AppIcon name="refresh" :size="16" :class="{ 'spin': refreshing }" />
        {{ refreshing ? '刷新中…' : '刷新订单' }}
      </button>
    </section>

    <!-- 优惠券与权益卡 -->
    <CouponWallet />

    <!-- 订单列表 -->
    <section class="orders-section">
      <header class="section-bar">
        <div class="tabs no-scrollbar" role="tablist" aria-label="订单状态筛选">
          <button
            v-for="t in TABS"
            :key="t.key"
            type="button"
            class="tab-btn"
            :class="{ 'is-active': tab === t.key }"
            role="tab"
            :aria-selected="tab === t.key"
            @click="tab = t.key"
          >
            {{ t.label }}
            <span v-if="counts[t.key] > 0" class="tab-count">{{ counts[t.key] }}</span>
          </button>
        </div>
        <span class="section-note">共 {{ counts.all }} 笔订单</span>
      </header>

      <!-- 首次加载骨架 -->
      <div v-if="showSkeleton" class="order-list" aria-busy="true">
        <div v-for="n in 2" :key="n" class="order-skeleton card">
          <span class="sk sk--title" />
          <span class="sk sk--line" />
          <span class="sk sk--short" />
        </div>
      </div>

      <!-- 加载失败 -->
      <div v-else-if="loadError && !orders.loaded" class="state-card card">
        <span class="state-icon state-icon--danger"><AppIcon name="info" :size="26" /></span>
        <strong>订单加载失败</strong>
        <p>{{ loadError }}</p>
        <button type="button" class="btn btn-primary" @click="load(true)">重新加载</button>
      </div>

      <!-- 空状态 -->
      <div v-else-if="!visibleOrders.length" class="state-card card">
        <span class="state-icon"><AppIcon name="bag" :size="26" /></span>
        <strong>{{ tab === 'all' ? '还没有订单' : '该分类下暂无订单' }}</strong>
        <p v-if="tab === 'all'">{{ emptyPayHint }}</p>
        <p v-else>换一个分类看看，或查看全部订单。</p>
        <div class="state-actions">
          <button v-if="tab !== 'all'" type="button" class="btn btn-secondary" @click="tab = 'all'">查看全部订单</button>
          <RouterLink to="/" class="btn btn-primary">去选购商品</RouterLink>
        </div>
      </div>

      <!-- 订单卡片 -->
      <div v-else class="order-list">
        <article v-for="order in visibleOrders" :key="order.id" class="order-card card">
          <header class="oc-head">
            <span class="oc-icon" :class="`oc-icon--${order.productIcon}`">
              <ProductIcon :icon="order.productIcon" :size="26" />
            </span>
            <div class="oc-title">
              <div class="oc-title-row">
                <strong>{{ order.productTitle }}</strong>
                <span class="tag" :class="`tag--${ORDER_STATUS_META[order.status].tone}`">
                  {{ ORDER_STATUS_META[order.status].label }}
                </span>
              </div>
              <p>{{ order.skuName }} · 数量 ×{{ order.quantity }} · {{ fmtDateTime(order.createdAt) }}</p>
            </div>
            <div class="oc-total">
              <small>实付</small>
              <strong>{{ order.total > 0 ? fmtMoney(order.total) : '免费' }}</strong>
            </div>
          </header>

          <div class="oc-meta">
            <span class="oc-meta-item">
              订单号：{{ order.orderNo }}
              <button type="button" class="oc-copy" aria-label="复制订单号" @click="copyOrderNo(order)">
                <AppIcon name="copy" :size="13" />
              </button>
            </span>
            <span class="oc-meta-item">支付方式：{{ PAYMENT_LABEL[order.paymentMethod] }}</span>
            <span v-if="order.account" class="oc-meta-item">充值账户：{{ order.account }}</span>
            <span v-if="order.invoiceRequested" class="tag tag--teal">已申请开票</span>
          </div>

          <div v-if="order.deliveryNote" class="oc-note" :class="noteClass(order)">
            <AppIcon name="info" :size="14" />
            <span>{{ order.deliveryNote }}</span>
          </div>

          <!-- 取消确认 -->
          <div v-if="cancelConfirmId === order.id" class="oc-confirm">
            <span>取消后已占用的优惠券 / 权益卡会退回，确认取消这笔订单吗？</span>
            <div class="oc-confirm-actions">
              <button type="button" class="btn btn-secondary btn-sm" :disabled="cancelBusyId === order.id" @click="cancelConfirmId = null">再想想</button>
              <button type="button" class="btn btn-danger btn-sm" :disabled="cancelBusyId === order.id" @click="confirmCancel(order)">
                {{ cancelBusyId === order.id ? '取消中…' : '确认取消' }}
              </button>
            </div>
          </div>

          <footer class="oc-foot">
            <button type="button" class="oc-detail-toggle" :aria-expanded="!!expanded[order.id]" @click="toggleDetail(order.id)">
              {{ expanded[order.id] ? '收起明细' : '查看明细' }}
              <AppIcon name="chevron-down" :size="15" :class="{ 'is-open': expanded[order.id] }" />
            </button>

            <div class="oc-actions">
              <template v-if="order.status === 'pending_payment'">
                <button type="button" class="btn btn-secondary btn-sm" @click="cancelConfirmId = order.id">取消订单</button>
                <button type="button" class="btn btn-primary btn-sm" @click="openPay(order)">
                  <AppIcon name="card" :size="15" />
                  去支付
                </button>
              </template>

              <template v-else-if="order.status === 'awaiting_redeem'">
                <button type="button" class="btn btn-primary btn-sm" @click="openRedeem(order)">
                  <AppIcon name="zap" :size="15" />
                  去兑换
                </button>
              </template>

              <template v-else-if="order.status === 'delivering'">
                <button type="button" class="btn btn-secondary btn-sm" :disabled="refreshBusyId === order.id" @click="refreshOne(order)">
                  <AppIcon name="refresh" :size="15" :class="{ 'spin': refreshBusyId === order.id }" />
                  {{ refreshBusyId === order.id ? '刷新中…' : '刷新状态' }}
                </button>
              </template>

              <template v-else-if="order.status === 'delivered'">
                <button
                  v-if="canRefund(order)"
                  type="button"
                  class="btn btn-secondary btn-sm"
                  @click="openRefund(order)"
                >申请退款</button>
                <button
                  v-if="!order.invoiceRequested"
                  type="button"
                  class="btn btn-secondary btn-sm"
                  @click="openInvoice(order)"
                >申请开票</button>
                <RouterLink :to="`/p/${order.productId}`" class="btn btn-primary btn-sm">再次购买</RouterLink>
              </template>

              <template v-else-if="order.status === 'refunding'">
                <span class="oc-hint">退款审核中，等待后台审核…</span>
              </template>

              <template v-else>
                <RouterLink :to="`/p/${order.productId}`" class="btn btn-secondary btn-sm">再次购买</RouterLink>
              </template>
            </div>
          </footer>

          <!-- 明细 -->
          <div v-if="expanded[order.id]" class="oc-detail">
            <div class="detail-grid">
              <div class="detail-box">
                <h4>金额明细</h4>
                <div class="d-line"><span>商品金额（¥{{ fmtPrice(order.unitPrice) }} × {{ order.quantity }}）</span><span>¥{{ fmtPrice(order.subtotal) }}</span></div>
                <div v-if="order.couponDiscount > 0" class="d-line d-line--minus">
                  <span>优惠券{{ order.couponName ? `（${order.couponName}）` : '' }}</span>
                  <span>-¥{{ fmtPrice(order.couponDiscount) }}</span>
                </div>
                <div v-if="order.benefitDiscount > 0" class="d-line d-line--minus">
                  <span>优惠权益卡抵扣</span>
                  <span>-¥{{ fmtPrice(order.benefitDiscount) }}</span>
                </div>
                <div class="d-line d-line--total"><span>实付金额</span><strong>{{ fmtMoney(order.total) }}</strong></div>
              </div>

              <div class="detail-box">
                <h4>订单信息</h4>
                <div class="d-line"><span>下单时间</span><span>{{ fmtDateTime(order.createdAt) }}</span></div>
                <div v-if="order.paidAt" class="d-line"><span>支付时间</span><span>{{ fmtDateTime(order.paidAt) }}</span></div>
                <div v-if="order.finishedAt" class="d-line"><span>完成时间</span><span>{{ fmtDateTime(order.finishedAt) }}</span></div>
                <div v-if="order.paidAt" class="d-line"><span>支付方式</span><span>{{ PAYMENT_LABEL[order.paymentMethod] }}</span></div>
                <div v-if="canRedeemNow(order)" class="d-line">
                  <span>兑换方式</span>
                  <span>{{ order.redeemMode === 'now' ? '马上兑换' : '稍后兑换' }}</span>
                </div>
                <div v-if="order.account" class="d-line"><span>充值账户</span><span>{{ order.account }}</span></div>
                <div v-if="order.cancelReason" class="d-line">
                  <span>取消原因</span>
                  <span>{{ order.cancelReason === 'expired' ? '超时未支付，系统自动取消' : '用户主动取消' }}</span>
                </div>
                <div v-if="order.refundRequestedAt" class="d-line">
                  <span>退款类型</span>
                  <span>{{ order.refundReasonType === 'benefit' ? '权益卡未使用退款' : '订阅掉线退款' }}</span>
                </div>
                <div v-if="order.refundReason" class="d-line"><span>退款原因</span><span>{{ order.refundReason }}</span></div>
                <div v-if="order.refundRemainingDays != null" class="d-line">
                  <span>退款剩余天数</span>
                  <span>{{ order.refundRemainingDays }} 天 / 30 天</span>
                </div>
                <div v-if="order.refundAmount != null" class="d-line">
                  <span>{{ order.status === 'refunded' ? '退款金额' : '预计退款金额' }}</span>
                  <span>{{ fmtMoney(order.refundAmount) }}</span>
                </div>
                <div v-if="order.refundStatus === 'rejected' && order.refundRejectReason" class="d-line">
                  <span>驳回原因</span>
                  <span>{{ order.refundRejectReason }}</span>
                </div>
                <div v-if="order.invoiceRequested" class="d-line">
                  <span>开票申请</span>
                  <span>已申请（{{ fmtDateTime(order.invoiceRequestedAt) }}）</span>
                </div>
                <div v-if="order.invoiceRequested && order.invoiceAmount != null" class="d-line">
                  <span>发票金额</span>
                  <span>{{ fmtMoney(order.invoiceAmount) }}</span>
                </div>
                <div v-if="order.invoiceServiceFee != null" class="d-line">
                  <span>开票服务费（8%）</span>
                  <span>{{ fmtMoney(order.invoiceServiceFee) }}（已支付）</span>
                </div>
              </div>
            </div>

            <div class="timeline-box">
              <h4>订单进度</h4>
              <ol class="timeline">
                <li v-for="(item, index) in order.timeline" :key="`${item.at}-${index}`" :class="{ 'is-latest': index === order.timeline.length - 1 }">
                  <span class="tl-dot" />
                  <span class="tl-text">{{ item.text }}</span>
                  <time class="tl-time">{{ fmtDateTime(item.at) }}</time>
                </li>
              </ol>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- 弹窗 -->
    <PaymentDialog
      v-model:open="payOpen"
      :order="payOrder"
      :payment="payPayment"
      @update:order="onPayOrderUpdate"
      @paid="onPaid"
      @cancelled="onPaymentCancelled"
    />

    <RedeemDialog
      v-model:open="redeemOpen"
      :order="redeemOrder"
      @done="onRedeemed"
    />

    <RefundDialog
      v-model:open="refundOpen"
      :order="refundOrder"
      @done="onRefunded"
    />

    <InvoiceDialog
      v-model:open="invoiceOpen"
      :order="invoiceOrder"
      @done="onInvoiced"
    />
  </div>
</template>

<style scoped>
.orders-page { padding-top: 24px; }

/* ---------- 页头 ---------- */
.orders-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.head-main { min-width: 0; }

.head-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 11px;
  border-radius: 999px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 12px;
  font-weight: 700;
}

.head-main h1 {
  margin-top: 8px;
  font-size: 26px;
  font-weight: 800;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.head-main p {
  margin-top: 5px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--muted);
  word-break: break-word;
}

.head-main p strong { color: var(--ink-2); font-weight: 700; }
.head-dot { margin: 0 4px; opacity: 0.6; }

.head-refresh { flex: none; }

.spin { animation: spin 0.9s linear infinite; }

@keyframes spin { to { transform: rotate(360deg); } }

/* ---------- 订单区 ---------- */
.orders-section { margin-top: 20px; }

.section-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow-x: auto;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card);
}

.tab-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 13px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--muted);
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  transition: background 0.2s, color 0.2s;
}

.tab-btn:hover { color: var(--ink); background: var(--card-2); }

.tab-btn.is-active {
  background: var(--primary-gradient);
  color: #fff;
  font-weight: 700;
  box-shadow: 0 6px 14px color-mix(in srgb, var(--indigo) 26%, transparent);
}

.tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--card-2);
  color: var(--muted);
  font-size: 11px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.tab-btn.is-active .tab-count { background: rgba(255, 255, 255, 0.22); color: #fff; }

.section-note {
  flex: none;
  font-size: 12.5px;
  color: var(--muted);
}

/* 状态卡 */
.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 46px 24px;
  text-align: center;
}

.state-card strong { font-size: 17px; color: var(--ink); }
.state-card p { max-width: 400px; font-size: 13.5px; line-height: 1.65; color: var(--muted); }

.state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border-radius: 18px;
  background: var(--purple-soft);
  color: var(--indigo);
}

.state-icon--danger { background: var(--rose-soft); color: var(--danger); }

.state-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 6px;
}

/* 骨架 */
.order-list { display: flex; flex-direction: column; gap: 12px; }

.order-skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
}

.sk {
  display: block;
  height: 14px;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--line) 25%, var(--card-2) 50%, var(--line) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite linear;
}

.sk--title { width: 42%; height: 18px; }
.sk--line { width: 100%; }
.sk--short { width: 28%; }

@keyframes shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

/* 订单卡片 */
.order-card { padding: 18px 20px; }

.oc-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.oc-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 13px;
  background: var(--primary-gradient-soft);
  color: var(--indigo);
}

.oc-icon--codex { background: var(--blue-soft); color: var(--blue-text); }
.oc-icon--gemini { background: var(--amber-soft); color: var(--amber-text); }
.oc-icon--coupon { background: var(--rose-soft); color: #e5484d; }

.oc-title { flex: 1; min-width: 0; }

.oc-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
}

.oc-title-row strong {
  font-size: 15.5px;
  font-weight: 700;
  color: var(--ink);
}

.oc-title p {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.5;
}

.oc-total {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
}

.oc-total small { font-size: 11.5px; color: var(--muted); }

.oc-total strong {
  font-size: 19px;
  font-weight: 800;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.oc-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  margin-top: 12px;
  padding: 9px 12px;
  border: 1px solid var(--line-soft);
  border-radius: 11px;
  background: var(--card-2);
  font-size: 12.5px;
  color: var(--muted);
}

.oc-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  word-break: break-all;
}

.oc-copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--indigo);
  transition: background 0.2s;
}

.oc-copy:hover { background: var(--purple-soft); }

.oc-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 10px;
  padding: 9px 12px;
  border-radius: 11px;
  border: 1px solid var(--line-soft);
  background: var(--card-2);
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-2);
}

.oc-note :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

.oc-note--good {
  border-color: color-mix(in srgb, var(--success) 30%, var(--line));
  background: var(--teal-soft);
  color: var(--teal-text);
}

.oc-note--good :deep(svg) { color: var(--teal-text); }

.oc-note--warn {
  border-color: color-mix(in srgb, var(--amber-text) 30%, var(--line));
  background: var(--amber-soft);
  color: var(--amber-text);
}

.oc-note--warn :deep(svg) { color: var(--amber-text); }

.oc-confirm {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--danger) 30%, var(--line));
  border-radius: 12px;
  background: var(--rose-soft);
  font-size: 13px;
  line-height: 1.55;
  color: var(--ink-2);
}

.oc-confirm-actions { display: flex; gap: 8px; flex: none; }

.oc-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}

.oc-detail-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 2px;
  border: none;
  background: transparent;
  color: var(--indigo);
  font-size: 13px;
  font-weight: 600;
}

.oc-detail-toggle :deep(svg) { transition: transform 0.22s ease; }
.oc-detail-toggle :deep(svg.is-open) { transform: rotate(180deg); }

.oc-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.oc-hint { font-size: 12.5px; color: var(--muted); }

/* 明细 */
.oc-detail {
  margin-top: 12px;
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
  animation: fadeIn 0.24s ease;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: none; }
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.detail-box,
.timeline-box {
  padding: 13px 14px;
  border: 1px solid var(--line-soft);
  border-radius: 13px;
  background: var(--card-2);
}

.timeline-box { margin-top: 12px; }

.detail-box h4,
.timeline-box h4 {
  margin-bottom: 9px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}

.d-line {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-2);
}

.d-line > span:first-child { color: var(--muted); }
.d-line > span:last-child { text-align: right; word-break: break-all; }

.d-line--minus > span:last-child { color: var(--success); font-weight: 700; white-space: nowrap; }

.d-line--total {
  align-items: baseline;
  margin-top: 6px;
  padding-top: 9px;
  border-top: 1px dashed var(--line);
  font-size: 13px;
  font-weight: 700;
}

.d-line--total strong { font-size: 18px; font-weight: 800; color: var(--indigo); }

.timeline {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-left: 2px;
}

.timeline li {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding-left: 16px;
  font-size: 12.5px;
  line-height: 1.55;
}

.timeline li::before {
  content: '';
  position: absolute;
  left: 4px;
  top: 12px;
  bottom: -14px;
  width: 1px;
  background: var(--line);
}

.timeline li:last-child::before { display: none; }

.tl-dot {
  position: absolute;
  left: 0;
  top: 5px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--line);
  border: 2px solid var(--card-2);
  box-sizing: border-box;
}

.timeline li.is-latest .tl-dot {
  background: var(--indigo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--indigo) 18%, transparent);
}

.tl-text { flex: 1; min-width: 0; color: var(--muted); }
.timeline li.is-latest .tl-text { color: var(--ink); font-weight: 600; }

.tl-time {
  flex: none;
  font-size: 11.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ---------- 响应式 ---------- */
@media (max-width: 900px) {
  .detail-grid { grid-template-columns: 1fr; }
}

@media (max-width: 767px) {
  .orders-page { padding-top: 14px; }
  .orders-head { flex-direction: column; align-items: stretch; gap: 10px; margin-bottom: 12px; }
  .head-main h1 { font-size: 22px; margin-top: 6px; }
  .head-main p { font-size: 12.5px; }
  .head-refresh { align-self: flex-start; }

  .orders-section { margin-top: 14px; }
  .section-bar { flex-direction: column; align-items: stretch; gap: 8px; margin-bottom: 10px; }
  .section-note { display: none; }
  .tabs { padding: 3px; border-radius: 12px; }
  .tab-btn { height: 32px; padding: 0 11px; font-size: 13px; }

  .order-card { padding: 14px 13px; border-radius: 16px; }
  .oc-head { gap: 10px; align-items: flex-start; }
  .oc-icon { width: 40px; height: 40px; border-radius: 12px; }
  .oc-title-row strong { font-size: 14.5px; }
  .oc-title p { font-size: 11.5px; }
  .oc-total strong { font-size: 16px; }

  .oc-meta { gap: 4px 12px; margin-top: 10px; padding: 8px 10px; font-size: 11.5px; }

  .oc-foot { flex-direction: column; align-items: stretch; gap: 10px; }
  .oc-detail-toggle { align-self: flex-start; }
  .oc-actions { justify-content: flex-start; }
  .oc-actions .btn { flex: 1 1 auto; min-width: 104px; }
  .oc-actions .oc-hint { flex: 1; text-align: left; }

  .detail-box, .timeline-box { padding: 11px 11px; }
  .timeline li { flex-wrap: wrap; gap: 2px 10px; }
  .tl-text { flex: 1 1 100%; }
  .tl-time { padding-left: 0; }

  .state-card { padding: 34px 16px; border-radius: 16px; }
}
</style>
