<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  apiAdmin,
  ApiError,
  errorMessage,
  getAdminToken,
  setAdminToken,
} from '@/api/http';
import type {
  AdminLoginResult,
  AdminOrder,
  AdminOrdersResponse,
  AdminOverview,
  AdminPlan,
  AdminProduct,
  AdminRefundOrder,
  AdminRefundsResponse,
  AdminUsersResponse,
  OrderStatus,
  ProductIcon,
  RefundViewStatus,
} from '@/api/types';
import { useAppStore } from '@/stores/app';
import AppIcon from '@/components/AppIcon.vue';
import BaseDialog from '@/components/BaseDialog.vue';
import BrandLogo from '@/components/BrandLogo.vue';
import ProductIconView from '@/components/ProductIcon.vue';
import {
  copyText,
  fmtDateTime,
  fmtMoney,
  fmtPrice,
  ORDER_STATUS_META,
  PAYMENT_LABEL,
} from '@/utils/format';

const app = useAppStore();

/* ------------------------------- 登录态 ------------------------------- */

const token = ref(getAdminToken());
const authReady = ref(false);
const authed = ref(false);
const username = ref('');
const loginForm = reactive({ username: 'root', password: '' });
const loginError = ref('');
const loggingIn = ref(false);

async function bootstrap() {
  if (!token.value) {
    authReady.value = true;
    return;
  }
  try {
    const me = await apiAdmin<{ username: string }>('/api/admin/me');
    username.value = me.username;
    authed.value = true;
    await loadAll();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      setAdminToken(null);
      token.value = '';
    } else {
      loginError.value = errorMessage(err, '管理登录校验失败，请重新登录');
    }
  } finally {
    authReady.value = true;
  }
}

async function handleLogin() {
  if (loggingIn.value) return;
  loginError.value = '';
  const name = loginForm.username.trim();
  if (!name || !loginForm.password) {
    loginError.value = '请输入管理员用户名和密码';
    return;
  }
  loggingIn.value = true;
  try {
    const res = await apiAdmin<AdminLoginResult>('/api/admin/login', {
      method: 'POST',
      body: { username: name, password: loginForm.password },
    });
    token.value = res.token;
    setAdminToken(res.token);
    username.value = res.username;
    authed.value = true;
    loginForm.password = '';
    await loadAll();
  } catch (err) {
    loginError.value = errorMessage(err, '登录失败，请稍后重试');
  } finally {
    loggingIn.value = false;
  }
}

function clearAdminState() {
  setAdminToken(null);
  token.value = '';
  authed.value = false;
  username.value = '';
  overview.value = null;
  products.value = [];
  plans.value = [];
  ordersData.value = null;
  usersData.value = null;
  refundsData.value = null;
  orderFilters.productId = '';
  orderFilters.status = '';
  orderFilters.q = '';
  userFilters.q = '';
  refundFilter.value = 'pending';
  reviewOpen.value = false;
  reviewOrder.value = null;
  reviewReason.value = '';
  reviewError.value = '';
  expandedOrders.value = {};
  tab.value = 'products';
}

async function handleLogout() {
  try {
    await apiAdmin('/api/admin/logout', { method: 'POST' });
  } catch {
    /* 忽略退出接口失败，本地仍清理登录态 */
  }
  clearAdminState();
  notify('已退出管理后台');
}

function handleAuthError(err: unknown): boolean {
  if (err instanceof ApiError && err.status === 401) {
    clearAdminState();
    loginError.value = '登录已失效，请重新登录';
    return true;
  }
  return false;
}

/* ------------------------------- 提示 ------------------------------- */

const toast = ref<{ text: string; tone: 'success' | 'error' } | null>(null);
let toastTimer: number | undefined;

function notify(text: string, tone: 'success' | 'error' = 'success') {
  toast.value = { text, tone };
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.value = null;
  }, 2800);
}

/* ------------------------------- Tab 与数据 ------------------------------- */

type TabKey = 'products' | 'orders' | 'refunds' | 'users' | 'plans';
const tab = ref<TabKey>('products');
const tabs: { key: TabKey; label: string; icon: string }[] = [
  { key: 'products', label: '商品管理', icon: 'bag' },
  { key: 'orders', label: '订单管理', icon: 'list' },
  { key: 'refunds', label: '退款审核', icon: 'shield' },
  { key: 'users', label: '用户管理', icon: 'users' },
  { key: 'plans', label: '优惠券活动', icon: 'ticket' },
];

const overview = ref<AdminOverview | null>(null);
const products = ref<AdminProduct[]>([]);
const plans = ref<AdminPlan[]>([]);
const ordersData = ref<AdminOrdersResponse | null>(null);
const refundsData = ref<AdminRefundsResponse | null>(null);
const usersData = ref<AdminUsersResponse | null>(null);
const loading = ref(false);
const loadError = ref('');
const ordersLoading = ref(false);
const ordersError = ref('');
const refundsLoading = ref(false);
const refundsError = ref('');
const refundFilter = ref<'pending' | 'approved' | 'rejected' | 'all'>('pending');
const usersLoading = ref(false);
const usersError = ref('');

const orderFilters = reactive<{ productId: string; status: string; q: string }>({
  productId: '',
  status: '',
  q: '',
});

const userFilters = reactive<{ q: string }>({ q: '' });

async function loadUsers() {
  usersLoading.value = true;
  usersError.value = '';
  try {
    const kw = userFilters.q.trim();
    const qs = kw ? `?${new URLSearchParams({ q: kw }).toString()}` : '';
    usersData.value = await apiAdmin<AdminUsersResponse>(`/api/admin/users${qs}`);
  } catch (err) {
    if (!handleAuthError(err)) usersError.value = errorMessage(err, '用户加载失败，请稍后重试');
  } finally {
    usersLoading.value = false;
  }
}

function resetUserFilters() {
  userFilters.q = '';
  loadUsers();
}

function tabBadge(key: TabKey): number | string {
  if (key === 'products') return products.value.length;
  if (key === 'plans') return plans.value.length;
  if (key === 'refunds') return refundsData.value?.stats.pending ?? overview.value?.pendingRefunds ?? '…';
  if (key === 'users') return usersData.value?.stats.total ?? overview.value?.users ?? '…';
  return ordersData.value?.stats.overall.count ?? '…';
}

const REFUND_FILTERS: { key: 'pending' | 'approved' | 'rejected' | 'all'; label: string }[] = [
  { key: 'pending', label: '待审核' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '已驳回' },
  { key: 'all', label: '全部' },
];

const REFUND_VIEW_META: Record<RefundViewStatus, { label: string; tone: string }> = {
  pending: { label: '待审核', tone: 'amber' },
  approved: { label: '已通过 · 已退款', tone: 'gray' },
  rejected: { label: '已驳回', tone: 'danger' },
};

function refundViewLabel(o: AdminRefundOrder): string {
  return REFUND_VIEW_META[o.refundViewStatus]?.label || o.refundViewStatus;
}

function refundViewTone(o: AdminRefundOrder): string {
  return REFUND_VIEW_META[o.refundViewStatus]?.tone || 'gray';
}

function refundTypeLabel(o: AdminRefundOrder): string {
  return o.refundReasonType === 'benefit' ? '权益卡未使用退款' : '订阅掉线退款';
}

function refundAmountOf(o: AdminRefundOrder): number {
  return Number(o.refundAmount ?? o.total) || 0;
}

function refundFilterCount(key: 'pending' | 'approved' | 'rejected' | 'all'): number {
  const stats = refundsData.value?.stats;
  if (!stats) return 0;
  if (key === 'pending') return stats.pending;
  if (key === 'approved') return stats.approved;
  if (key === 'rejected') return stats.rejected;
  return stats.total;
}

function setRefundFilter(key: 'pending' | 'approved' | 'rejected' | 'all') {
  refundFilter.value = key;
  loadRefunds();
}

async function loadRefunds() {
  refundsLoading.value = true;
  refundsError.value = '';
  try {
    const params = new URLSearchParams();
    if (refundFilter.value !== 'all') params.set('status', refundFilter.value);
    const qs = params.toString();
    refundsData.value = await apiAdmin<AdminRefundsResponse>(`/api/admin/refunds${qs ? `?${qs}` : ''}`);
  } catch (err) {
    if (!handleAuthError(err)) refundsError.value = errorMessage(err, '退款审核列表加载失败，请稍后重试');
  } finally {
    refundsLoading.value = false;
  }
}

const reviewOpen = ref(false);
const reviewMode = ref<'approve' | 'reject'>('approve');
const reviewOrder = ref<AdminRefundOrder | null>(null);
const reviewReason = ref('');
const reviewBusy = ref(false);
const reviewError = ref('');

function openReview(o: AdminRefundOrder, mode: 'approve' | 'reject') {
  reviewOrder.value = o;
  reviewMode.value = mode;
  reviewReason.value = '';
  reviewError.value = '';
  reviewBusy.value = false;
  reviewOpen.value = true;
}

async function submitReview() {
  const o = reviewOrder.value;
  if (!o || reviewBusy.value) return;
  reviewBusy.value = true;
  reviewError.value = '';
  try {
    if (reviewMode.value === 'approve') {
      await apiAdmin(`/api/admin/orders/${o.id}/refund/approve`, { method: 'POST' });
      notify(app.isDemo ? `已通过退款审核，退款 ${fmtMoney(refundAmountOf(o))}（模拟原路退回）` : `已通过退款审核，退款 ${fmtMoney(refundAmountOf(o))} 已原路退回`);
    } else {
      await apiAdmin(`/api/admin/orders/${o.id}/refund/reject`, {
        method: 'POST',
        body: { reason: reviewReason.value.trim() },
      });
      notify('已驳回退款申请，订单恢复为已完成');
    }
    reviewOpen.value = false;
    await Promise.all([loadRefunds(), loadOrders(), refreshOverview()]);
  } catch (err) {
    if (!handleAuthError(err)) reviewError.value = errorMessage(err, '审核提交失败，请稍后重试');
  } finally {
    reviewBusy.value = false;
  }
}

async function loadOrders() {
  ordersLoading.value = true;
  ordersError.value = '';
  try {
    const params = new URLSearchParams();
    if (orderFilters.productId) params.set('productId', orderFilters.productId);
    if (orderFilters.status) params.set('status', orderFilters.status);
    const kw = orderFilters.q.trim();
    if (kw) params.set('q', kw);
    const qs = params.toString();
    ordersData.value = await apiAdmin<AdminOrdersResponse>(`/api/admin/orders${qs ? `?${qs}` : ''}`);
  } catch (err) {
    if (!handleAuthError(err)) ordersError.value = errorMessage(err, '订单加载失败，请稍后重试');
  } finally {
    ordersLoading.value = false;
  }
}

