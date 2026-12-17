<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { ApiError, errorMessage } from '@/api/http';
import type { CouponPlan, Order, PayMethod, PaymentInfo, PreviewResult, Product, Sku, UpgradeQuote } from '@/api/types';
import AppIcon from '@/components/AppIcon.vue';
import EmailVerifyDialog from '@/components/EmailVerifyDialog.vue';
import OrderConfirmDialog from '@/components/OrderConfirmDialog.vue';
import PaymentDialog from '@/components/PaymentDialog.vue';
import ProductIcon from '@/components/ProductIcon.vue';
import ProductNoticeDialog from '@/components/ProductNoticeDialog.vue';
import SliderCaptchaDialog from '@/components/SliderCaptchaDialog.vue';
import { getProductDetail } from '@/data/productDetails';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import { fmtPrice, PAYMENT_LABEL } from '@/utils/format';

const NOTICE_KEY = 'ai-gpt-notice:v1';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = useAppStore();
const user = useUserStore();
const orders = useOrdersStore();
const ui = useUiStore();
const route = useRoute();

const skuId = ref<number | null>(null);
const quantity = ref(1);
const payMethods = computed<PayMethod[]>(() => (app.isDemo ? ['alipay', 'wechat'] : app.payMethods));
const paymentMethod = ref<PayMethod>('alipay');
const initializedId = ref<number | null>(null);

const noticeOpen = ref(false);

const emailInput = ref('');
const emailError = ref('');
const sendBusy = ref(false);
const switchingEmail = ref(false);
const emailBoxRef = ref<HTMLElement | null>(null);
const emailInputRef = ref<HTMLInputElement | null>(null);

const captchaOpen = ref(false);
const captchaEmail = ref('');

const verifyOpen = ref(false);
const verifyEmail = ref('');
const devCode = ref('');
const cooldown = ref(60);
const expiresIn = ref(600);

const preview = ref<PreviewResult | null>(null);
const previewLoading = ref(false);
const previewError = ref('');
let previewSeq = 0;

const claimingPlan = ref<number | null>(null);

const confirmOpen = ref(false);
const creating = ref(false);
const confirmError = ref('');

const paymentOpen = ref(false);
const payOrder = ref<Order | null>(null);
const payPayment = ref<PaymentInfo | null>(null);

const upgradeSession = ref('');
const upgradeChecking = ref(false);
const upgradeError = ref('');
const upgradeQuote = ref<UpgradeQuote | null>(null);
const upgradeTextareaRef = ref<HTMLTextAreaElement | null>(null);

const product = computed<Product | null>(() => {
  if (!app.catalog) return null;
  return app.findProduct(String(route.params.id ?? ''));
});

const selectedSku = computed<Sku | null>(() => {
  const p = product.value;
  if (!p) return null;
  return p.skus.find(s => s.id === skuId.value) || p.skus[0] || null;
});

const isUpgrade = computed(() => product.value?.kind === 'upgrade');
const detail = computed(() => getProductDetail(product.value?.detailKey, { demo: app.isDemo }));
const limit = computed(() => Math.max(1, Number(product.value?.limitPerOrder) || 1));

const couponEligible = computed(() => {
  const p = product.value;
  if (!p || p.soldOut) return false;
  return p.kind === 'subscription' || p.kind === 'upgrade';
});
const benefitEligible = computed(() => couponEligible.value);

type TopCoupon = {
  state: 'applied' | 'claimable' | 'none';
  plan: CouponPlan;
  discount: number;
};

const orderPrice = computed(() => {
  const s = selectedSku.value;
  return s ? s.price * quantity.value : 0;
});

// 顶部只展示当前订单最合适的一张券：已抵扣 > 可领取 > 暂无可用
const topCoupon = computed<TopCoupon | null>(() => {
  if (!couponEligible.value) return null;
  const plans = app.couponPlans.filter(p => p.enabled !== false);
  if (!plans.length) return null;
  const applied = preview.value?.coupon;
  if (applied) {
    const plan = plans.find(p => p.id === applied.planId) ?? {
      id: applied.planId, kind: 'manual' as const, name: applied.name,
      discount: applied.discount, threshold: applied.threshold,
      validDays: 0, stackable: false, note: '', description: '',
    };
    return { state: 'applied', plan, discount: applied.discount };
  }
  const price = orderPrice.value;
  const owned = plans
    .filter(p => price >= p.threshold && user.couponForPlan(p.id)?.state === 'available')
    .sort((a, b) => b.discount - a.discount || a.threshold - b.threshold)[0];
  if (owned) return { state: 'applied', plan: owned, discount: owned.discount };
  const claimable = plans
    .filter(p => price >= p.threshold && !user.couponForPlan(p.id) && !(p.kind === 'newcomer' && user.loggedIn))
    .sort((a, b) => b.discount - a.discount || a.threshold - b.threshold || (a.kind === 'newcomer' ? -1 : 1))[0];
  if (claimable) return { state: 'claimable', plan: claimable, discount: claimable.discount };
  const fallback = [...plans].sort((a, b) => a.threshold - b.threshold || b.discount - a.discount)[0];
  return { state: 'none', plan: fallback, discount: fallback.discount };
});

const topCouponCta = computed(() => {
  const item = topCoupon.value;
  if (!item || item.state !== 'claimable') return '';
  if (!user.loggedIn) return item.plan.kind === 'newcomer' ? '认证领取' : '登录领取';
  return '领取';
});

function onTopCouponClick() {
  const item = topCoupon.value;
  if (!item || item.state !== 'claimable') return;
  claimPlan(item.plan);
}

const catalogLoading = computed(() => app.loading && !app.catalog);
const catalogFailed = computed(() => !!app.loadError && !app.catalog);
const notFound = computed(() => !!app.catalog && !product.value);

const redirectPath = computed(() => route.fullPath);

function readNoticeSeen(): boolean {
  try {
    return sessionStorage.getItem(NOTICE_KEY) === '1';
  } catch {
    return false;
  }
}

function stockClass(stock: string): string {
  if (stock === '非常多' || stock === '充足') return 'tag--success';
  if (stock === '紧张') return 'tag--amber';
  return 'tag--gray';
}

onMounted(() => {
  app.loadCatalog(true).catch(() => { /* 页面内展示错误 */ });
});

// 移动端底部固定提交栏：页面内提交订单按钮进入视口后自动隐藏，避免重复显示
const submitBtnRef = ref<HTMLElement | null>(null);
const inlineSubmitVisible = ref(false);
let submitObserver: IntersectionObserver | null = null;

function stopSubmitObserver() {
  submitObserver?.disconnect();
  submitObserver = null;
  inlineSubmitVisible.value = false;
}

watch(submitBtnRef, el => {
  stopSubmitObserver();
  if (!el || typeof IntersectionObserver === 'undefined') return;
  submitObserver = new IntersectionObserver(entries => {
    const entry = entries[0];
    if (entry) inlineSubmitVisible.value = entry.isIntersecting;
  }, { threshold: 0.01 });
  submitObserver.observe(el);
});

onBeforeUnmount(stopSubmitObserver);

// 商品切换时重置本地选择状态
watch(product, p => {
  if (!p) return;
  if (initializedId.value === p.id) return;
  initializedId.value = p.id;
  skuId.value = p.kind === 'upgrade' ? null : (p.skus[0]?.id ?? null);
  quantity.value = 1;
  paymentMethod.value = payMethods.value[0] ?? 'alipay';
  emailError.value = '';
  preview.value = null;
  previewError.value = '';
  upgradeSession.value = '';
  upgradeChecking.value = false;
  upgradeError.value = '';
  upgradeQuote.value = null;
  document.title = p.pageTitle ? `${p.pageTitle}｜AI云充` : `${p.title}｜AI云充`;
  if (!p.soldOut && !readNoticeSeen()) noticeOpen.value = true;
}, { immediate: true });

watch(noticeOpen, value => {
  if (!value) {
    try {
      sessionStorage.setItem(NOTICE_KEY, '1');
    } catch {
      /* ignore */
    }
  }
});

// 支付渠道配置变化时（如真实模式仅开通一种渠道），保证当前选中项可用
watch(payMethods, list => {
  if (list.length && !list.includes(paymentMethod.value)) paymentMethod.value = list[0];
}, { immediate: true });