async function refreshOverview() {
  try {
    overview.value = await apiAdmin<AdminOverview>('/api/admin/overview');
  } catch {
    /* 概览刷新失败不打断主流程 */
  }
}

async function loadAll() {
  loading.value = true;
  loadError.value = '';
  try {
    const [ov, p, pl] = await Promise.all([
      apiAdmin<AdminOverview>('/api/admin/overview'),
      apiAdmin<{ products: AdminProduct[] }>('/api/admin/products'),
      apiAdmin<{ plans: AdminPlan[] }>('/api/admin/plans'),
    ]);
    overview.value = ov;
    products.value = p.products;
    plans.value = pl.plans;
    await Promise.all([loadOrders(), loadRefunds()]);
  } catch (err) {
    if (!handleAuthError(err)) loadError.value = errorMessage(err, '数据加载失败，请稍后重试');
  } finally {
    loading.value = false;
  }
}

function refreshCurrent() {
  if (tab.value === 'orders') {
    loadOrders();
    refreshOverview();
  } else if (tab.value === 'refunds') {
    loadRefunds();
    loadOrders();
    refreshOverview();
  } else if (tab.value === 'users') {
    loadUsers();
    refreshOverview();
  } else {
    loadAll();
  }
}

function selectTab(key: TabKey) {
  tab.value = key;
  if (key === 'orders') loadOrders();
  else if (key === 'refunds') {
    loadRefunds();
    refreshOverview();
  } else if (key === 'users') loadUsers();
}

function resetOrderFilters() {
  orderFilters.productId = '';
  orderFilters.status = '';
  orderFilters.q = '';
  loadOrders();
}

const expandedOrders = ref<Record<string, boolean>>({});

function toggleOrder(id: string) {
  expandedOrders.value[id] = !expandedOrders.value[id];
}

/* ------------------------------- 充值处理 ------------------------------- */

const sessionOpen = ref(false);
const sessionBusyId = ref<string | null>(null);
const sessionInfo = ref<{ orderNo: string; session: string } | null>(null);

async function viewSession(o: AdminOrder) {
  if (sessionBusyId.value) return;
  sessionBusyId.value = o.id;
  try {
    const res = await apiAdmin<{ session: string }>(`/api/admin/orders/${o.id}/session`);
    sessionInfo.value = { orderNo: o.orderNo, session: res.session };
    sessionOpen.value = true;
  } catch (err) {
    if (!handleAuthError(err)) notify(errorMessage(err, 'Session 读取失败，请稍后重试'), 'error');
  } finally {
    sessionBusyId.value = null;
  }
}

async function copySession() {
  if (!sessionInfo.value) return;
  const ok = await copyText(sessionInfo.value.session);
  notify(ok ? 'Session 已复制' : '复制失败，请手动选择复制', ok ? 'success' : 'error');
}

const deliverOpen = ref(false);
const deliverOrder = ref<AdminOrder | null>(null);
const deliverNote = ref('');
const deliverError = ref('');
const deliverSubmitting = ref(false);

function openDeliver(o: AdminOrder) {
  deliverOrder.value = o;
  deliverNote.value = '';
  deliverError.value = '';
  deliverSubmitting.value = false;
  deliverOpen.value = true;
}

async function submitDeliver() {
  const o = deliverOrder.value;
  if (!o || deliverSubmitting.value) return;
  deliverSubmitting.value = true;
  deliverError.value = '';
  try {
    await apiAdmin(`/api/admin/orders/${o.id}/deliver`, {
      method: 'POST',
      body: { note: deliverNote.value.trim() },
    });
    deliverOpen.value = false;
    notify('订单已标记为充值完成，用户端将同步更新');
    await Promise.all([loadOrders(), refreshOverview()]);
  } catch (err) {
    if (!handleAuthError(err)) deliverError.value = errorMessage(err, '操作失败，请稍后重试');
  } finally {
    deliverSubmitting.value = false;
  }
}

function statusCount(key: string): number {
  return ordersData.value?.stats.overall.byStatus[key as OrderStatus] || 0;
}

function statusLabel(status: OrderStatus): string {
  return ORDER_STATUS_META[status]?.label || status;
}

function statusTone(status: OrderStatus): string {
  return ORDER_STATUS_META[status]?.tone || 'gray';
}

/* ------------------------------- 商品管理 ------------------------------- */

const REAL_CATEGORIES = ['优惠权益', 'ChatGPT', 'Codex', 'Gemini'];
const ICON_OPTIONS: { value: ProductIcon; label: string }[] = [
  { value: 'gpt', label: 'GPT 图标' },
  { value: 'codex', label: 'Codex 图标' },
  { value: 'gemini', label: 'Gemini 图标' },
  { value: 'coupon', label: '优惠卡图标' },
];

function productStatus(p: AdminProduct): { label: string; tone: string } {
  if (p.published === false) return { label: '已下架', tone: 'gray' };
  if (p.soldOut) return { label: '缺货 / 暂未开放', tone: 'amber' };
  return { label: '在售', tone: 'success' };
}

function priceRange(p: AdminProduct): string {
  if (!p.skus.length) return '—';
  const prices = p.skus.map(s => Number(s.price) || 0);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? fmtPrice(min) : `${fmtPrice(min)} – ${fmtPrice(max)}`;
}

interface SkuDraft {
  id: number | null;
  name: string;
  price: string;
  unit: string;
  stock: string;
  note: string;
}

interface ProductDraft {
  id: number;
  title: string;
  category: string;
  icon: ProductIcon;
  corner: string;
  desc: string;
  badges: string;
  chips: string;
  hint: string;
  pageTitle: string;
  unit: string;
  priceText: string;
  fromPrice: string;
  limitPerOrder: number;
  soldOut: boolean;
  skus: SkuDraft[];
}

const productDialogOpen = ref(false);
const productDraft = ref<ProductDraft | null>(null);
const productSaving = ref(false);
const productError = ref('');
const publishingId = ref<number | null>(null);

function openProductEdit(p: AdminProduct) {
  productError.value = '';
  productDraft.value = {
    id: p.id,
    title: p.title,
    category: p.category,
    icon: p.icon,
    corner: p.corner || '',
    desc: p.desc || '',
    badges: (p.badges || []).join('，'),
    chips: (p.chips || []).join('，'),
    hint: p.hint || '',
    pageTitle: p.pageTitle || '',
    unit: p.unit || '',
    priceText: p.priceText || '',
    fromPrice: p.fromPrice === undefined || p.fromPrice === null ? '' : String(p.fromPrice),
    limitPerOrder: p.limitPerOrder || 1,
    soldOut: !!p.soldOut,
    skus: p.skus.map(s => ({
      id: s.id,
      name: s.name,
      price: String(s.price),
      unit: s.unit || '',
      stock: s.stock || '',
      note: s.note || '',
    })),
  };
  productDialogOpen.value = true;
}

function addSku() {
  const d = productDraft.value;
  if (!d) return;
  if (d.skus.length >= 12) {
    productError.value = '每个商品最多 12 个规格';
    return;
  }
  productError.value = '';
  d.skus.push({ id: null, name: '', price: '', unit: d.unit || '', stock: '充足', note: '' });
}

function removeSku(index: number) {
  const d = productDraft.value;
  if (!d) return;
  if (d.skus.length <= 1) {
    productError.value = '至少保留一个规格';
    return;
  }
  productError.value = '';
  d.skus.splice(index, 1);
}

async function saveProduct() {
  const d = productDraft.value;
  if (!d || productSaving.value) return;
  productError.value = '';
  const title = d.title.trim();
  if (!title) {
    productError.value = '请填写商品标题';
    return;
  }
  for (let i = 0; i < d.skus.length; i += 1) {
    const s = d.skus[i];
    if (!s.name.trim()) {
      productError.value = `第 ${i + 1} 个规格的名称不能为空`;
      return;
    }
    if (s.price === '' || !Number.isFinite(Number(s.price)) || Number(s.price) < 0) {
      productError.value = `规格「${s.name.trim()}」的价格需为不小于 0 的数字`;
      return;
    }
  }
  if (d.fromPrice !== '' && (!Number.isFinite(Number(d.fromPrice)) || Number(d.fromPrice) < 0)) {
    productError.value = '展示起价需为不小于 0 的数字，留空则自动取最低规格价';
    return;
  }
  const limit = Math.floor(Number(d.limitPerOrder));
  if (!Number.isFinite(limit) || limit < 1 || limit > 99) {
    productError.value = '每单限购需为 1–99 的整数';
    return;
  }
  productSaving.value = true;
  try {
    const res = await apiAdmin<{ product: AdminProduct }>(`/api/admin/products/${d.id}`, {
      method: 'PUT',
      body: {
        title,
        category: d.category,
        icon: d.icon,
        corner: d.corner,
        desc: d.desc,
        badges: d.badges,
        chips: d.chips,
        hint: d.hint,
        pageTitle: d.pageTitle,
        unit: d.unit,
        priceText: d.priceText,
        fromPrice: d.fromPrice === '' ? '' : Number(d.fromPrice),
        limitPerOrder: limit,
        soldOut: d.soldOut,
        skus: d.skus.map(s => ({
          id: s.id ?? undefined,
          name: s.name,
          price: Number(s.price),
          unit: s.unit,
          stock: s.stock,
          note: s.note,
        })),
      },
    });
    const idx = products.value.findIndex(p => p.id === res.product.id);
    if (idx >= 0) {
      const stats = products.value[idx].stats;
      const published = res.product.published;
      products.value[idx] = { ...res.product, published, stats };
    }
    productDialogOpen.value = false;
    notify('商品已保存，前台展示已同步更新');
    refreshOverview();
  } catch (err) {
    if (!handleAuthError(err)) productError.value = errorMessage(err, '保存失败，请稍后重试');
  } finally {
    productSaving.value = false;
  }
}

async function togglePublish(p: AdminProduct) {
  if (publishingId.value !== null) return;
  publishingId.value = p.id;
  try {
    const res = await apiAdmin<{ product: AdminProduct }>(`/api/admin/products/${p.id}/publish`, {
      method: 'POST',
      body: { published: !p.published },
    });
    p.published = res.product.published;
    notify(
      res.product.published
        ? `已上架「${p.title}」，前台恢复展示`
        : `已下架「${p.title}」，前台不再展示该商品`,
    );
    refreshOverview();
  } catch (err) {
    if (!handleAuthError(err)) notify(errorMessage(err, '操作失败，请稍后重试'), 'error');
  } finally {
    publishingId.value = null;
  }
}

/* ------------------------------- 优惠券活动 ------------------------------- */

interface PlanDraft {
  id: number | null;
  kind: 'newcomer' | 'manual';
  name: string;
  discount: string;
  threshold: string;
  validDays: number;
  note: string;
  description: string;
  stackable: boolean;
  enabled: boolean;
}

const planDialogOpen = ref(false);
const planDraft = ref<PlanDraft | null>(null);
const planSaving = ref(false);
const planError = ref('');
const planBusyId = ref<number | null>(null);

const planDialogTitle = computed(() => {
  if (!planDraft.value) return '优惠券活动';
  return planDraft.value.id === null ? '新增优惠券活动' : `编辑优惠券活动 · ${planDraft.value.name || ''}`;
});

const planDialogSubtitle = computed(() => {
  if (!planDraft.value) return '';
  return planDraft.value.kind === 'newcomer'
    ? '新人券：用户首次完成邮箱认证时自动发放，修改后立即同步前台展示'
    : '手动领取券：用户可在首页 / 商品页优惠区领取，修改后立即同步前台展示';
});

function openPlanEdit(p: AdminPlan) {
  planError.value = '';
  planDraft.value = {
    id: p.id,
    kind: p.kind,
    name: p.name,
    discount: String(p.discount),
    threshold: String(p.threshold),
    validDays: p.validDays,
    note: p.note || '',
    description: p.description || '',
    stackable: p.stackable !== false,
    enabled: p.enabled !== false,
  };
  planDialogOpen.value = true;
}

function openPlanCreate() {
  planError.value = '';
  planDraft.value = {
    id: null,
    kind: 'manual',
    name: '',
    discount: '10',
    threshold: '100',
    validDays: 30,
    note: '点击领取 · 30天有效',
    description: '新老认证账号都可以领取。',
    stackable: true,
    enabled: true,
  };
  planDialogOpen.value = true;
}

async function savePlan() {
  const d = planDraft.value;
  if (!d || planSaving.value) return;
  planError.value = '';
  const name = d.name.trim();
  if (!name) {
    planError.value = '请填写优惠券名称';
    return;
  }
  const discount = Number(d.discount);
  if (!Number.isFinite(discount) || discount <= 0) {
    planError.value = '优惠金额需为大于 0 的数字';
    return;
  }
  const threshold = Number(d.threshold);
  if (!Number.isFinite(threshold) || threshold < 0) {
    planError.value = '使用门槛需为不小于 0 的数字';
    return;
  }
  const validDays = Math.floor(Number(d.validDays));
  if (!Number.isFinite(validDays) || validDays < 1 || validDays > 3650) {
    planError.value = '有效天数需为 1–3650 的整数';
    return;
  }
  planSaving.value = true;
  try {
    const body = {
      name,
      discount,
      threshold,
      validDays,
      note: d.note,
      description: d.description,
      stackable: d.stackable,
      enabled: d.enabled,
    };
    const res =
      d.id === null
        ? await apiAdmin<{ plan: AdminPlan }>('/api/admin/plans', { method: 'POST', body })
        : await apiAdmin<{ plan: AdminPlan }>(`/api/admin/plans/${d.id}`, { method: 'PUT', body });
    const idx = plans.value.findIndex(p => p.id === res.plan.id);
    if (idx >= 0) plans.value[idx] = res.plan;
    else plans.value.push(res.plan);
    planDialogOpen.value = false;
    notify(d.id === null ? '已新增优惠券活动，前台优惠区已同步' : '优惠券活动已更新，前台展示已同步');
    refreshOverview();
  } catch (err) {
    if (!handleAuthError(err)) planError.value = errorMessage(err, '保存失败，请稍后重试');
  } finally {
    planSaving.value = false;
  }
}

async function togglePlan(p: AdminPlan) {
  if (planBusyId.value !== null) return;
  planBusyId.value = p.id;
  try {
    const res = await apiAdmin<{ plan: AdminPlan }>(`/api/admin/plans/${p.id}`, {
      method: 'PUT',
      body: { enabled: !(p.enabled !== false) },
    });
    const idx = plans.value.findIndex(x => x.id === p.id);
    if (idx >= 0) plans.value[idx] = res.plan;
    notify(
      res.plan.enabled
        ? `已启用「${res.plan.name}」活动，前台恢复展示`
        : `已停用「${res.plan.name}」活动，前台不再展示`,
    );
    refreshOverview();
  } catch (err) {
    if (!handleAuthError(err)) notify(errorMessage(err, '操作失败，请稍后重试'), 'error');
  } finally {
    planBusyId.value = null;
  }
}

onMounted(bootstrap);
</script>