// 算价：SKU / 数量 / 登录态 / 优惠券与权益卡变化时刷新
const previewKey = computed(() => {
  const p = product.value;
  const s = selectedSku.value;
  if (!p || !s || p.soldOut) return '';
  if (p.kind === 'upgrade' && !upgradeQuote.value) return '';
  const coupons = user.coupons
    .filter(c => c.state === 'available')
    .map(c => c.id)
    .sort()
    .join(',');
  const benefits = user.benefits
    .filter(b => b.active)
    .map(b => `${b.id}:${b.remainingUses}:${b.expiresAt}`)
    .join(',');
  return `${p.id}|${s.id}|${quantity.value}|${user.user?.id || ''}|${coupons}|${benefits}`;
});

async function refreshPreview() {
  const p = product.value;
  const s = selectedSku.value;
  if (!p || !s || p.soldOut || (p.kind === 'upgrade' && !upgradeQuote.value)) {
    previewSeq++;
    preview.value = null;
    previewLoading.value = false;
    previewError.value = '';
    return;
  }
  const seq = ++previewSeq;
  previewLoading.value = true;
  previewError.value = '';
  try {
    const res = await orders.preview({ productId: p.id, skuId: s.id, quantity: quantity.value });
    if (seq !== previewSeq) return;
    preview.value = res;
  } catch (err) {
    if (seq !== previewSeq) return;
    previewError.value = errorMessage(err, '价格计算失败，请稍后重试');
  } finally {
    if (seq === previewSeq) previewLoading.value = false;
  }
}

watch(previewKey, () => { refreshPreview(); }, { immediate: true });

// 数量步进
watch(limit, max => {
  if (quantity.value > max) quantity.value = max;
});

function selectSku(sku: Sku) {
  if (skuId.value === sku.id) return;
  skuId.value = sku.id;
}

function changeQty(delta: number) {
  quantity.value = Math.min(limit.value, Math.max(1, quantity.value + delta));
}

// 优惠券领取
function scrollToEmail() {
  emailBoxRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  nextTick(() => {
    window.setTimeout(() => emailInputRef.value?.focus(), 260);
  });
}

async function claimPlan(plan: CouponPlan) {
  if (!user.loggedIn || plan.kind === 'newcomer') {
    scrollToEmail();
    if (user.loggedIn && plan.kind === 'newcomer') ui.toast('新人券为首次认证自动发放，当前账号已领取过', 'info');
    return;
  }
  if (claimingPlan.value !== null) return;
  claimingPlan.value = plan.id;
  try {
    const res = await user.claimCoupon(plan.id);
    ui.toast(res.state === 'CLAIMED' ? `领取成功：${plan.name} 满${plan.threshold}减${plan.discount}` : '你已拥有这张优惠券', res.state === 'CLAIMED' ? 'success' : 'info');
  } catch (err) {
    ui.toast(errorMessage(err, '领取失败，请稍后重试'), 'error');
  } finally {
    claimingPlan.value = null;
  }
}

// 邮箱认证
function sendVerifyCode() {
  if (sendBusy.value) return;
  const clean = emailInput.value.trim();
  emailError.value = '';
  if (!clean) {
    emailError.value = '请输入邮箱地址';
    emailInputRef.value?.focus();
    return;
  }
  if (!EMAIL_RE.test(clean)) {
    emailError.value = '邮箱格式不正确，请检查后重试';
    emailInputRef.value?.focus();
    return;
  }
  captchaEmail.value = clean;
  captchaOpen.value = true;
}

async function onCaptchaVerified(ticket: string) {
  if (sendBusy.value) return;
  sendBusy.value = true;
  try {
    const res = await user.sendCode(captchaEmail.value, 'checkout', ticket);
    captchaOpen.value = false;
    verifyEmail.value = res.email;
    devCode.value = res.devCode || '';
    cooldown.value = res.cooldown;
    expiresIn.value = res.expiresIn;
    verifyOpen.value = true;
  } catch (err) {
    captchaOpen.value = false;
    emailError.value = errorMessage(err, '验证码发送失败，请稍后重试');
  } finally {
    sendBusy.value = false;
  }
}

function onVerified(res: { newcomerGranted?: boolean; registered?: boolean }) {
  emailInput.value = '';
  emailError.value = '';
  if (res.newcomerGranted) ui.toast('邮箱认证成功，新人券已发放到账户', 'success', 3000);
  else ui.toast('邮箱认证成功', 'success');
}

async function switchEmail() {
  if (switchingEmail.value) return;
  switchingEmail.value = true;
  try {
    await user.logout();
    orders.reset();
    emailInput.value = '';
    upgradeQuote.value = null;
    upgradeSession.value = '';
    upgradeError.value = '';
    skuId.value = null;
    ui.toast('已退出当前邮箱，可重新认证', 'info');
    nextTick(() => emailInputRef.value?.focus());
  } finally {
    switchingEmail.value = false;
  }
}

// 自助升级：核验 Session 与地区报价
async function queryUpgrade() {
  const p = product.value;
  if (!p || p.kind !== 'upgrade' || upgradeChecking.value) return;
  if (!user.loggedIn) {
    emailError.value = '请先完成邮箱认证后再查询升级信息';
    scrollToEmail();
    return;
  }
  const session = upgradeSession.value.trim();
  if (!session) {
    upgradeError.value = '请粘贴完整 Session JSON 后再查询';
    upgradeTextareaRef.value?.focus();
    return;
  }
  upgradeChecking.value = true;
  upgradeError.value = '';
  try {
    const res = await orders.quoteUpgrade({ productId: p.id, session });
    if (product.value?.id !== p.id) return;
    upgradeQuote.value = res;
    const opt = res.options[0];
    if (opt) skuId.value = opt.skuId;
    quantity.value = 1;
    ui.toast(`升级信息核验成功：当前 ${res.currentPlan}，剩余 ${res.remainingDays} 天`, 'success', 3000);
  } catch (err) {
    upgradeQuote.value = null;
    upgradeError.value = errorMessage(err, '升级信息查询失败，请稍后重试');
  } finally {
    upgradeChecking.value = false;
  }
}

function selectUpgradeOption(id: number) {
  if (skuId.value === id) return;
  skuId.value = id;
}

function resetUpgradeQuote() {
  upgradeQuote.value = null;
  upgradeError.value = '';
  skuId.value = null;
  quantity.value = 1;
  nextTick(() => upgradeTextareaRef.value?.focus());
}

// 下单
function submitOrder() {
  const p = product.value;
  if (!p || p.soldOut) return;
  if (p.kind === 'upgrade' && !upgradeQuote.value) {
    ui.toast('请先粘贴 Session 并查询升级信息', 'info');
    return;
  }
  if (!user.loggedIn) {
    emailError.value = '请先完成邮箱认证后再提交订单';
    scrollToEmail();
    return;
  }
  if (!selectedSku.value || !preview.value) {
    if (previewError.value) refreshPreview();
    return;
  }
  confirmError.value = '';
  confirmOpen.value = true;
}

async function createFromConfirm(payload: { redeemMode: 'now' | 'later'; session?: string }) {
  const p = product.value;
  const s = selectedSku.value;
  if (!p || !s || creating.value) return;
  creating.value = true;
  confirmError.value = '';
  try {
    const res = await orders.createOrder({
      productId: p.id,
      skuId: s.id,
      quantity: quantity.value,
      paymentMethod: paymentMethod.value,
      redeemMode: payload.redeemMode,
      session: payload.session,
    });
    confirmOpen.value = false;
    payOrder.value = res.order;
    payPayment.value = res.payment ?? null;
    paymentOpen.value = true;
    if (!res.payment) ui.toast('订单已自动完成', 'success');
    await user.refreshMe();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      user.clearLocal();
      confirmError.value = '邮箱身份已失效，请重新认证邮箱后再提交。';
    } else {
      confirmError.value = errorMessage(err, '订单创建失败，请稍后重试');
    }
  } finally {
    creating.value = false;
  }
}

function onPaymentOrder(order: Order) {
  payOrder.value = order;
}

async function onPaid() {
  await user.refreshMe();
}

async function onCancelled() {
  await user.refreshMe();
}
</script>