<template>
  <div class="admin-page" :class="{ 'admin-page--login': !authed }">
    <!-- 校验登录态 -->
    <div v-if="!authReady" class="admin-shell">
      <div class="a-empty card">正在验证管理员身份…</div>
    </div>

    <!-- 登录 -->
    <div v-else-if="!authed" class="admin-login card">
      <div class="login-head">
        <BrandLogo tagline="管理后台" :size="44" />
        <span class="pill"><AppIcon name="shield" :size="13" /> 管理员入口</span>
      </div>
      <h1>管理员登录</h1>
      <p class="admin-sub">登录后可编辑商品内容与价格、上下架商品、查看商品订单情况、调整优惠券活动。</p>
      <form class="login-form" @submit.prevent="handleLogin">
        <label class="a-field">
          <span>用户名</span>
          <input
            v-model="loginForm.username"
            class="input"
            type="text"
            autocomplete="username"
            placeholder="请输入管理员用户名"
          />
        </label>
        <label class="a-field">
          <span>密码</span>
          <input
            v-model="loginForm.password"
            class="input"
            type="password"
            autocomplete="current-password"
            placeholder="请输入密码"
          />
        </label>
        <p v-if="loginError" class="field-error" role="alert">{{ loginError }}</p>
        <button type="submit" class="btn btn-primary btn-block" :disabled="loggingIn">
          {{ loggingIn ? '登录中…' : '登录管理后台' }}
        </button>
      </form>
      <div v-if="app.isDemo" class="login-hint">
        <AppIcon name="info" :size="15" />
        <p>
          演示环境默认管理员账号为 <strong>root</strong>，初始密码为 <strong>root123456</strong>（可通过服务端环境变量
          <code>ADMIN_PASSWORD</code> 修改）。
        </p>
      </div>
      <RouterLink to="/" class="login-back">
        <AppIcon name="arrow-right" :size="14" class="flip" /> 返回商品首页
      </RouterLink>
    </div>

    <!-- 后台工作台 -->
    <div v-else class="admin-shell">
      <header class="admin-top card">
        <div class="top-brand">
          <BrandLogo tagline="管理后台" :size="40" />
          <span class="tag tag--purple">管理员工作台</span>
        </div>
        <div class="top-actions">
          <span class="admin-chip">
            <span class="avatar">{{ username.slice(0, 1).toUpperCase() }}</span>
            <span>{{ username }}</span>
          </span>
          <RouterLink to="/" class="btn btn-secondary btn-sm">
            <AppIcon name="bag" :size="15" /> 前台商城
          </RouterLink>
          <button type="button" class="btn btn-ghost btn-sm" @click="handleLogout">
            <AppIcon name="logout" :size="15" /> 退出登录
          </button>
        </div>
      </header>

      <!-- 经营概览 -->
      <section class="ov-grid" aria-label="经营概览">
        <div class="ov-card card">
          <span class="ov-label">订单总数</span>
          <strong class="ov-num">{{ overview?.ordersTotal ?? '—' }}</strong>
          <small>待支付 {{ overview?.pendingOrders ?? 0 }} 笔</small>
        </div>
        <div class="ov-card card">
          <span class="ov-label">已支付订单</span>
          <strong class="ov-num">{{ overview?.paidOrders ?? '—' }}</strong>
          <small>注册用户 {{ overview?.users ?? 0 }} 人</small>
        </div>
        <div class="ov-card card">
          <span class="ov-label">成交金额</span>
          <strong class="ov-num">{{ overview ? fmtMoney(overview.revenue) : '—' }}</strong>
          <small>已退款 {{ fmtMoney(overview?.refundAmount ?? 0) }}（{{ overview?.refundedOrders ?? 0 }} 笔）</small>
        </div>
        <div class="ov-card card">
          <span class="ov-label">退款审核</span>
          <strong class="ov-num">{{ overview?.pendingRefunds ?? 0 }}<em> 笔待审核</em></strong>
          <small>已退款 {{ fmtMoney(overview?.refundAmount ?? 0) }}（{{ overview?.refundedOrders ?? 0 }} 笔）</small>
        </div>
        <div class="ov-card card">
          <span class="ov-label">在售商品</span>
          <strong class="ov-num">{{ overview?.productsOnSale ?? '—' }}<em>/ {{ overview?.productsTotal ?? 0 }}</em></strong>
          <small>已下架 {{ overview?.productsOffShelf ?? 0 }} · 缺货 {{ overview?.productsSoldOut ?? 0 }}</small>
        </div>
        <div class="ov-card card">
          <span class="ov-label">优惠券活动</span>
          <strong class="ov-num">{{ overview?.plansActive ?? '—' }}<em>/ {{ overview?.plansTotal ?? 0 }}</em></strong>
          <small>进行中 / 全部活动</small>
        </div>
      </section>

      <!-- Tab 切换 -->
      <nav class="admin-tabs" role="tablist" aria-label="管理模块">
        <button
          v-for="t in tabs"
          :key="t.key"
          type="button"
          role="tab"
          :aria-selected="tab === t.key"
          class="admin-tab"
          :class="{ 'is-active': tab === t.key }"
          @click="selectTab(t.key)"
        >
          <AppIcon :name="t.icon" :size="17" /> {{ t.label }}
          <span class="tab-badge">{{ tabBadge(t.key) }}</span>
        </button>
        <button
          type="button"
          class="btn btn-ghost btn-sm refresh-btn"
          :disabled="loading || ordersLoading || refundsLoading || usersLoading"
          @click="refreshCurrent"
        >
          <AppIcon name="refresh" :size="15" /> 刷新数据
        </button>
      </nav>

      <div v-if="loadError" class="a-error card" role="alert">
        <AppIcon name="info" :size="18" /> {{ loadError }}
      </div>

      <!-- 商品管理 -->
      <section v-if="tab === 'products'" class="panel">
        <div class="panel-head">
          <div>
            <h2>商品管理</h2>
            <p>编辑商品标题、描述、标签与规格价格；下架后前台不再展示该商品且无法下单，重新上架即恢复。</p>
          </div>
        </div>

        <div v-if="loading && !products.length" class="a-empty card">正在加载商品…</div>
        <div v-else class="a-list">
          <article
            v-for="p in products"
            :key="p.id"
            class="a-product card"
            :class="{ 'is-off': p.published === false }"
          >
            <div class="ap-main">
              <span class="icon-tile" :class="`icon-tile--${p.icon}`">
                <ProductIconView :icon="p.icon" :size="34" />
              </span>
              <div class="ap-info">
                <div class="ap-title-row">
                  <strong class="ap-title">{{ p.title }}</strong>
                  <span class="tag" :class="`tag--${productStatus(p).tone}`">{{ productStatus(p).label }}</span>
                  <span class="tag tag--gray">{{ p.category }}</span>
                  <span class="ap-id">ID {{ p.id }}</span>
                </div>
                <p class="ap-desc">{{ p.desc || '（暂无描述）' }}</p>
                <div class="ap-meta">
                  <span>规格 {{ p.skus.length }} 个</span>
                  <span>价格区间 ¥{{ priceRange(p) }}</span>
                  <span>卡片起价 {{ p.fromPrice !== undefined && p.fromPrice !== null ? `¥${fmtPrice(p.fromPrice)}` : '未设置' }}</span>
                  <span>限购 {{ p.limitPerOrder || 1 }} 份</span>
                </div>
                <div class="ap-skus">
                  <span v-for="s in p.skus" :key="s.id" class="ap-sku">
                    <em>{{ s.name }}</em>
                    <b>{{ s.price > 0 ? `¥${fmtPrice(s.price)}` : '免费' }}</b>
                    <small>{{ s.stock }}</small>
                  </span>
                </div>
              </div>
            </div>
            <div class="ap-side">
              <div class="ap-stats">
                <span><b>{{ p.stats.orders }}</b>订单</span>
                <span><b>{{ p.stats.paidOrders }}</b>已支付</span>
                <span><b>{{ fmtPrice(p.stats.revenue) }}</b>成交(元)</span>
              </div>
              <div class="ap-actions">
                <button type="button" class="btn btn-secondary btn-sm" @click="openProductEdit(p)">
                  <AppIcon name="book" :size="15" /> 编辑
                </button>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="p.published === false ? 'btn-primary' : 'btn-danger'"
                  :disabled="publishingId === p.id"
                  @click="togglePublish(p)"
                >
                  <AppIcon v-if="p.published === false" name="arrow-up" :size="15" />
                  {{ publishingId === p.id ? '处理中…' : p.published === false ? '上架' : '下架' }}
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- 订单管理 -->
      <section v-else-if="tab === 'orders'" class="panel">
        <div class="panel-head">
          <div>
            <h2>订单管理</h2>
            <p>查看全部用户的商品订单情况，可按商品、订单状态筛选，或搜索订单号 / 邮箱 / 充值账号。</p>
          </div>
        </div>

        <div class="order-filter card">
          <label class="a-field a-field--inline">
            <span>商品</span>
            <select v-model="orderFilters.productId" class="input" @change="loadOrders">
              <option value="">全部商品</option>
              <option v-for="p in products" :key="p.id" :value="String(p.id)">
                {{ p.title }}{{ p.published === false ? '（已下架）' : '' }}
              </option>
            </select>
          </label>
          <label class="a-field a-field--inline">
            <span>订单状态</span>
            <select v-model="orderFilters.status" class="input" @change="loadOrders">
              <option value="">全部状态</option>
              <option v-for="(meta, key) in ORDER_STATUS_META" :key="key" :value="key">
                {{ meta.label }}（{{ statusCount(key) }}）
              </option>
            </select>
          </label>
          <form class="order-search" @submit.prevent="loadOrders">
            <input
              v-model="orderFilters.q"
              class="input"
              type="search"
              placeholder="订单号 / 邮箱 / 商品 / 充值账号"
              aria-label="搜索订单"
            />
            <button type="submit" class="btn btn-primary btn-sm" :disabled="ordersLoading">
              <AppIcon name="search" :size="15" /> 查询
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="resetOrderFilters">
              <AppIcon name="refresh" :size="15" /> 重置
            </button>
          </form>
        </div>

        <div class="o-stats">
          <div class="o-stat card">
            <span>筛选结果订单</span>
            <strong>{{ ordersData?.stats.count ?? 0 }} 笔</strong>
          </div>
          <div class="o-stat card">
            <span>筛选结果已支付</span>
            <strong>{{ ordersData?.stats.paidCount ?? 0 }} 笔</strong>
          </div>
          <div class="o-stat card">
            <span>成交金额（不含已退款）</span>
            <strong>{{ fmtMoney(ordersData?.stats.revenue ?? 0) }}</strong>
          </div>
          <div class="o-stat card">
            <span>已退款</span>
            <strong>{{ ordersData?.stats.refundedCount ?? 0 }} 笔 · {{ fmtMoney(ordersData?.stats.refundAmount ?? 0) }}</strong>
          </div>
        </div>

        <div v-if="ordersData?.stats.byProduct.length" class="by-product card">
          <h3 class="sub-title">按商品统计（全部订单）</h3>
          <div class="bp-list">
            <div v-for="row in ordersData.stats.byProduct" :key="row.productId" class="bp-row">
              <strong>{{ row.productTitle }}</strong>
              <span>订单 {{ row.orders }}</span>
              <span>已支付 {{ row.paidOrders }}</span>
              <span>成交 {{ fmtMoney(row.revenue) }}</span>
              <span v-if="row.refundedOrders" class="bp-danger">退款 {{ row.refundedOrders }} 笔</span>
            </div>
          </div>
        </div>

        <div v-if="ordersError" class="a-error card" role="alert">
          <AppIcon name="info" :size="18" /> {{ ordersError }}
        </div>
        <div v-else-if="ordersLoading && !ordersData" class="a-empty card">正在加载订单…</div>
        <div v-else-if="!ordersData?.orders.length" class="a-empty card">
          <AppIcon name="list" :size="22" />
          <strong>暂无符合条件的订单</strong>
          <span>换一个筛选条件，或重置后再看看。</span>
        </div>
        <div v-else class="a-list o-list" :class="{ 'is-loading': ordersLoading }">
          <article v-for="o in ordersData.orders" :key="o.id" class="a-order card">
            <div
              class="ao-head"
              role="button"
              tabindex="0"
              :aria-expanded="!!expandedOrders[o.id]"
              @click="toggleOrder(o.id)"
              @keydown.enter.prevent="toggleOrder(o.id)"
            >
              <div class="ao-col ao-col--main">
                <div class="ao-title-row">
                  <strong>{{ o.productTitle }}</strong>
                  <span class="tag" :class="`tag--${statusTone(o.status)}`">{{ statusLabel(o.status) }}</span>
                </div>
                <span class="ao-sub">{{ o.skuName }} × {{ o.quantity }} · {{ o.email }}</span>
                <span class="ao-no">订单号 {{ o.orderNo }} · {{ fmtDateTime(o.createdAt) }}</span>
              </div>
              <div class="ao-col ao-col--amount">
                <strong>{{ o.total > 0 ? fmtMoney(o.total) : '免费' }}</strong>
                <small v-if="o.paidAt">{{ PAYMENT_LABEL[o.paymentMethod] }}</small>
                <small v-else>未支付</small>
              </div>
              <button
                type="button"
                class="btn btn-ghost btn-sm ao-toggle"
                :aria-expanded="!!expandedOrders[o.id]"
                @click.stop="toggleOrder(o.id)"
              >
                {{ expandedOrders[o.id] ? '收起明细' : '查看明细' }}
                <AppIcon :name="expandedOrders[o.id] ? 'chevron-up' : 'chevron-down'" :size="14" />
              </button>
            </div>

            <div v-if="expandedOrders[o.id]" class="ao-detail">
              <div class="ao-detail-grid">
                <div><span>用户邮箱</span><strong>{{ o.email }}</strong></div>
                <div><span>充值账号</span><strong>{{ o.account || '—' }}</strong></div>
                <div><span>商品原价</span><strong>{{ fmtMoney(o.subtotal) }}</strong></div>
                <div>
                  <span>优惠券抵扣</span>
                  <strong>{{ o.couponDiscount ? `-${fmtMoney(o.couponDiscount)}${o.couponName ? `（${o.couponName}）` : ''}` : '—' }}</strong>
                </div>
                <div><span>权益卡抵扣</span><strong>{{ o.benefitDiscount ? `-${fmtMoney(o.benefitDiscount)}` : '—' }}</strong></div>
                <div><span>实付金额</span><strong>{{ fmtMoney(o.total) }}</strong></div>
                <div><span>兑换方式</span><strong>{{ o.redeemMode === 'later' ? '稍后兑换' : '立即兑换' }}</strong></div>
                <div><span>支付时间</span><strong>{{ fmtDateTime(o.paidAt) }}</strong></div>
                <div><span>完成时间</span><strong>{{ fmtDateTime(o.finishedAt) }}</strong></div>
                <div v-if="o.cancelReason"><span>取消原因</span><strong>{{ o.cancelReason }}</strong></div>
                <div v-if="o.refundReason"><span>退款原因</span><strong>{{ o.refundReason }}</strong></div>
                <div v-if="o.refundRequestedAt"><span>退款类型</span><strong>{{ o.refundReasonType === 'benefit' ? '权益卡未使用退款' : '订阅掉线退款' }}</strong></div>
                <div v-if="o.refundRemainingDays != null"><span>退款剩余天数</span><strong>{{ o.refundRemainingDays }} 天 / 30 天</strong></div>
                <div v-if="o.refundAmount != null"><span>退款金额</span><strong>{{ fmtMoney(o.refundAmount) }}</strong></div>
                <div v-if="o.refundStatus === 'rejected' && o.refundRejectReason"><span>驳回原因</span><strong>{{ o.refundRejectReason }}</strong></div>
                <div v-if="o.invoiceRequested"><span>开票申请</span><strong>已申请（{{ fmtDateTime(o.invoiceRequestedAt) }}）</strong></div>
                <div v-if="o.invoiceServiceFee != null"><span>开票服务费</span><strong>{{ fmtMoney(o.invoiceServiceFee) }}（8%，已支付{{ o.invoiceAmount != null ? `，发票金额 ${fmtMoney(o.invoiceAmount)}` : '' }}）</strong></div>
                <div><span>交付备注</span><strong>{{ o.deliveryNote || '—' }}</strong></div>
              </div>
              <div v-if="o.hasSession || o.status === 'delivering'" class="ao-fulfill">
                <button
                  v-if="o.hasSession"
                  type="button"
                  class="btn btn-secondary btn-sm"
                  :disabled="sessionBusyId === o.id"
                  @click="viewSession(o)"
                >
                  <AppIcon name="copy" :size="14" /> {{ sessionBusyId === o.id ? '读取中…' : '查看 Session' }}
                </button>
                <button
                  v-if="o.status === 'delivering'"
                  type="button"
                  class="btn btn-primary btn-sm"
                  @click="openDeliver(o)"
                >
                  <AppIcon name="check" :size="14" /> 完成充值
                </button>
                <span v-if="o.status === 'delivering'" class="ao-fulfill-tip">请先使用用户提交的 Session 完成充值，再点击“完成充值”通知用户。</span>
              </div>
              <div class="ao-timeline">
                <h4>订单进度</h4>
                <ol>
                  <li v-for="(step, i) in o.timeline" :key="i">
                    <span class="dot" />
                    <span class="txt">{{ step.text }}</span>
                    <time>{{ fmtDateTime(step.at) }}</time>
                  </li>
                </ol>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- 退款审核 -->
      <section v-else-if="tab === 'refunds'" class="panel">
        <div class="panel-head">
          <div>
            <h2>退款审核</h2>
            <p>用户提交退款申请后订单进入“退款审核中”，由管理员在此审核：通过后按剩余天数折算金额{{ app.isDemo ? '模拟原路退回' : '通过支付渠道原路退回' }}；驳回后订单恢复为已完成（权益卡与分享同步恢复）。仅支持订阅掉线退款，权益卡订单沿用“未使用才可退”规则。</p>
          </div>
        </div>

        <div class="order-filter card rf-filter">
          <div class="rf-chips" role="tablist" aria-label="退款审核筛选">
            <button
              v-for="f in REFUND_FILTERS"
              :key="f.key"
              type="button"
              role="tab"
              :aria-selected="refundFilter === f.key"
              class="rf-chip"
              :class="{ 'is-active': refundFilter === f.key }"
              :disabled="refundsLoading"
              @click="setRefundFilter(f.key)"
            >{{ f.label }}（{{ refundFilterCount(f.key) }}）</button>
          </div>
        </div>

        <div class="o-stats">
          <div class="o-stat card">
            <span>待审核</span>
            <strong>{{ refundsData?.stats.pending ?? 0 }} 笔 · {{ fmtMoney(refundsData?.stats.pendingAmount ?? 0) }}</strong>
          </div>
          <div class="o-stat card">
            <span>已通过（已退款）</span>
            <strong>{{ refundsData?.stats.approved ?? 0 }} 笔 · {{ fmtMoney(refundsData?.stats.refundedAmount ?? 0) }}</strong>
          </div>
          <div class="o-stat card">
            <span>已驳回</span>
            <strong>{{ refundsData?.stats.rejected ?? 0 }} 笔</strong>
          </div>
          <div class="o-stat card">
            <span>全部退款记录</span>
            <strong>{{ refundsData?.stats.total ?? 0 }} 笔</strong>
          </div>
        </div>

        <div v-if="refundsError" class="a-error card" role="alert">
          <AppIcon name="info" :size="18" /> {{ refundsError }}
        </div>
        <div v-else-if="refundsLoading && !refundsData" class="a-empty card">正在加载退款申请…</div>
        <div v-else-if="!refundsData?.refunds.length" class="a-empty card">
          <AppIcon name="shield" :size="22" />
          <strong>{{ refundFilter === 'pending' ? '暂无待审核的退款申请' : '暂无退款记录' }}</strong>
          <span>{{ refundFilter === 'pending' ? '用户提交退款申请后会出现在这里。' : '换一个筛选条件再看看吧。' }}</span>
        </div>
        <div v-else class="a-list o-list rf-list" :class="{ 'is-loading': refundsLoading }">
          <article v-for="o in refundsData.refunds" :key="o.id" class="a-order rf-card card">
            <div class="rf-head">
              <div class="ao-col ao-col--main">
                <div class="ao-title-row">
                  <strong>{{ o.productTitle }}</strong>
                  <span class="tag" :class="`tag--${refundViewTone(o)}`">{{ refundViewLabel(o) }}</span>
                  <span class="tag tag--blue">{{ refundTypeLabel(o) }}</span>
                </div>
                <span class="ao-sub">{{ o.skuName }} × {{ o.quantity }} · {{ o.email }}</span>
                <span class="ao-no">订单号 {{ o.orderNo }} · 申请时间 {{ fmtDateTime(o.refundRequestedAt || o.createdAt) }}</span>
              </div>
              <div class="ao-col ao-col--amount">
                <small>应退金额</small>
                <strong class="rf-amount">{{ fmtMoney(refundAmountOf(o)) }}</strong>
                <small>实付 {{ fmtMoney(o.total) }}</small>
              </div>
              <div v-if="o.refundViewStatus === 'pending'" class="rf-actions">
                <button type="button" class="btn btn-secondary btn-sm" :disabled="reviewBusy" @click="openReview(o, 'reject')">驳回</button>
                <button type="button" class="btn btn-primary btn-sm" :disabled="reviewBusy" @click="openReview(o, 'approve')">通过并退款</button>
              </div>
              <button v-else type="button" class="btn btn-ghost btn-sm ao-toggle" :aria-expanded="!!expandedOrders[o.id]" @click="toggleOrder(o.id)">
                {{ expandedOrders[o.id] ? '收起进度' : '查看进度' }}
                <AppIcon :name="expandedOrders[o.id] ? 'chevron-up' : 'chevron-down'" :size="14" />
              </button>
            </div>

            <div class="rf-facts">
              <div><span>退款类型</span><strong>{{ refundTypeLabel(o) }}</strong></div>
              <div><span>剩余天数</span><strong>{{ o.refundRemainingDays != null ? `${o.refundRemainingDays} 天 / 30 天` : '—' }}</strong></div>
              <div><span>应退金额</span><strong>{{ fmtMoney(refundAmountOf(o)) }}</strong></div>
              <div><span>退款原因</span><strong>{{ o.refundReason || '—' }}</strong></div>
              <div v-if="o.refundViewStatus === 'pending'"><span>审核状态</span><strong>等待管理员审核</strong></div>
              <div v-if="o.refundViewStatus === 'approved'"><span>审核通过</span><strong>{{ fmtDateTime(o.refundReviewedAt || o.refundedAt) }}{{ o.refundReviewedBy ? ` · ${o.refundReviewedBy}` : '' }}</strong></div>
              <div v-if="o.refundViewStatus === 'rejected'"><span>驳回原因</span><strong>{{ o.refundRejectReason || '—' }}</strong></div>
              <div v-if="o.refundViewStatus === 'rejected'"><span>驳回时间</span><strong>{{ fmtDateTime(o.refundReviewedAt) }}</strong></div>
            </div>

            <div v-if="expandedOrders[o.id] || o.refundViewStatus === 'pending'" class="ao-timeline rf-timeline">
              <h4>订单进度</h4>
              <ol>
                <li v-for="(step, i) in o.timeline" :key="i">
                  <span class="dot" />
                  <span class="txt">{{ step.text }}</span>
                  <time>{{ fmtDateTime(step.at) }}</time>
                </li>
              </ol>
            </div>
          </article>
        </div>
      </section>

      <!-- 用户管理 -->
      <section v-else-if="tab === 'users'" class="panel">
        <div class="panel-head">
          <div>
            <h2>用户管理</h2>
            <p>查看平台注册用户的注册时间、注册序号、新人券发放状态、最近认证会话与订单 / 优惠券 / 权益卡概览，可按邮箱或用户 ID 搜索。</p>
          </div>
        </div>

        <div class="order-filter card user-filter">
          <form class="order-search" @submit.prevent="loadUsers">
            <input
              v-model="userFilters.q"
              class="input"
              type="search"
              placeholder="搜索邮箱 / 用户 ID"
              aria-label="搜索用户"
            />
            <button type="submit" class="btn btn-primary btn-sm" :disabled="usersLoading">
              <AppIcon name="search" :size="15" /> 查询
            </button>
            <button type="button" class="btn btn-ghost btn-sm" :disabled="usersLoading" @click="resetUserFilters">
              <AppIcon name="refresh" :size="15" /> 重置
            </button>
          </form>
        </div>

        <div class="o-stats">
          <div class="o-stat card">
            <span>注册用户总数</span>
            <strong>{{ usersData?.stats.total ?? 0 }} 人</strong>
          </div>
          <div class="o-stat card">
            <span>近 7 天新增注册</span>
            <strong>{{ usersData?.stats.last7Days ?? 0 }} 人</strong>
          </div>
          <div class="o-stat card">
            <span>已下单用户</span>
            <strong>{{ usersData?.stats.orderedUsers ?? 0 }} 人</strong>
          </div>
          <div class="o-stat card">
            <span>已支付用户</span>
            <strong>{{ usersData?.stats.paidUsers ?? 0 }} 人</strong>
          </div>
        </div>

        <div v-if="usersError" class="a-error card" role="alert">
          <AppIcon name="info" :size="18" /> {{ usersError }}
        </div>
        <div v-else-if="usersLoading && !usersData" class="a-empty card">正在加载用户…</div>
        <div v-else-if="!usersData?.users.length" class="a-empty card">
          <AppIcon name="users" :size="22" />
          <strong>{{ userFilters.q.trim() ? '没有找到匹配的用户' : '暂无注册用户' }}</strong>
          <span>{{ userFilters.q.trim() ? '换一个邮箱关键词或重置后重试。' : '用户在前台完成邮箱认证后会自动出现在这里。' }}</span>
        </div>
        <div v-else class="a-list u-list" :class="{ 'is-loading': usersLoading }">
          <article v-for="u in usersData.users" :key="u.id" class="user-card card">
            <div class="uc-main">
              <span class="uc-avatar" aria-hidden="true">{{ u.email.slice(0, 1).toUpperCase() }}</span>
              <div class="uc-info">
                <div class="uc-title-row">
                  <strong class="uc-email">{{ u.email }}</strong>
                  <span class="tag tag--blue">第 {{ u.seq }} 位注册用户</span>
                  <span class="tag" :class="u.newcomerGranted ? 'tag--purple' : 'tag--gray'">
                    {{ u.newcomerGranted ? '新人券已发放' : '未发放新人券' }}
                  </span>
                  <span v-if="u.online" class="tag tag--success">会话在线</span>
                </div>
                <div class="uc-meta">
                  <span>注册时间：{{ fmtDateTime(u.createdAt) }}</span>
                  <span>最近认证：{{ u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : '暂无会话记录' }}</span>
                  <span>用户 ID：{{ u.id }}</span>
                </div>
              </div>
            </div>
            <div class="uc-side">
              <div class="ap-stats">
                <span><b>{{ u.stats.orders }}</b>订单</span>
                <span><b>{{ u.stats.paidOrders }}</b>已支付</span>
                <span><b>{{ fmtPrice(u.stats.revenue) }}</b>成交(元)</span>
              </div>
              <div class="uc-extra">
                <span>优惠券：可用 {{ u.stats.availableCoupons }} · 锁定 {{ u.stats.lockedCoupons }} · 已用 {{ u.stats.usedCoupons }} / 共 {{ u.stats.coupons }} 张</span>
                <span>权益卡：生效 {{ u.stats.activeBenefits }} 张 / 共 {{ u.stats.benefits }} 张</span>
                <span>最近下单：{{ u.stats.lastOrderAt ? fmtDateTime(u.stats.lastOrderAt) : '暂无订单' }}</span>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- 优惠券活动 -->
      <section v-else-if="tab === 'plans'" class="panel">
        <div class="panel-head">
          <div>
            <h2>优惠券活动</h2>
            <p>修改优惠券面额、使用门槛、有效天数与活动状态；停用后前台不再展示、用户无法领取，已发放的券仍按发放时规则使用。</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" @click="openPlanCreate">
            <AppIcon name="plus" :size="15" /> 新增优惠券活动
          </button>
        </div>

        <div v-if="loading && !plans.length" class="a-empty card">正在加载优惠券活动…</div>
        <div v-else class="plan-grid">
          <article
            v-for="p in plans"
            :key="p.id"
            class="plan-card card"
            :class="{ 'is-off': p.enabled === false }"
          >
            <div class="pc-head">
              <span class="pc-amount"><small>¥</small>{{ fmtPrice(p.discount) }}</span>
              <div class="pc-title">
                <div class="pc-name-row">
                  <strong>{{ p.name }}</strong>
                  <span class="tag" :class="p.enabled === false ? 'tag--gray' : 'tag--success'">
                    {{ p.enabled === false ? '已停用' : '进行中' }}
                  </span>
                </div>
                <span class="pc-cond">
                  满 ¥{{ fmtPrice(p.threshold) }} 可用 · 领取后 {{ p.validDays }} 天有效 · {{ p.stackable ? '可与权益卡叠加' : '不可叠加' }}
                </span>
              </div>
            </div>
            <p class="pc-note">{{ p.note || '—' }}</p>
            <p class="pc-desc">{{ p.description || '暂无活动说明' }}</p>
            <div class="pc-meta">
              <span class="tag" :class="p.kind === 'newcomer' ? 'tag--purple' : 'tag--blue'">
                {{ p.kind === 'newcomer' ? '新人券 · 首次认证自动发放' : '手动领取' }}
              </span>
              <span class="pc-usage">已发放 {{ p.stats.issued }} · 可用 {{ p.stats.available }} · 已使用 {{ p.stats.used }}</span>
            </div>
            <div class="pc-actions">
              <button type="button" class="btn btn-secondary btn-sm" @click="openPlanEdit(p)">
                <AppIcon name="book" :size="15" /> 编辑活动
              </button>
              <button
                type="button"
                class="btn btn-sm"
                :class="p.enabled === false ? 'btn-primary' : 'btn-danger'"
                :disabled="planBusyId === p.id"
                @click="togglePlan(p)"
              >
                {{ planBusyId === p.id ? '处理中…' : p.enabled === false ? '启用活动' : '停用活动' }}
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- 商品编辑弹窗 -->
    <BaseDialog
      v-model:open="productDialogOpen"
      :title="`编辑商品 · ID ${productDraft?.id ?? ''}`"
      subtitle="修改后立即同步到前台商品卡片与详情页"
      :width="780"
    >
      <form v-if="productDraft" id="product-form" class="pd-form" @submit.prevent="saveProduct">
        <div class="pd-grid">
          <label class="a-field a-field--wide">
            <span>商品标题</span>
            <input v-model="productDraft.title" class="input" maxlength="60" placeholder="请输入商品标题" />
          </label>
          <label class="a-field">
            <span>商品分类</span>
            <select v-model="productDraft.category" class="input">
              <option v-for="c in REAL_CATEGORIES" :key="c" :value="c">{{ c }}</option>
            </select>
          </label>
          <label class="a-field">
            <span>商品图标</span>
            <select v-model="productDraft.icon" class="input">
              <option v-for="ic in ICON_OPTIONS" :key="ic.value" :value="ic.value">{{ ic.label }}</option>
            </select>
          </label>
          <label class="a-field">
            <span>角标文案 <small>最多 12 字</small></span>
            <input v-model="productDraft.corner" class="input" maxlength="12" placeholder="如 多渠道 / 免费" />
          </label>
          <label class="a-field">
            <span>详情页标题 <small>留空则使用商品标题</small></span>
            <input v-model="productDraft.pageTitle" class="input" maxlength="60" placeholder="详情页顶部标题" />
          </label>
          <label class="a-field a-field--wide">
            <span>商品描述 <small>展示在商品卡片与详情页，最多 200 字</small></span>
            <textarea v-model="productDraft.desc" class="textarea" rows="2" maxlength="200" placeholder="一句话介绍该商品" />
          </label>
          <label class="a-field a-field--wide">
            <span>标签 badges <small>用逗号分隔，最多 6 个，每个不超过 16 字</small></span>
            <input v-model="productDraft.badges" class="input" placeholder="如 自动发货，质保30天，支持开票" />
          </label>
          <label class="a-field a-field--wide">
            <span>卖点 chips <small>用逗号分隔，最多 6 个</small></span>
            <input v-model="productDraft.chips" class="input" placeholder="如 自助使用，不额外收费" />
          </label>
          <label class="a-field a-field--wide">
            <span>提示文案 hint <small>卡片底部提示，可留空</small></span>
            <input v-model="productDraft.hint" class="input" maxlength="120" placeholder="展示在卡片底部的提示语" />
          </label>
          <label class="a-field">
            <span>卡片展示起价 fromPrice <small>留空自动取最低规格价</small></span>
            <input v-model="productDraft.fromPrice" class="input" type="number" min="0" step="0.01" placeholder="留空自动计算" />
          </label>
          <label class="a-field">
            <span>价格单位 <small>如 /月、/份</small></span>
            <input v-model="productDraft.unit" class="input" maxlength="8" placeholder="/月" />
          </label>
          <label class="a-field">
            <span>价格文案 priceText <small>填写后覆盖价格显示，可留空</small></span>
            <input v-model="productDraft.priceText" class="input" maxlength="12" placeholder="如 即将开放 / 动态报价" />
          </label>
          <label class="a-field">
            <span>每单限购 <small>1–99 份</small></span>
            <input v-model.number="productDraft.limitPerOrder" class="input" type="number" min="1" max="99" step="1" />
          </label>
        </div>

        <label class="pd-check">
          <input v-model="productDraft.soldOut" type="checkbox" />
          <span>标记为缺货 / 暂未开放（前台显示“即将开放”，不可下单；与上架状态相互独立）</span>
        </label>

        <div class="pd-skus">
          <div class="pd-skus-head">
            <h4>规格与价格（{{ productDraft.skus.length }} 个）</h4>
            <button type="button" class="btn btn-secondary btn-sm" @click="addSku">
              <AppIcon name="plus" :size="14" /> 添加规格
            </button>
          </div>
          <div v-for="(s, i) in productDraft.skus" :key="i" class="pd-sku-row">
            <label class="a-field pd-sku-name">
              <span>规格名</span>
              <input v-model="s.name" class="input" maxlength="40" placeholder="如 菲区自助充值" />
            </label>
            <label class="a-field pd-sku-price">
              <span>价格（元）</span>
              <input v-model="s.price" class="input" type="number" min="0" step="0.01" placeholder="0" />
            </label>
            <label class="a-field pd-sku-unit">
              <span>单位</span>
              <input v-model="s.unit" class="input" maxlength="8" placeholder="/月" />
            </label>
            <label class="a-field pd-sku-stock">
              <span>库存文案</span>
              <input v-model="s.stock" class="input" maxlength="12" placeholder="充足" />
            </label>
            <label class="a-field pd-sku-note">
              <span>备注</span>
              <input v-model="s.note" class="input" maxlength="60" placeholder="选填" />
            </label>
            <button
              type="button"
              class="btn btn-danger btn-sm pd-sku-del"
              aria-label="删除该规格"
              title="删除该规格"
              @click="removeSku(i)"
            >
              <AppIcon name="close" :size="14" />
            </button>
          </div>
        </div>
        <p v-if="productError" class="field-error" role="alert">{{ productError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn-ghost" @click="productDialogOpen = false">取消</button>
        <button type="submit" form="product-form" class="btn btn-primary" :disabled="productSaving">
          {{ productSaving ? '保存中…' : '保存修改' }}
        </button>
      </template>
    </BaseDialog>

    <!-- 优惠券活动编辑弹窗 -->
    <BaseDialog
      v-model:open="planDialogOpen"
      :title="planDialogTitle"
      :subtitle="planDialogSubtitle"
      :width="580"
    >
      <form v-if="planDraft" id="plan-form" class="pd-form" @submit.prevent="savePlan">
        <div class="pd-grid">
          <label class="a-field a-field--wide">
            <span>活动 / 优惠券名称 <small>最多 20 字</small></span>
            <input v-model="planDraft.name" class="input" maxlength="20" placeholder="如 暑期特惠券" />
          </label>
          <label class="a-field">
            <span>优惠金额（元）</span>
            <input v-model="planDraft.discount" class="input" type="number" min="0.01" step="0.01" />
          </label>
          <label class="a-field">
            <span>使用门槛（元）<small>满多少可用，0 为无门槛</small></span>
            <input v-model="planDraft.threshold" class="input" type="number" min="0" step="0.01" />
          </label>
          <label class="a-field">
            <span>领取后有效天数 <small>1–3650</small></span>
            <input v-model.number="planDraft.validDays" class="input" type="number" min="1" max="3650" step="1" />
          </label>
          <label class="a-field a-field--wide">
            <span>券面短文案 note <small>展示在优惠券卡片上，可留空</small></span>
            <input v-model="planDraft.note" class="input" maxlength="40" placeholder="如 点击领取 · 30天有效" />
          </label>
          <label class="a-field a-field--wide">
            <span>活动说明 description <small>展示在优惠券活动弹窗中</small></span>
            <textarea v-model="planDraft.description" class="textarea" rows="3" maxlength="300" placeholder="活动规则说明" />
          </label>
        </div>
        <div class="pd-checks">
          <label class="pd-check">
            <input v-model="planDraft.stackable" type="checkbox" />
            <span>可与优惠权益卡叠加使用</span>
          </label>
          <label class="pd-check">
            <input v-model="planDraft.enabled" type="checkbox" />
            <span>启用该活动（停用后前台不展示、不可领取，已发放的券不受影响）</span>
          </label>
        </div>
        <p v-if="planError" class="field-error" role="alert">{{ planError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn-ghost" @click="planDialogOpen = false">取消</button>
        <button type="submit" form="plan-form" class="btn btn-primary" :disabled="planSaving">
          {{ planSaving ? '保存中…' : planDraft?.id === null ? '创建活动' : '保存修改' }}
        </button>
      </template>
    </BaseDialog>

    <!-- 退款审核确认弹窗 -->
    <BaseDialog
      v-model:open="reviewOpen"
      :title="reviewMode === 'approve' ? '通过退款审核' : '驳回退款申请'"
      :subtitle="reviewMode === 'approve' ? (app.isDemo ? '通过后将模拟原路退回退款金额，操作不可撤销' : '通过后将调用支付渠道原路退回退款金额，操作不可撤销') : '驳回后订单恢复为已完成状态'"
      :width="520"
      :closable="!reviewBusy"
      :close-on-backdrop="!reviewBusy"
    >
      <div v-if="reviewOrder" class="rf-review">
        <div class="rf-review-brief">
          <div class="rr-main">
            <strong>{{ reviewOrder.productTitle }}</strong>
            <span>{{ reviewOrder.email }} · 订单号 {{ reviewOrder.orderNo }}</span>
          </div>
          <span class="tag tag--blue">{{ refundTypeLabel(reviewOrder) }}</span>
        </div>
        <div class="rf-review-grid">
          <div><span>订单实付</span><strong>{{ fmtMoney(reviewOrder.total) }}</strong></div>
          <div><span>剩余天数</span><strong>{{ reviewOrder.refundRemainingDays != null ? `${reviewOrder.refundRemainingDays} 天 / 30 天` : '—' }}</strong></div>
          <div><span>退款金额</span><strong class="rr-amount">{{ fmtMoney(refundAmountOf(reviewOrder)) }}</strong></div>
          <div><span>退款原因</span><strong>{{ reviewOrder.refundReason || '—' }}</strong></div>
        </div>
        <label v-if="reviewMode === 'reject'" class="a-field rr-reason">
          <span>驳回原因（选填，将展示给用户）</span>
          <textarea
            v-model="reviewReason"
            class="textarea"
            rows="3"
            maxlength="200"
            placeholder="如：未检测到订阅掉线，或补充说明不符合退款条件的原因"
            :disabled="reviewBusy"
          />
        </label>
        <div v-else class="rf-review-tip">
          <AppIcon name="info" :size="15" />
          <span v-if="reviewOrder.productKind === 'benefit-card'">通过后权益卡保持作废，好友分享保持取消，退款 {{ fmtMoney(refundAmountOf(reviewOrder)) }} {{ app.isDemo ? '模拟原路退回' : '原路退回' }}。</span>
          <span v-else>通过后订单将变为“已退款”，按剩余 {{ reviewOrder.refundRemainingDays ?? 0 }} 天折算退款 {{ fmtMoney(refundAmountOf(reviewOrder)) }}（{{ app.isDemo ? '模拟原路退回' : '原路退回' }}）。</span>
        </div>
        <p v-if="reviewError" class="field-error" role="alert">{{ reviewError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-ghost" :disabled="reviewBusy" @click="reviewOpen = false">取消</button>
        <button v-if="reviewMode === 'approve'" type="button" class="btn btn-primary" :disabled="reviewBusy" @click="submitReview">
          {{ reviewBusy ? '处理中…' : '确认通过并退款' }}
        </button>
        <button v-else type="button" class="btn btn-danger" :disabled="reviewBusy" @click="submitReview">
          {{ reviewBusy ? '处理中…' : '确认驳回' }}
        </button>
      </template>
    </BaseDialog>

    <!-- 查看 Session 弹窗 -->
    <BaseDialog
      v-model:open="sessionOpen"
      title="用户提交的 Session"
      :subtitle="sessionInfo ? `订单号 ${sessionInfo.orderNo} · 仅用于本次充值，请勿外传` : ''"
      :width="620"
    >
      <div v-if="sessionInfo" class="ao-session">
        <textarea class="textarea ao-session-text" rows="8" readonly spellcheck="false" :value="sessionInfo.session" />
        <p class="ao-session-tip">
          <AppIcon name="shield" :size="14" />
          <span>Session 为敏感登录凭据，仅用于为对应用户完成本次充值。完成充值后请在订单中点击“完成充值”。</span>
        </p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="sessionOpen = false">关闭</button>
        <button type="button" class="btn btn-primary" @click="copySession">
          <AppIcon name="copy" :size="14" /> 复制 Session
        </button>
      </template>
    </BaseDialog>

    <!-- 完成充值弹窗 -->
    <BaseDialog
      v-model:open="deliverOpen"
      title="完成充值"
      subtitle="确认已使用用户 Session 完成充值后，将订单标记为已完成并通知用户"
      :width="520"
      :closable="!deliverSubmitting"
      :close-on-backdrop="!deliverSubmitting"
    >
      <div v-if="deliverOrder" class="rf-review">
        <div class="rf-review-brief">
          <div class="rr-main">
            <strong>{{ deliverOrder.productTitle }}</strong>
            <span>{{ deliverOrder.email }} · 订单号 {{ deliverOrder.orderNo }}</span>
          </div>
          <span class="tag tag--blue">{{ deliverOrder.skuName }} × {{ deliverOrder.quantity }}</span>
        </div>
        <div class="rf-review-grid">
          <div><span>充值账号</span><strong>{{ deliverOrder.account || '—' }}</strong></div>
          <div><span>实付金额</span><strong>{{ fmtMoney(deliverOrder.total) }}</strong></div>
          <div><span>兑换方式</span><strong>{{ deliverOrder.redeemMode === 'later' ? '稍后兑换' : '立即兑换' }}</strong></div>
          <div><span>是否已提交 Session</span><strong>{{ deliverOrder.hasSession ? '已提交' : '未提交' }}</strong></div>
        </div>
        <label class="a-field rr-reason">
          <span>交付备注（选填，将展示给用户）</span>
          <textarea
            v-model="deliverNote"
            class="textarea"
            rows="2"
            maxlength="200"
            placeholder="如：已开通 Plus 1 个月，到期时间 2027-01-17"
            :disabled="deliverSubmitting"
          />
        </label>
        <p v-if="deliverError" class="field-error" role="alert">{{ deliverError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-ghost" :disabled="deliverSubmitting" @click="deliverOpen = false">取消</button>
        <button type="button" class="btn btn-primary" :disabled="deliverSubmitting" @click="submitDeliver">
          {{ deliverSubmitting ? '提交中…' : '确认完成充值' }}
        </button>
      </template>
    </BaseDialog>

    <Transition name="fade">
      <div v-if="toast" class="a-toast" :class="`a-toast--${toast.tone}`" role="status">{{ toast.text }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.admin-page {
  min-height: 100vh;
  padding: 26px 0 56px;
  background-color: var(--page);
  background-image: var(--page-top);
  background-repeat: no-repeat;
}

.admin-page--login {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 16px;
}

.admin-shell {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* ------------------------------- 登录 ------------------------------- */

.admin-login {
  width: 100%;
  max-width: 452px;
  padding: 30px 28px;
  display: flex;
  flex-direction: column;
  gap: 13px;
}

.login-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.admin-login h1 {
  font-size: 24px;
  font-weight: 800;
  color: var(--ink);
}

.admin-sub {
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--muted);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 2px;
}

.login-form .input {
  width: 100%;
}

.login-hint {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--amber-soft);
  color: var(--amber-text);
  font-size: 12.5px;
  line-height: 1.65;
}

.login-hint :deep(svg) {
  flex: none;
  margin-top: 2px;
}

.login-hint code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  padding: 1px 5px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--amber-text) 14%, transparent);
}

.login-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: center;
  margin-top: 2px;
  font-size: 13px;
  font-weight: 600;
  color: var(--indigo);
}

.flip {
  transform: scaleX(-1);
}

/* ------------------------------- 通用字段 ------------------------------- */

.a-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.a-field > span {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
}

.a-field > span small {
  font-size: 12px;
  font-weight: 400;
  color: var(--muted);
}

.a-error {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  color: var(--danger);
  font-size: 13.5px;
  font-weight: 600;
}

.a-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 36px 16px;
  color: var(--muted);
  font-size: 13.5px;
  text-align: center;
}

.a-empty strong {
  color: var(--ink);
  font-size: 15px;
}

/* ------------------------------- 顶栏 ------------------------------- */

.admin-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 18px;
}

.top-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.admin-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 12px 0 4px;
  border-radius: 999px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 13px;
  font-weight: 700;
}

.admin-chip .avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-gradient);
  color: #fff;
  font-size: 12px;
  font-weight: 800;
}

/* ------------------------------- 概览 ------------------------------- */

.ov-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.ov-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.ov-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
}

.ov-num {
  font-size: 23px;
  font-weight: 800;
  line-height: 1.2;
  color: var(--ink);
}

.ov-num em {
  font-style: normal;
  font-size: 14px;
  font-weight: 600;
  color: var(--muted);
  margin-left: 3px;
}

.ov-card small {
  font-size: 12px;
  color: var(--muted);
}

/* ------------------------------- Tab ------------------------------- */

.admin-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.admin-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 42px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--ink-2);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.18s ease;
}

.admin-tab:hover {
  border-color: var(--indigo);
  color: var(--indigo);
}

.admin-tab.is-active {
  background: var(--primary-gradient);
  border-color: transparent;
  color: #fff;
  box-shadow: 0 8px 18px rgba(88, 71, 232, 0.25);
}

.tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 14%, transparent);
  font-size: 11.5px;
  font-weight: 800;
}

.refresh-btn {
  margin-left: auto;
}

/* ------------------------------- 面板与商品 ------------------------------- */

.panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.panel-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.panel-head h2 {
  font-size: 19px;
  font-weight: 800;
  color: var(--ink);
}

.panel-head p {
  margin-top: 4px;
  max-width: 760px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--muted);
}