<template>
  <div class="product-page shell">
    <!-- 加载中 -->
    <div v-if="catalogLoading" class="state-card card" aria-busy="true">
      <span class="state-spinner" />
      <strong>正在加载商品信息…</strong>
    </div>

    <!-- 加载失败 -->
    <div v-else-if="catalogFailed" class="state-card card">
      <span class="state-icon state-icon--muted"><AppIcon name="info" :size="26" /></span>
      <strong>商品信息加载失败</strong>
      <p>{{ app.loadError }}</p>
      <button type="button" class="btn btn-primary" @click="app.loadCatalog(true).catch(() => {})">重新加载</button>
    </div>

    <!-- 商品不存在 -->
    <div v-else-if="notFound" class="state-card card">
      <span class="state-icon state-icon--muted"><AppIcon name="search" :size="26" /></span>
      <strong>没有找到这个商品</strong>
      <p>商品可能已下架或链接有误，返回首页看看其他 GPT 订阅服务吧。</p>
      <RouterLink to="/" class="btn btn-primary">返回首页</RouterLink>
    </div>

    <!-- 商品详情 -->
    <template v-else-if="product && selectedSku">
      <nav class="breadcrumb" aria-label="面包屑">
        <RouterLink to="/">首页</RouterLink>
        <AppIcon name="chevron-right" :size="14" />
        <RouterLink :to="{ path: '/', query: { c: product.category } }">{{ product.category }}</RouterLink>
        <AppIcon name="chevron-right" :size="14" />
        <span>{{ product.title }}</span>
      </nav>

      <div class="detail-top">
        <!-- 左：商品展示 -->
        <section class="media-col">
          <div class="media-card card">
            <span v-if="product.corner" class="media-corner">{{ product.corner }}</span>
            <div class="media-stage" :class="`media-stage--${product.icon}`">
              <span class="stage-ring stage-ring--1" aria-hidden="true" />
              <span class="stage-ring stage-ring--2" aria-hidden="true" />
              <span class="stage-icon">
                <ProductIcon :icon="product.icon" :size="150" />
              </span>
            </div>
            <div v-if="!isUpgrade" class="media-meta">
              <h1 class="media-title">{{ product.title }}</h1>
              <div v-if="product.badges.length" class="media-tags">
                <span
                  v-for="(badge, index) in product.badges"
                  :key="badge"
                  class="tag"
                  :class="['tag--purple', 'tag--teal', 'tag--amber', 'tag--blue'][index % 4]"
                >{{ badge }}</span>
              </div>
              <p class="media-desc">{{ product.desc }}</p>
              <div v-if="product.chips?.length" class="media-chips">
                <span v-for="chip in product.chips" :key="chip">
                  <AppIcon name="check" :size="13" />
                  {{ chip }}
                </span>
              </div>
            </div>
          </div>

          <div v-if="!isUpgrade" class="trust-row">
            <div class="trust-item card">
              <span class="trust-icon trust-icon--purple"><AppIcon name="zap" :size="18" /></span>
              <strong>自动兑换</strong>
              <small>提交 Session 后自动充值</small>
            </div>
            <div class="trust-item card">
              <span class="trust-icon trust-icon--teal"><AppIcon name="shield" :size="18" /></span>
              <strong>失败退款</strong>
              <small>充值失败自动原路退回</small>
            </div>
            <div class="trust-item card">
              <span class="trust-icon trust-icon--amber"><AppIcon name="headset" :size="18" /></span>
              <strong>30 天质保</strong>
              <small>掉订阅可申请售后</small>
            </div>
          </div>
        </section>

        <!-- 右：下单面板 -->
        <section class="buy-col">
          <div class="buy-panel card">
            <div class="buy-head">
              <div class="buy-title-row">
                <h2>{{ product.title }}</h2>
                <span v-if="product.corner" class="buy-corner">{{ product.corner }}</span>
              </div>
              <div class="buy-tags">
                <span
                  v-for="(badge, index) in product.badges"
                  :key="badge"
                  class="tag"
                  :class="['tag--purple', 'tag--teal', 'tag--amber', 'tag--blue'][index % 4]"
                >{{ badge }}</span>
              </div>
              <p v-if="!isUpgrade" class="buy-desc">{{ product.desc }}</p>
            </div>

            <div class="price-band">
              <div class="price-main">
                <div v-if="isUpgrade" class="price-row">
                  <strong class="price-num price-num--text">{{ product.priceText || '动态报价' }}</strong>
                  <span class="price-unit">{{ product.unit || selectedSku.unit || '/月' }}</span>
                </div>
                <div v-else class="price-row">
                  <template v-if="product.soldOut && product.priceText">
                    <strong class="price-num price-num--text">{{ product.priceText }}</strong>
                  </template>
                  <template v-else>
                    <span class="price-cur">¥</span>
                    <strong class="price-num">{{ fmtPrice(selectedSku.price) }}</strong>
                    <span v-if="selectedSku.unit || product.unit" class="price-unit">{{ selectedSku.unit || product.unit }}</span>
                  </template>
                  <span v-if="product.priceText && !product.soldOut" class="tag tag--purple">{{ product.priceText }}</span>
                  <span v-if="product.soldOut" class="tag tag--amber">暂时缺货</span>
                </div>
              </div>

              <!-- 顶部优惠摘要：只展示最合适的券与权益入口 -->
              <div
                v-if="!product.soldOut && (!isUpgrade || upgradeQuote) && (topCoupon || (benefitEligible && product.kind !== 'benefit-card'))"
                class="top-offers"
              >
                <button
                  v-if="topCoupon"
                  type="button"
                  class="top-offer top-offer--coupon"
                  :class="[`is-${topCoupon.state}`]"
                  :disabled="topCoupon.state !== 'claimable' || claimingPlan === topCoupon.plan.id"
                  @click="onTopCouponClick"
                >
                  <span class="to-badge">券</span>
                  <span class="to-info">
                    <strong v-if="topCoupon.state === 'applied'">{{ topCoupon.plan.name }} 已减{{ topCoupon.discount }}元</strong>
                    <strong v-else-if="topCoupon.state === 'claimable'">{{ topCoupon.plan.name }} 立减{{ topCoupon.discount }}元</strong>
                    <strong v-else>暂无可用优惠券</strong>
                    <small v-if="topCoupon.state === 'applied'">已使用满{{ topCoupon.plan.threshold }}减{{ topCoupon.plan.discount }}元 优惠券</small>
                    <small v-else-if="topCoupon.state === 'claimable'">满{{ topCoupon.plan.threshold }}减{{ topCoupon.plan.discount }}元 优惠券</small>
                    <small v-else>满{{ topCoupon.plan.threshold }}减{{ topCoupon.plan.discount }}元 优惠券</small>
                  </span>
                  <span v-if="topCouponCta" class="to-cta">
                    {{ claimingPlan === topCoupon.plan.id ? '领取中…' : topCouponCta }}
                  </span>
                </button>

                <template v-if="benefitEligible && product.kind !== 'benefit-card'">
                  <RouterLink
                    v-if="!user.activeBenefit"
                    to="/p/6"
                    class="top-offer top-offer--benefit"
                  >
                    <span class="to-badge to-badge--benefit">惠</span>
                    <span class="to-info">
                      <strong>暂无可用优惠权益</strong>
                      <small>优惠权益下单 · 立减¥20</small>
                    </span>
                    <span class="to-cta to-cta--amber">获取优惠权益</span>
                  </RouterLink>
                  <div v-else class="top-offer top-offer--benefit is-applied">
                    <span class="to-badge to-badge--benefit">惠</span>
                    <span class="to-info">
                      <strong>20 元优惠权益卡</strong>
                      <small>{{ user.activeBenefit.role === 'shared' ? '好友分享' : '已生效' }} · 本单立减 ¥20 · 剩 {{ user.activeBenefit.remainingUses }} 次</small>
                    </span>
                  </div>
                </template>
              </div>
            </div>

            <p v-if="isUpgrade" class="upgrade-note">
              <AppIcon name="info" :size="15" />
              <span>目前仅支持非区（菲律宾）卡充订阅，在同一账号上升级更高套餐。</span>
            </p>

            <!-- 规格选择 -->
            <div v-if="!isUpgrade" class="block">
              <div class="block-head">
                <h3>选择规格</h3>
                <span>当前：{{ selectedSku.name }}</span>
              </div>
              <div class="sku-grid" :class="{ 'sku-grid--single': product.skus.length === 1 }" role="radiogroup" aria-label="选择规格">
                <button
                  v-for="sku in product.skus"
                  :key="sku.id"
                  type="button"
                  class="sku-card"
                  :class="{ 'is-active': sku.id === selectedSku.id }"
                  role="radio"
                  :aria-checked="sku.id === selectedSku.id"
                  @click="selectSku(sku)"
                >
                  <span class="sku-check"><AppIcon name="check" :size="12" /></span>
                  <span class="sku-top">
                    <strong>{{ sku.name }}</strong>
                    <span class="sku-price">¥{{ fmtPrice(sku.price) }}</span>
                  </span>
                  <span class="sku-stock" :class="stockClass(sku.stock)">库存 {{ sku.stock }}</span>
                  <small v-if="sku.note" class="sku-note">{{ sku.note }}</small>
                </button>
              </div>
              <p v-if="selectedSku.note" class="sku-tip">
                <AppIcon name="info" :size="14" />
                <span>{{ selectedSku.note }} · 每单限购 {{ limit }} 份</span>
              </p>
            </div>

            <!-- 即将开放 / 缺货 -->
            <div v-if="product.soldOut" class="soldout-box">
              <span class="soldout-icon"><AppIcon name="clock" :size="20" /></span>
              <div>
                <strong>{{ product.priceText || '暂时缺货' }}</strong>
                <p>该商品尚未开放或暂时缺货，暂时无法下单。可以先看看其他在售商品，或收藏本页等待开放。</p>
              </div>
            </div>

            <template v-else>
              <!-- 步骤 1：认证邮箱 -->
              <div ref="emailBoxRef" class="block step-block">
                <div class="block-head">
                  <h3><span class="step-no">1</span> {{ isUpgrade ? '认证邮箱' : '认证通知邮箱' }}</h3>
                  <span>{{ isUpgrade ? '订单与优惠券将同步您的邮箱内' : '用于接收订单通知与售后' }}</span>
                </div>

                <div v-if="user.loggedIn" class="verified-box">
                  <span class="verified-icon"><AppIcon name="check" :size="16" /></span>
                  <div class="verified-info">
                    <small>通知邮箱</small>
                    <strong>{{ user.user?.email }}</strong>
                  </div>
                  <span class="tag tag--success">已认证</span>
                  <button type="button" class="link verified-switch" :disabled="switchingEmail" @click="switchEmail">
                    {{ switchingEmail ? '处理中…' : '切换' }}
                  </button>
                </div>

                <template v-else>
                  <div class="email-row" :class="{ 'has-error': !!emailError }">
                    <input
                      ref="emailInputRef"
                      v-model="emailInput"
                      class="email-input"
                      type="email"
                      inputmode="email"
                      autocomplete="email"
                      placeholder="请输入常用邮箱，如 name@example.com"
                      aria-label="通知邮箱"
                      :disabled="sendBusy"
                      @keydown.enter.prevent="sendVerifyCode"
                      @input="emailError = ''"
                    >
                    <button type="button" class="btn btn-primary send-btn" :disabled="sendBusy" @click="sendVerifyCode">
                      {{ sendBusy ? '发送中…' : '发送验证码' }}
                    </button>
                  </div>
                  <p v-if="emailError" class="field-error" role="alert">{{ emailError }}</p>
                  <p v-else class="email-hint">
                    <AppIcon name="info" :size="13" />
                    <span>仅用于订单通知；发送验证码前需完成滑块安全验证，首次认证自动赠送新人券（满 100 减 10）。</span>
                  </p>
                </template>
              </div>

              <!-- 自助升级：Session 核验 -->
              <template v-if="isUpgrade">
                <div class="block upgrade-block">
                  <div class="upgrade-guides">
                    <div class="guide-row">
                      <span class="guide-no">1</span>
                      <div class="guide-info">
                        <strong>登录需要升级的 ChatGPT 账号</strong>
                        <p>确认当前登录的就是本次需要升级的账号。</p>
                      </div>
                      <a class="guide-link" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">
                        打开 ChatGPT
                        <AppIcon name="chevron-right" :size="13" />
                      </a>
                    </div>
                    <div class="guide-row">
                      <span class="guide-no">2</span>
                      <div class="guide-info">
                        <strong>复制完整 Session JSON</strong>
                        <p>全选并复制全部内容，粘贴到下方。</p>
                      </div>
                      <a class="guide-link" href="https://chatgpt.com/api/auth/session" target="_blank" rel="noopener noreferrer">
                        获取 Session
                        <AppIcon name="chevron-right" :size="13" />
                      </a>
                    </div>
                  </div>

                  <label class="session-label" for="upgrade-session">ChatGPT Session JSON</label>
                  <textarea
                    id="upgrade-session"
                    ref="upgradeTextareaRef"
                    v-model="upgradeSession"
                    class="session-input"
                    rows="4"
                    placeholder="请粘贴完整 Session JSON"
                    spellcheck="false"
                    :disabled="upgradeChecking"
                    @input="upgradeError = ''"
                  />
                  <p class="email-hint">
                    <AppIcon name="info" :size="13" />
                    <span>资料仅用于核对与本次升级。查询成功后加密保留，付款后沿原账号办理；无需提供密码或验证码。</span>
                  </p>
                  <p v-if="upgradeError" class="field-error" role="alert">{{ upgradeError }}</p>

                  <button
                    type="button"
                    class="btn btn-primary btn-block upgrade-query-btn"
                    :disabled="upgradeChecking"
                    @click="queryUpgrade"
                  >{{ upgradeChecking ? '正在查询升级信息…' : '查询升级信息' }}</button>

                  <p class="upgrade-tip">升级成功后，可在「我的订单」申请开票。开票服务费（8%）另付。</p>
                  <p class="upgrade-safe">
                    <AppIcon name="shield" :size="13" />
                    <span>安全提示：办理和兑换都不需要提供账号密码、验证码或其他敏感凭证。</span>
                  </p>
                </div>

                <div v-if="upgradeQuote" class="block upgrade-result">
                  <div class="block-head">
                    <h3><span class="step-no">2</span> 升级信息核验结果</h3>
                    <button type="button" class="link" :disabled="upgradeChecking" @click="resetUpgradeQuote">重新查询</button>
                  </div>
                  <dl class="quote-grid">
                    <div><dt>升级账号</dt><dd>{{ upgradeQuote.account }}</dd></div>
                    <div><dt>当前订阅</dt><dd>{{ upgradeQuote.currentPlan }}</dd></div>
                    <div><dt>所在地区</dt><dd>{{ upgradeQuote.region }}</dd></div>
                    <div><dt>剩余会员</dt><dd class="quote-strong">{{ upgradeQuote.remainingDays }} 天</dd></div>
                  </dl>
                  <p class="quote-tip">
                    <AppIcon name="info" :size="14" />
                    <span>已按剩余 {{ upgradeQuote.remainingDays }} 天抵扣前会员费用，升级成功后从充值当天起重新计算 {{ upgradeQuote.cycleDays }} 天全新周期。</span>
                  </p>

                  <div class="block-head upgrade-option-head">
                    <h3>同地区可升级套餐</h3>
                    <span>当前：{{ upgradeQuote.targetPlan }}</span>
                  </div>
                  <div class="sku-grid" :class="{ 'sku-grid--single': upgradeQuote.options.length === 1 }" role="radiogroup" aria-label="选择升级套餐">
                    <button
                      v-for="opt in upgradeQuote.options"
                      :key="opt.skuId"
                      type="button"
                      class="sku-card"
                      :class="{ 'is-active': opt.skuId === selectedSku.id }"
                      role="radio"
                      :aria-checked="opt.skuId === selectedSku.id"
                      @click="selectUpgradeOption(opt.skuId)"
                    >
                      <span class="sku-check"><AppIcon name="check" :size="12" /></span>
                      <span class="sku-top">
                        <strong>{{ opt.name }}</strong>
                        <span class="sku-price">¥{{ fmtPrice(opt.price) }}</span>
                      </span>
                      <span class="sku-stock" :class="stockClass(opt.stock)">库存 {{ opt.stock }}</span>
                      <small v-if="opt.note" class="sku-note">{{ opt.note }}</small>
                    </button>
                  </div>
                </div>
              </template>

              <!-- 步骤 2：支付方式与数量 -->
              <div v-if="!isUpgrade || upgradeQuote" class="block step-block">
                <div class="block-head">
                  <h3><span class="step-no">{{ isUpgrade ? 3 : 2 }}</span> 支付方式与数量</h3>
                  <span>{{ app.isDemo ? '演示支付，不会真实扣款' : '支付成功后自动进入充值流程' }}</span>
                </div>

                <div class="pay-row">
                  <div class="pay-tabs" role="radiogroup" aria-label="支付方式">
                    <button
                      v-for="method in payMethods"
                      :key="method"
                      type="button"
                      class="pay-tab"
                      :class="[`pay-tab--${method}`, { 'is-active': paymentMethod === method }]"
                      role="radio"
                      :aria-checked="paymentMethod === method"
                      @click="paymentMethod = method"
                    >
                      <span class="pay-dot" />
                      {{ PAYMENT_LABEL[method] }}
                    </button>
                    <span v-if="!payMethods.length" class="pay-unavailable">在线收款渠道暂未开通</span>
                  </div>

                  <div class="qty-box">
                    <span class="qty-label">数量</span>
                    <div class="qty-stepper">
                      <button type="button" aria-label="减少数量" :disabled="quantity <= 1" @click="changeQty(-1)">
                        <AppIcon name="minus" :size="15" />
                      </button>
                      <span class="qty-value">{{ quantity }}</span>
                      <button type="button" aria-label="增加数量" :disabled="quantity >= limit" @click="changeQty(1)">
                        <AppIcon name="plus" :size="15" />
                      </button>
                    </div>
                    <span class="qty-limit">限购 {{ limit }} 份</span>
                  </div>
                </div>
                <p class="pay-tip">
                  <AppIcon name="info" :size="14" />
                  <span>兑换成功后，可在「我的订单」申请开票。开票服务费（8%）另付。</span>
                </p>
              </div>
            </template>

            <!-- 金额明细 -->
            <div v-if="!product.soldOut && (!isUpgrade || upgradeQuote)" class="preview-box" :class="{ 'is-loading': previewLoading }">
              <div v-if="previewError && !preview" class="preview-error">
                <span>{{ previewError }}</span>
                <button type="button" class="link" @click="refreshPreview">重试</button>
              </div>
              <template v-else-if="preview">
                <div class="pv-line">
                  <span>商品金额</span>
                  <span>¥{{ fmtPrice(preview.subtotal) }}</span>
                </div>
                <div class="pv-line" :class="{ 'pv-line--minus': preview.couponDiscount > 0 }">
                  <span>
                    优惠券
                    <small v-if="preview.coupon">{{ preview.coupon.name }} · 满{{ preview.coupon.threshold }}减{{ preview.coupon.discount }}</small>
                    <small v-else-if="!couponEligible">本商品不参与满减券</small>
                    <small v-else-if="!user.loggedIn">认证邮箱后自动匹配</small>
                    <small v-else>暂无满足门槛的可用券</small>
                  </span>
                  <span>{{ preview.couponDiscount > 0 ? `-¥${fmtPrice(preview.couponDiscount)}` : '—' }}</span>
                </div>
                <div class="pv-line" :class="{ 'pv-line--minus': preview.benefitDiscount > 0 }">
                  <span>
                    优惠权益卡
                    <small v-if="preview.benefit">立减 {{ preview.benefit.discount }} 元 · 本单使用 1 次（剩 {{ preview.benefit.remainingUses }} 次）</small>
                    <small v-else-if="!benefitEligible">本商品不参与权益卡抵扣</small>
                    <small v-else-if="!user.loggedIn">购卡后每单立减 20 元</small>
                    <small v-else>暂无可用权益卡，<RouterLink to="/p/6" class="pv-link">去购买</RouterLink></small>
                  </span>
                  <span>{{ preview.benefitDiscount > 0 ? `-¥${fmtPrice(preview.benefitDiscount)}` : '—' }}</span>
                </div>
                <div class="pv-line pv-line--total">
                  <span>应付金额</span>
                  <strong>¥{{ fmtPrice(preview.total) }}</strong>
                </div>
                <ul v-if="preview.notes.length" class="pv-notes">
                  <li v-for="note in preview.notes" :key="note">
                    <AppIcon name="info" :size="13" />
                    <span>{{ note }}</span>
                  </li>
                </ul>
              </template>
              <div v-else class="preview-skeleton">
                <span class="sk-line" />
                <span class="sk-line" />
                <span class="sk-line sk-line--short" />
              </div>
            </div>

            <!-- 提交按钮 -->
            <template v-if="!product.soldOut && (!isUpgrade || upgradeQuote)">
              <p v-if="!user.loggedIn" class="submit-hint">
                <AppIcon name="lock" :size="14" />
                <span>提交订单前请先完成邮箱认证，认证后自动匹配优惠并支持订单查询。</span>
              </p>
              <button
                ref="submitBtnRef"
                type="button"
                class="btn btn-primary btn-lg btn-block submit-btn"
                :disabled="previewLoading || !preview"
                @click="submitOrder"
              >
                <template v-if="previewError && !preview">价格计算失败，请重试</template>
                <template v-else-if="!preview">正在计算价格…</template>
                <template v-else-if="preview.total <= 0">免费领取 · 立即下单</template>
                <template v-else>
                  提交订单 · 应付 ¥{{ fmtPrice(preview.total) }}
                </template>
              </button>
              <p class="submit-safe">
                <AppIcon name="shield" :size="13" />
                <span>安全提示：本店不会索要账号密码或邮箱验证码，充值仅需订单中提交的 Session。</span>
              </p>
            </template>
          </div>

          <!-- 移动端首屏固定提交栏（页面内提交按钮可见时隐藏） -->
          <div
            v-if="!product.soldOut && (!isUpgrade || upgradeQuote)"
            class="mobile-submit-bar"
            :class="{ 'is-hidden': inlineSubmitVisible }"
            :aria-hidden="inlineSubmitVisible"
          >
            <div class="msb-price">
              <small>应付金额</small>
              <strong v-if="preview">¥{{ fmtPrice(preview.total) }}</strong>
              <strong v-else>—</strong>
            </div>
            <button
              type="button"
              class="btn btn-primary msb-btn"
              :disabled="previewLoading || !preview"
              @click="submitOrder"
            >
              <template v-if="previewError && !preview">价格计算失败</template>
              <template v-else-if="!preview">正在计算价格…</template>
              <template v-else-if="preview.total <= 0">免费领取</template>
              <template v-else>提交订单</template>
            </button>
          </div>
        </section>
      </div>

      <!-- 商品详情 -->
      <section class="detail-card card">
        <div class="detail-head">
          <span class="detail-head-icon"><AppIcon name="book" :size="20" /></span>
          <div>
            <h2>商品详情</h2>
            <p>{{ isUpgrade ? '购买前请务必了解以下商品详情，下单后即默认已了解并同意详情内容' : '下单前请务必了解以下商品详情，下单后即默认已了解并同意详情内容' }}</p>
          </div>
        </div>

        <article
          v-for="(block, blockIndex) in detail.blocks"
          :key="blockIndex"
          class="detail-block"
          :class="block.tone && block.tone !== 'default' ? `detail-block--${block.tone}` : ''"
        >
          <h3 v-if="block.title" :class="block.titleTone ? `detail-h--${block.titleTone}` : ''">{{ block.title }}</h3>

          <template v-for="(row, rowIndex) in block.rich || []" :key="`r-${rowIndex}`">
            <p v-if="row.kind === 'item'" class="detail-r detail-r--item">
              <span class="detail-dot" />
              <span>
                <template v-for="(part, partIndex) in row.parts" :key="partIndex">
                  <a
                    v-if="part.href"
                    :href="part.href"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="detail-link"
                    :class="[part.tone ? `detail-t--${part.tone}` : '', { 'is-bold': part.bold }]"
                  >{{ part.text }}</a>
                  <span v-else :class="[part.tone ? `detail-t--${part.tone}` : '', { 'is-bold': part.bold }]">{{ part.text }}</span>
                </template>
              </span>
            </p>
            <p v-else class="detail-r" :class="{ 'detail-r--head': row.kind === 'head' }">
              <template v-for="(part, partIndex) in row.parts" :key="partIndex">
                <a
                  v-if="part.href"
                  :href="part.href"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="detail-link"
                  :class="[part.tone ? `detail-t--${part.tone}` : '', { 'is-bold': part.bold }]"
                >{{ part.text }}</a>
                <span v-else :class="[part.tone ? `detail-t--${part.tone}` : '', { 'is-bold': part.bold }]">{{ part.text }}</span>
              </template>
            </p>
          </template>

          <p v-for="(para, index) in block.paragraphs || []" :key="index" class="detail-p">{{ para }}</p>

          <ul v-if="block.bullets?.length" class="detail-list">
            <li v-for="item in block.bullets" :key="item">
              <span class="detail-dot" />
              <span>{{ item }}</span>
            </li>
          </ul>

          <ol v-if="block.steps?.length" class="detail-steps">
            <li v-for="(step, index) in block.steps" :key="step.title">
              <span class="detail-step-no">{{ index + 1 }}</span>
              <div>
                <strong>{{ step.title }}</strong>
                <p>{{ step.text }}</p>
              </div>
            </li>
          </ol>

          <div v-if="block.table" class="detail-table-wrap">
            <table class="detail-table">
              <thead>
                <tr>
                  <th v-for="head in block.table.head" :key="head">{{ head }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, rowIndex) in block.table.rows" :key="rowIndex">
                  <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p v-if="block.footnote" class="detail-footnote">{{ block.footnote }}</p>
        </article>

        <div v-if="detail.notice" class="detail-notice" role="note">
          <strong>购买须知：</strong>
          <span>{{ detail.notice }}</span>
        </div>
      </section>
    </template>

    <!-- 弹窗 -->
    <ProductNoticeDialog v-model:open="noticeOpen" />

    <SliderCaptchaDialog
      v-model:open="captchaOpen"
      :email="captchaEmail"
      :loading="sendBusy"
      @verified="onCaptchaVerified"
    />

    <EmailVerifyDialog
      v-model:open="verifyOpen"
      :email="verifyEmail"
      purpose="checkout"
      :dev-code="devCode"
      :cooldown="cooldown"
      :expires-in="expiresIn"
      @verified="onVerified"
    />

    <OrderConfirmDialog
      v-if="product && selectedSku"
      v-model:open="confirmOpen"
      :product="product"
      :sku="selectedSku"
      :quantity="quantity"
      :preview="preview"
      :payment-method="paymentMethod"
      :submitting="creating"
      :error="confirmError"
      @confirm="createFromConfirm"
    />

    <PaymentDialog
      v-model:open="paymentOpen"
      :order="payOrder"
      :payment="payPayment"
      @update:order="onPaymentOrder"
      @paid="onPaid"
      @cancelled="onCancelled"
    />
  </div>