.a-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.a-product {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  padding: 16px 18px;
}

.a-product.is-off {
  background: color-mix(in srgb, var(--card) 78%, var(--page));
}

.ap-main {
  display: flex;
  gap: 14px;
  flex: 1 1 420px;
  min-width: 0;
}

.icon-tile {
  flex: none;
  width: 58px;
  height: 58px;
  border-radius: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.icon-tile--gpt {
  background: var(--purple-soft);
  color: var(--purple-text);
}

.icon-tile--codex {
  background: var(--blue-soft);
  color: var(--blue-text);
}

.icon-tile--gemini {
  background: var(--teal-soft);
  color: var(--teal-text);
}

.icon-tile--coupon {
  background: var(--rose-soft);
  color: var(--danger);
}

.ap-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ap-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ap-title {
  font-size: 16px;
  font-weight: 800;
  color: var(--ink);
}

.ap-id {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
}

.ap-desc {
  font-size: 13px;
  line-height: 1.6;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.ap-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 12.5px;
  color: var(--ink-2);
}

.ap-skus {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}

.ap-sku {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--card-2);
  font-size: 12px;
  color: var(--ink-2);
}

.ap-sku em {
  font-style: normal;
  font-weight: 600;
}

.ap-sku b {
  color: var(--indigo);
  font-weight: 800;
}