</template>

<style scoped>
.product-page { padding-top: 18px; }

/* ---------- 状态卡 ---------- */
.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 520px;
  margin: 40px auto 0;
  padding: 44px 24px;
  text-align: center;
}

.state-card strong { font-size: 17px; color: var(--ink); }
.state-card p { font-size: 13.5px; color: var(--muted); line-height: 1.65; }

.state-spinner {
  width: 30px;
  height: 30px;
  border: 3px solid color-mix(in srgb, var(--indigo) 22%, transparent);
  border-top-color: var(--indigo);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border-radius: 18px;
}

.state-icon--muted { background: var(--purple-soft); color: var(--indigo); }

/* ---------- 面包屑 ---------- */
.breadcrumb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 12.5px;
  color: var(--muted);
}

.breadcrumb a:hover { color: var(--indigo); }
.breadcrumb :deep(svg) { color: var(--muted); opacity: 0.7; }
.breadcrumb span { color: var(--ink-2); font-weight: 600; }

/* ---------- 顶部布局 ---------- */
.detail-top {
  display: grid;
  grid-template-columns: minmax(0, 0.86fr) minmax(0, 1.14fr);
  gap: 18px;
  align-items: start;
}

.media-col { display: flex; flex-direction: column; gap: 12px; }

.media-card {
  position: relative;
  padding: 18px;
  overflow: hidden;
}

.media-corner {
  position: absolute;
  top: 34px;
  right: 14px;
  z-index: 2;
  padding: 4px 9px;
  border-radius: 8px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 12px;
  font-weight: 700;
}

.media-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 300px;
  overflow: hidden;
  border-radius: 16px;
  background: linear-gradient(140deg, #eef0ff 0%, #e6ecff 55%, #f3e9ff 100%);
  color: var(--indigo);
}

.media-stage--codex { background: linear-gradient(140deg, #e7f1ff 0%, #e3ecff 55%, #eef2ff 100%); color: #2563eb; }
.media-stage--gemini { background: linear-gradient(140deg, #fff2dd 0%, #ffe9ef 55%, #f1e9ff 100%); color: #d97706; }
.media-stage--coupon { background: linear-gradient(140deg, #ffeceb 0%, #ffe4ee 55%, #fff0e6 100%); color: #e5484d; }

html[data-theme='dark'] .media-stage { background: linear-gradient(140deg, #25264f 0%, #2c2a5c 55%, #33285a 100%); color: #b7aaff; }
html[data-theme='dark'] .media-stage--codex { background: linear-gradient(140deg, #182b45 0%, #1c3352 55%, #22305c 100%); color: #8fc0ff; }
html[data-theme='dark'] .media-stage--gemini { background: linear-gradient(140deg, #35291a 0%, #3d2434 55%, #2c2450 100%); color: #f4b567; }
html[data-theme='dark'] .media-stage--coupon { background: linear-gradient(140deg, #3a222c 0%, #432433 55%, #3a2620 100%); color: #ff9aa8; }

.stage-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid currentColor;
  opacity: 0.16;
}

.stage-ring--1 { width: 260px; height: 260px; }
.stage-ring--2 { width: 380px; height: 380px; opacity: 0.1; }

.stage-icon {
  position: relative;
  z-index: 1;
  display: inline-flex;
  filter: drop-shadow(0 16px 28px rgba(37, 30, 82, 0.18));
  transition: transform 0.3s ease;
}

.media-card:hover .stage-icon { transform: scale(1.04) rotate(-2deg); }

.media-meta { padding: 16px 4px 2px; }

.media-title {
  font-size: 22px;
  font-weight: 800;
  line-height: 1.35;
  color: var(--ink);
}

.media-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}

.media-desc {
  margin-top: 10px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--muted);
}

.media-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 12px;
}

.media-chips span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--card-2);
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 600;
}

.media-chips :deep(svg) { color: var(--success); }

.trust-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.trust-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 12px;
  border-radius: 15px;
}

.trust-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  margin-bottom: 4px;
  border-radius: 11px;
}

.trust-icon--purple { background: var(--purple-soft); color: var(--indigo); }
.trust-icon--teal { background: var(--teal-soft); color: var(--teal-text); }
.trust-icon--amber { background: var(--amber-soft); color: var(--amber-text); }

.trust-item strong { font-size: 13.5px; font-weight: 700; color: var(--ink); }
.trust-item small { font-size: 11.5px; line-height: 1.45; color: var(--muted); }

/* ---------- 下单面板 ---------- */
.buy-panel { padding: 22px 22px 20px; }

.buy-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.buy-title-row h2 {
  font-size: 21px;
  font-weight: 800;
  line-height: 1.35;
  color: var(--ink);
}

.buy-corner {
  flex: none;
  padding: 3px 8px;
  border-radius: 7px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 11px;
  font-weight: 700;
}

.buy-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.buy-desc {
  margin-top: 8px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--muted);
}

.price-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
  padding: 14px 16px;
  border-radius: 15px;
  background: var(--primary-gradient-soft);
  border: 1px solid color-mix(in srgb, var(--indigo) 16%, var(--line));
}

.price-row .tag { align-self: center; margin-left: auto; }

.price-cur { font-size: 17px; font-weight: 800; color: var(--indigo); }

.price-num {
  font-size: 34px;
  font-weight: 800;
  line-height: 1;
  color: var(--indigo);
  letter-spacing: -0.02em;
}

.price-num--text { font-size: 26px; }

.price-unit { font-size: 14px; font-weight: 600; color: var(--muted); }

/* 区块 */
.block { margin-top: 14px; }

.block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.block-head h3 {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}

.block-head > span {
  font-size: 12px;
  color: var(--muted);
  text-align: right;
}

/* SKU */
.sku-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.sku-grid--single { grid-template-columns: 1fr; }

.sku-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 11px 12px;
  border: 1.5px solid var(--line);
  border-radius: 13px;
  background: var(--card);
  text-align: left;
  transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
}

.sku-card:hover { border-color: color-mix(in srgb, var(--indigo) 45%, var(--line)); }

.sku-card.is-active {
  border-color: var(--indigo);
  background: var(--purple-soft);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--indigo) 12%, transparent);
}

.sku-check {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--indigo);
  color: #fff;
  opacity: 0;
  transform: scale(0.6);
  transition: opacity 0.2s, transform 0.2s;
}