.ap-sku small {
  color: var(--muted);
}

.ap-side {
  flex: 0 0 224px;
  margin-left: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ap-stats {
  display: flex;
  gap: 6px;
}

.ap-stats span {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 6px 4px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--card-2);
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}

.ap-stats b {
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ink);
}

.ap-actions {
  display: flex;
  gap: 8px;
}

.ap-actions .btn {
  flex: 1;
}

/* ------------------------------- 订单 ------------------------------- */

.order-filter {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px 16px;
}

.a-field--inline {
  flex: 1 1 190px;
  max-width: 280px;
}

.a-field--inline .input {
  width: 100%;
  height: 42px;
  font-size: 13.5px;
}

.order-search {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 280px;
}

.order-search .input {
  flex: 1;
  min-width: 0;
  height: 42px;
  font-size: 13.5px;
}

.order-search .btn {
  height: 42px;
  flex: none;
}

.o-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.o-stat {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.o-stat span {
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}

.o-stat strong {
  font-size: 16.5px;
  font-weight: 800;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.by-product {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sub-title {
  font-size: 13.5px;
  font-weight: 800;
  color: var(--ink);
}

.bp-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bp-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--card-2);
  font-size: 12.5px;
  color: var(--ink-2);
}

.bp-row strong {
  flex: 1 1 160px;
  font-size: 13px;
  color: var(--ink);
  min-width: 0;
  overflow-wrap: anywhere;
}

.bp-danger {
  color: var(--danger);
  font-weight: 600;
}

.o-list.is-loading {
  opacity: 0.6;
  pointer-events: none;
}

.a-order {
  overflow: hidden;
}

.ao-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 16px;
  cursor: pointer;
}