.sku-card.is-active .sku-check { opacity: 1; transform: scale(1); }

.sku-top {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding-right: 20px;
}

.sku-top strong { font-size: 14px; font-weight: 700; color: var(--ink); }
.sku-card.is-active .sku-top strong { color: var(--indigo); }
.sku-price { font-size: 14px; font-weight: 800; color: var(--indigo); margin-left: auto; }

.sku-stock { font-size: 11.5px; font-weight: 600; }
.sku-stock.tag--success { color: var(--teal-text); }
.sku-stock.tag--amber { color: var(--amber-text); }
.sku-stock.tag--gray { color: var(--muted); }

.sku-note {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--muted);
}

.sku-tip,
.email-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 9px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--muted);
}

.sku-tip :deep(svg),
.email-hint :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

/* 价格与顶部优惠摘要 */
.price-band {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 10px;
  margin-top: 14px;
}

.price-main {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.price-main .price-row {
  margin-top: 0;
}

.top-offers {
  flex: 1 1 320px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  min-width: 0;
}

.top-offer {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid color-mix(in srgb, var(--success) 26%, var(--line));
  border-radius: 13px;
  background: color-mix(in srgb, var(--teal-soft) 62%, var(--card));
  text-align: left;
  transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
}

button.top-offer { font: inherit; color: inherit; }
a.top-offer { color: inherit; text-decoration: none; }

.top-offer:not(:disabled):hover,
a.top-offer:hover {
  border-color: color-mix(in srgb, var(--indigo) 42%, var(--line));
  box-shadow: 0 6px 16px rgba(37, 30, 82, 0.08);
}

.top-offer:disabled { cursor: default; }

.top-offer--benefit {
  border-color: color-mix(in srgb, #f59e0b 32%, var(--line));
  background: color-mix(in srgb, var(--amber-soft) 72%, var(--card));
}

.to-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--success) 16%, var(--card));
  color: var(--teal-text);
  font-size: 13px;
  font-weight: 800;
}

.to-badge--benefit {
  background: color-mix(in srgb, #f59e0b 18%, var(--card));
  color: var(--amber-text);
}

.to-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  line-height: 1.35;
}

.to-info strong {
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.to-info small {
  font-size: 11px;
  line-height: 1.45;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.to-cta {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 9px;
  border-radius: 999px;
  background: var(--card);
  border: 1px solid color-mix(in srgb, var(--indigo) 36%, var(--line));
  color: var(--indigo);
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}

.top-offer:not(:disabled):hover .to-cta {
  background: var(--indigo);
  border-color: var(--indigo);
  color: #fff;
}

.to-cta--amber {
  border-color: color-mix(in srgb, #f59e0b 45%, var(--line));
  color: var(--amber-text);
}

a.top-offer--benefit:hover .to-cta--amber {
  background: #d97706;
  border-color: #d97706;
  color: #fff;
}

/* ---------- 自助升级 ---------- */
.upgrade-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--amber-soft);
  color: var(--amber-text);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.6;
}

.upgrade-note :deep(svg) { flex: none; margin-top: 2px; }

.upgrade-guides {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.guide-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card-2);
}

.guide-no {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--purple-soft);
  color: var(--indigo);
  font-size: 12.5px;
  font-weight: 800;
}

.guide-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.guide-info strong { font-size: 13.5px; font-weight: 700; color: var(--ink); }
.guide-info p { font-size: 12px; line-height: 1.5; color: var(--muted); }

.guide-link {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 1px;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--indigo);
  white-space: nowrap;
  text-decoration: none;
}

.guide-link:hover { text-decoration: underline; text-underline-offset: 3px; }

.session-label {
  display: block;
  margin-top: 14px;
  margin-bottom: 6px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink);
}

.session-input {
  display: block;
  width: 100%;
  min-height: 92px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  color: var(--ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.6;
  resize: vertical;
  outline: none;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.session-input::placeholder { color: var(--muted); font-family: inherit; }
.session-input:focus {
  border-color: var(--indigo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--indigo) 16%, transparent);
}
.session-input:disabled { opacity: 0.7; }

.upgrade-query-btn { margin-top: 12px; min-height: 46px; }

.upgrade-tip {
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-2);
  text-align: center;
}

.upgrade-safe {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 5px;
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
  text-align: center;
}

.upgrade-safe :deep(svg) { flex: none; margin-top: 1px; color: var(--success); }

.upgrade-result {
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--indigo) 22%, var(--line));
  border-radius: 15px;
  background: color-mix(in srgb, var(--purple-soft) 55%, var(--card));
}

.upgrade-result .block-head { margin-bottom: 8px; }

.quote-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.quote-grid > div {
  padding: 8px 10px;
  border: 1px solid var(--line-soft);
  border-radius: 11px;
  background: var(--card);
}

.quote-grid dt { font-size: 11.5px; color: var(--muted); }
.quote-grid dd {
  margin-top: 2px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.quote-grid dd.quote-strong { color: var(--indigo); font-size: 15px; }

.quote-tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-2);
}

.quote-tip :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

.upgrade-option-head { margin-top: 12px; margin-bottom: 8px; }

/* 缺货 */
.soldout-box {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  padding: 14px;
  border-radius: 14px;
  background: var(--amber-soft);
  color: var(--amber-text);
}

.soldout-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: color-mix(in srgb, var(--amber-text) 14%, transparent);
}

.soldout-box strong { font-size: 15px; font-weight: 700; }

.soldout-box p {
  margin-top: 3px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--ink-2);
}

/* 步骤 */
.step-block {
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}

.step-no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  background: var(--primary-gradient);
  color: #fff;
  font-size: 12px;
  font-weight: 800;
}

.email-row {
  display: flex;
  gap: 8px;
}

.email-row .email-input {
  flex: 1;
  min-width: 0;
  height: 46px;
  padding: 0 14px;
  border: 1.5px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  color: var(--ink);
  font-size: 14px;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.email-row .email-input:focus {
  outline: none;
  border-color: var(--indigo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--indigo) 14%, transparent);
}

.email-row.has-error .email-input { border-color: var(--danger); }

.send-btn { flex: none; height: 46px; padding: 0 16px; }

.verified-box {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--success) 35%, var(--line));
  border-radius: 13px;
  background: var(--teal-soft);
}

.verified-icon {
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

.verified-info { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.35; }
.verified-info small { font-size: 11.5px; color: var(--teal-text); }

.verified-info strong {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.verified-switch {
  flex: none;
  padding: 2px 4px;
  border: none;
  background: transparent;
  font-size: 13px;
}

/* 支付方式与数量 */
.pay-tip {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-2);
}

.pay-tip :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

.pay-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.pay-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card-2);
}

.pay-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border: 1.5px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--muted);
  font-size: 13.5px;
  font-weight: 700;
  transition: background 0.2s, color 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.pay-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.5;
}

.pay-tab--alipay.is-active { color: #1677ff; }
.pay-tab--wechat.is-active { color: #07c160; }

.pay-tab.is-active {
  background: var(--card);
  border-color: currentColor;
  box-shadow: var(--shadow-soft);
  opacity: 1;
}

.pay-tab.is-active .pay-dot { opacity: 1; }

.pay-unavailable {
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--danger);
}

.qty-box {
  display: flex;
  align-items: center;
  gap: 8px;
}

.qty-label { font-size: 13px; font-weight: 600; color: var(--muted); }

.qty-stepper {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
  overflow: hidden;
}

.qty-stepper button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--ink-2);
  transition: background 0.2s, color 0.2s;
}

.qty-stepper button:hover:not(:disabled) { background: var(--purple-soft); color: var(--indigo); }
.qty-stepper button:disabled { opacity: 0.35; }

.qty-value {
  min-width: 32px;
  font-size: 14px;
  font-weight: 700;
  text-align: center;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.qty-limit { font-size: 12px; color: var(--muted); }

/* 金额明细 */
.preview-box {
  margin-top: 12px;
  padding: 11px 14px;
  border: 1px solid var(--line);
  border-radius: 15px;
  background: var(--card-2);
}

.preview-box.is-loading { opacity: 0.72; }

.pv-line {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
  font-size: 13.5px;
  color: var(--ink-2);
}

.pv-line > span:first-child {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.pv-line small { font-size: 11.5px; font-weight: 500; color: var(--muted); }

.pv-line--minus > span:last-child {
  color: var(--success);
  font-weight: 700;
  white-space: nowrap;
}

.pv-line--total {
  align-items: baseline;
  margin-top: 6px;
  padding-top: 11px;
  border-top: 1px dashed var(--line);
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.pv-line--total strong {
  font-size: 26px;
  font-weight: 800;
  line-height: 1;
  color: var(--indigo);
  letter-spacing: -0.02em;
}

.pv-link { color: var(--indigo); font-weight: 700; text-decoration: underline; }

.pv-notes {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
}

.pv-notes li {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.pv-notes :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

.preview-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  color: var(--danger);
}

.preview-error .link { padding: 0; border: none; background: transparent; }

.preview-skeleton { display: flex; flex-direction: column; gap: 10px; }

.sk-line {
  display: block;
  height: 13px;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--line) 25%, var(--card) 50%, var(--line) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite linear;
}

.sk-line--short { width: 55%; }

@keyframes shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

.submit-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 12px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--muted);
}

.submit-hint :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

.submit-btn { margin-top: 10px; height: 52px; font-size: 16px; }

.submit-safe {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 5px;
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
  text-align: center;
}

.submit-safe :deep(svg) { flex: none; margin-top: 1px; color: var(--success); }

/* ---------- 商品详情长文 ---------- */
.detail-card {
  margin-top: 20px;
  padding: 24px;
}

.detail-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--line-soft);
}

.detail-head-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 13px;
  background: var(--purple-soft);
  color: var(--indigo);
}

.detail-head h2 { font-size: 19px; font-weight: 800; color: var(--ink); }
.detail-head p { margin-top: 2px; font-size: 13px; color: var(--muted); }