.ao-head:hover {
  background: color-mix(in srgb, var(--purple-soft) 42%, transparent);
}

.ao-col--main {
  flex: 1 1 260px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ao-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ao-title-row strong {
  font-size: 14.5px;
  font-weight: 800;
  color: var(--ink);
}

.ao-sub {
  font-size: 12.5px;
  color: var(--ink-2);
  overflow-wrap: anywhere;
}

.ao-no {
  font-size: 12px;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.ao-col--amount {
  flex: none;
  margin-left: auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.ao-col--amount strong {
  font-size: 16px;
  font-weight: 800;
  color: var(--ink);
}

.ao-col--amount small {
  font-size: 11.5px;
  color: var(--muted);
}

.ao-toggle {
  flex: none;
}

.ao-detail {
  padding: 14px 16px 16px;
  border-top: 1px dashed var(--line);
  background: var(--card-2);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ao-detail-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 16px;
}

.ao-detail-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ao-detail-grid span {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
}

.ao-detail-grid strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.ao-fulfill {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card-2);
}

.ao-fulfill-tip {
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.ao-session {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ao-session-text {
  min-height: 150px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  word-break: break-all;
}

.ao-session-tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--muted);
}

.ao-session-tip :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

.ao-timeline h4 {
  margin-bottom: 6px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ink);
}

.ao-timeline ol {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ao-timeline li {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--ink-2);
}

.ao-timeline .dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--indigo);
}

.ao-timeline .txt {
  flex: 1 1 200px;
}

.ao-timeline time {
  font-size: 12px;
  color: var(--muted);
}

/* ------------------------------- 退款审核 ------------------------------- */

.rf-filter {
  padding: 10px 12px;
}

.rf-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rf-chip {
  height: 32px;
  padding: 0 13px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 600;
  transition: border-color 0.2s, background 0.2s, color 0.2s;
}

.rf-chip:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--indigo) 45%, var(--line));
}

.rf-chip.is-active {
  border-color: var(--indigo);
  background: var(--purple-soft);
  color: var(--indigo);
}

.rf-chip:disabled {
  opacity: 0.6;
}

.rf-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 16px;
}

.rf-amount {
  color: var(--danger) !important;
}

.rf-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.rf-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px 16px;
  padding: 12px 16px 14px;
  border-top: 1px dashed var(--line);
  background: var(--card-2);
}

.rf-facts > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.rf-facts span {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
}

.rf-facts strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.rf-timeline {
  padding: 12px 16px 14px;
  border-top: 1px dashed var(--line);
}

.rf-review {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rf-review-brief {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card-2);
}

.rr-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.rr-main strong {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.rr-main span {
  font-size: 12px;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.rf-review-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}

.rf-review-grid > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.rf-review-grid span {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
}

.rf-review-grid strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.rf-review-grid .rr-amount {
  font-size: 16px;
  font-weight: 800;
  color: var(--danger);
}

.rr-reason {
  margin: 0;
}

.rr-reason span {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink-2);
}

.rf-review-tip {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--amber-soft);
  color: var(--amber-text);
  font-size: 12.5px;
  line-height: 1.55;
}

.rf-review-tip :deep(svg) {
  flex: none;
  margin-top: 2px;
}

/* ------------------------------- 优惠券活动 ------------------------------- */

.plan-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.plan-card {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.plan-card.is-off {
  background: color-mix(in srgb, var(--card) 78%, var(--page));
}

.pc-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pc-amount {
  flex: none;
  width: 76px;
  height: 62px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--primary-gradient-soft);
  color: var(--indigo);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 800;
}

.pc-amount small {
  font-size: 13px;
  font-weight: 700;
  margin-right: 1px;
}

.pc-title {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pc-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pc-name-row strong {
  font-size: 16px;
  font-weight: 800;
  color: var(--ink);
}

.pc-cond {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--muted);
}

.pc-note {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
}

.pc-desc {
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.pc-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.pc-usage {
  font-size: 12px;
  color: var(--muted);
}

.pc-actions {
  display: flex;
  gap: 8px;
  margin-top: auto;
  padding-top: 4px;
}

.pc-actions .btn {
  flex: 1;
}

/* ------------------------------- 弹窗表单 ------------------------------- */

.pd-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.pd-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.a-field--wide {
  grid-column: 1 / -1;
}

.pd-form .input,
.pd-form .textarea {
  width: 100%;
}

.pd-form .input {
  height: 42px;
  font-size: 13.5px;
}

.pd-form .textarea {
  font-size: 13.5px;
}

.pd-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--ink-2);
  cursor: pointer;
}

.pd-check input {
  flex: none;
  width: 15px;
  height: 15px;
  margin-top: 2px;
  accent-color: var(--indigo);
}

.pd-checks {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pd-skus {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}

.pd-skus-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.pd-skus-head h4 {
  font-size: 14px;
  font-weight: 800;
  color: var(--ink);
}

.pd-sku-row {
  display: grid;
  grid-template-columns: 1.3fr 0.8fr 0.55fr 0.7fr 1.25fr auto;
  gap: 8px;
  align-items: end;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card-2);
}

.pd-sku-del {
  height: 42px;
  padding: 0 12px;
}

/* ------------------------------- Toast ------------------------------- */

.a-toast {
  position: fixed;
  left: 50%;
  top: 22px;
  transform: translateX(-50%);
  z-index: 90;
  max-width: calc(100vw - 32px);
  padding: 10px 18px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--card);
  font-size: 13.5px;
  font-weight: 700;
  text-align: center;
  box-shadow: var(--shadow-float);
}

.a-toast--success {
  background: var(--success);
  color: #fff;
}

.a-toast--error {
  background: var(--danger);
  color: #fff;
}

/* ------------------------------- 用户管理 ------------------------------- */

.user-filter {
  padding: 12px 16px;
}

.user-filter .order-search {
  flex: 1 1 100%;
  max-width: 680px;
}

.u-list.is-loading {
  opacity: 0.6;
  pointer-events: none;
}

.user-card {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px 18px;
  padding: 14px 18px;
}

.uc-main {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex: 1 1 360px;
  min-width: 0;
}

.uc-avatar {
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-gradient-soft);
  color: var(--indigo);
  font-size: 16px;
  font-weight: 800;
  border: 1px solid var(--line);
}

.uc-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.uc-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
}

.uc-email {
  font-size: 15px;
  font-weight: 800;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.uc-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12.5px;
  color: var(--muted);
}

.uc-meta span {
  overflow-wrap: anywhere;
}

.uc-side {
  flex: 0 0 270px;
  margin-left: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.uc-extra {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  color: var(--muted);
  text-align: right;
  overflow-wrap: anywhere;
}

/* ------------------------------- 响应式 ------------------------------- */

@media (max-width: 1000px) {
  .ov-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .plan-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .a-product {
    padding: 14px;
  }

  .ap-main {
    flex-basis: 100%;
  }

  .ap-side {
    flex: 1 1 100%;
    margin-left: 0;
  }

  .uc-side {
    flex: 1 1 100%;
    margin-left: 0;
  }

  .uc-extra {
    text-align: left;
  }

  .ao-detail-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .rf-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .o-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pd-sku-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pd-sku-name,
  .pd-sku-note {
    grid-column: 1 / -1;
  }

  .pd-sku-del {
    grid-column: 1 / -1;
  }
}

@media (max-width: 620px) {
  .admin-page {
    padding: 14px 0 40px;
  }

  .admin-shell {
    padding: 0 12px;
    gap: 12px;
  }

  .admin-login {
    padding: 24px 18px;
  }

  .admin-top {
    padding: 12px;
  }

  .top-actions {
    width: 100%;
  }

  .ov-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .ov-card {
    padding: 12px;
  }

  .ov-num {
    font-size: 20px;
  }

  .admin-tabs {
    gap: 6px;
  }

  .admin-tab {
    height: 38px;
    padding: 0 12px;
    font-size: 13px;
  }

  .refresh-btn {
    margin-left: 0;
  }

  .a-field--inline {
    flex-basis: 100%;
    max-width: none;
  }

  .order-search {
    flex-basis: 100%;
    flex-wrap: wrap;
  }

  .order-search .input {
    flex-basis: 100%;
  }

  .pd-grid {
    grid-template-columns: 1fr;
  }

  .ao-detail-grid {
    grid-template-columns: 1fr;
  }

  .rf-facts {
    grid-template-columns: 1fr;
  }

  .rf-actions {
    width: 100%;
  }

  .rf-actions .btn {
    flex: 1;
  }

  .rf-head {
    padding: 12px;
  }

  .rf-facts,
  .rf-timeline {
    padding: 12px;
  }

  .ao-col--amount {
    margin-left: 0;
  }

  .icon-tile {
    width: 48px;
    height: 48px;
    border-radius: 13px;
  }
}
</style>