.detail-block {
  padding: 16px 18px;
  margin-top: 12px;
  border: 1px solid var(--line-soft);
  border-radius: 15px;
  background: var(--card-2);
}

.detail-block:first-of-type { margin-top: 0; }

.detail-block--warn {
  border-color: color-mix(in srgb, var(--amber-text) 32%, var(--line));
  background: var(--amber-soft);
}

.detail-block--info {
  border-color: color-mix(in srgb, var(--indigo) 22%, var(--line));
  background: color-mix(in srgb, var(--purple-soft) 55%, var(--card));
}

.detail-block--good {
  border-color: color-mix(in srgb, var(--success) 30%, var(--line));
  background: var(--teal-soft);
}

.detail-block h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 16px;
  font-weight: 800;
  color: var(--ink);
}

.detail-block h3::before {
  content: '';
  width: 4px;
  height: 16px;
  border-radius: 3px;
  background: var(--primary-gradient);
}

.detail-block--warn h3 { color: var(--amber-text); }
.detail-block--warn h3::before { background: var(--amber-text); }
.detail-block--info h3 { color: var(--indigo); }
.detail-block--good h3 { color: var(--teal-text); }
.detail-block--good h3::before { background: var(--teal-text); }

.detail-p {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.8;
  color: var(--ink-2);
}

.detail-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 8px;
}

.detail-list li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 14px;
  line-height: 1.75;
  color: var(--ink-2);
}

.detail-dot {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 9px;
  border-radius: 50%;
  background: var(--indigo);
}

.detail-block--warn .detail-dot { background: var(--amber-text); }
.detail-block--good .detail-dot { background: var(--teal-text); }

.detail-steps {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 8px;
}

.detail-steps li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.detail-step-no {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-top: 1px;
  border-radius: 8px;
  background: var(--indigo);
  color: #fff;
  font-size: 12px;
  font-weight: 800;
}

.detail-block--info .detail-step-no { background: var(--indigo); color: #fff; }

.detail-steps strong { font-size: 14px; font-weight: 700; color: var(--ink); }

.detail-steps p {
  margin-top: 1px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--muted);
}

.detail-table-wrap {
  margin-top: 8px;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card);
}

.detail-table {
  width: 100%;
  min-width: 420px;
  border-collapse: collapse;
  font-size: 13.5px;
}

.detail-table th {
  padding: 10px 14px;
  background: var(--card-2);
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 700;
  text-align: left;
  white-space: nowrap;
  border-bottom: 1px solid var(--line);
}

.detail-table td {
  padding: 10px 14px;
  color: var(--ink-2);
  line-height: 1.65;
  vertical-align: top;
  border-bottom: 1px solid var(--line-soft);
}

.detail-table tr:last-child td { border-bottom: none; }
.detail-table td:first-child { font-weight: 600; color: var(--ink); white-space: nowrap; }

.detail-footnote {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--muted);
}

.detail-block h3.detail-h--red { color: var(--danger); }
.detail-block h3.detail-h--red::before { background: var(--danger); }
.detail-block h3.detail-h--blue { color: var(--blue-text); }
.detail-block h3.detail-h--blue::before { background: var(--blue-text); }
.detail-block h3.detail-h--green { color: var(--success); }
.detail-block h3.detail-h--green::before { background: var(--success); }
.detail-block h3.detail-h--amber { color: var(--amber-text); }
.detail-block h3.detail-h--amber::before { background: var(--amber-text); }
.detail-block h3.detail-h--indigo { color: var(--indigo); }
.detail-block h3.detail-h--indigo::before { background: var(--indigo); }

.detail-r {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.8;
  color: var(--ink-2);
  overflow-wrap: anywhere;
}

.detail-r:first-child,
.detail-block h3 + .detail-r,
.detail-block h3 + .detail-p { margin-top: 0; }

.detail-r--head {
  margin-top: 10px;
  font-size: 15px;
  font-weight: 800;
  color: var(--ink);
}

.detail-r--head:first-child { margin-top: 0; }

.detail-r--item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.detail-r--item + .detail-r--item { margin-top: 5px; }
.detail-r--item + .detail-r:not(.detail-r--item) { margin-top: 12px; }

.detail-r .is-bold { font-weight: 700; }
.detail-t--red { color: var(--danger); }
.detail-t--blue { color: var(--blue-text); }
.detail-t--green { color: var(--success); }
.detail-t--purple { color: var(--indigo); }
.detail-t--amber { color: var(--amber-text); }
.detail-t--muted { color: var(--muted); }

.detail-link {
  color: var(--blue-text);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.detail-link:hover { opacity: 0.82; }

.detail-notice {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--indigo) 22%, var(--line));
  border-left: 4px solid var(--indigo);
  border-radius: 12px;
  background: color-mix(in srgb, var(--purple-soft) 55%, var(--card));
  font-size: 13px;
  line-height: 1.75;
  color: var(--ink-2);
}

.detail-notice strong { font-weight: 800; color: var(--indigo); }

.mobile-submit-bar { display: none; }

/* ---------- 响应式 ---------- */
@media (max-width: 1023px) {
  .detail-top { grid-template-columns: minmax(0, 1fr); }
  .media-stage { height: 240px; }
  .stage-icon :deep(svg) { width: 120px; height: 120px; }
}

@media (max-width: 767px) {
  .product-page { padding-top: 12px; padding-bottom: 84px; }
  .breadcrumb { margin-bottom: 8px; font-size: 12px; }
  .detail-top { gap: 12px; }
  .buy-col { order: 1; }
  .media-col { order: 2; }

  /* 移动端顶部已展示商品信息，隐藏大图展示卡片，压缩首屏高度 */
  .media-card { display: none; }

  .trust-row { gap: 8px; }
  .trust-item { padding: 9px; border-radius: 13px; }
  .trust-item small { display: none; }
  .trust-item strong { font-size: 12px; }

  .buy-panel { padding: 16px 14px 16px; border-radius: 16px; }
  .buy-title-row h2 { font-size: 18px; }

  .price-band { gap: 8px; margin-top: 10px; }
  .price-main { flex: 1 1 100%; }
  .price-row { padding: 10px 14px; }
  .price-num { font-size: 30px; }
  .top-offers { flex: 1 1 100%; grid-template-columns: 1fr; gap: 6px; }
  .top-offer { padding: 7px 9px; gap: 7px; border-radius: 11px; }
  .to-badge { width: 26px; height: 26px; border-radius: 8px; font-size: 12px; }
  .to-info strong { font-size: 12.5px; }
  .to-info small { font-size: 11px; }
  .to-cta { height: 24px; padding: 0 8px; font-size: 11px; }

  .sku-grid { gap: 8px; }
  .sku-card { padding: 10px; }
  .sku-top { flex-wrap: wrap; gap: 2px 6px; }
  .sku-price { margin-left: 0; }

  .guide-row { flex-wrap: wrap; padding: 9px 10px; }
  .guide-link { margin-left: 34px; }
  .upgrade-result { padding: 12px 10px; }
  .quote-grid { gap: 6px; }
  .quote-grid > div { padding: 7px 8px; }
  .quote-grid dd { font-size: 12.5px; }

  .pay-row { align-items: stretch; }
  .pay-tabs { flex: 1 1 100%; }
  .pay-tab { flex: 1; justify-content: center; }
  .qty-box { width: 100%; justify-content: space-between; }

  .mobile-submit-bar {
    position: fixed;
    right: 0;
    left: 0;
    bottom: calc(62px + env(safe-area-inset-bottom, 0px));
    z-index: 54;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 14px;
    border-top: 1px solid var(--line);
    background: color-mix(in srgb, var(--card) 94%, transparent);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 -6px 18px rgba(37, 30, 82, 0.08);
  }

  /* 页面内提交订单按钮已出现在视口内时，隐藏底部固定栏防止重复显示 */
  .mobile-submit-bar.is-hidden { display: none; }

  .msb-price { display: flex; flex-direction: column; line-height: 1.2; }
  .msb-price small { font-size: 11px; color: var(--muted); }
  .msb-price strong { font-size: 19px; font-weight: 800; color: var(--indigo); }
  .msb-btn { flex: 1; height: 44px; font-size: 15px; border-radius: 12px; }

  .detail-card { padding: 16px 14px; border-radius: 16px; }
  .detail-head h2 { font-size: 17px; }
  .detail-block { padding: 13px 13px; }
  .detail-p, .detail-list li, .detail-r { font-size: 13.5px; }
  .detail-notice { font-size: 12.5px; padding: 10px 12px; }
}
</style>
