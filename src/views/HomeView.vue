<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { CouponPlan, Product } from '@/api/types';
import AppIcon from '@/components/AppIcon.vue';
import BaseDialog from '@/components/BaseDialog.vue';
import CouponClaimDialog from '@/components/CouponClaimDialog.vue';
import ProductCard from '@/components/ProductCard.vue';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import { copyText } from '@/utils/format';

const app = useAppStore();
const user = useUserStore();
const ui = useUiStore();
const router = useRouter();

const HOT = '热销';
const activeCategory = ref(HOT);
const keyword = ref('');
const categoryOpen = ref(false);
const couponOpen = ref(false);
const activePlan = ref<CouponPlan | null>(null);

onMounted(() => {
  app.loadCatalog(true).catch(() => { /* 错误展示在页面内 */ });
});

const categoryList = computed(() => {
  const total = app.products.length;
  const list = app.categories.map(name => ({
    name,
    count: name === HOT ? total : app.products.filter(p => p.category === name).length,
  }));
  return list.filter(item => item.count > 0);
});

watch(categoryList, list => {
  if (!list.length) {
    activeCategory.value = HOT;
    return;
  }
  if (!list.some(item => item.name === activeCategory.value)) {
    activeCategory.value = list.some(item => item.name === HOT) ? HOT : list[0].name;
  }
}, { immediate: true });

const baseProducts = computed<Product[]>(() => {
  if (activeCategory.value === HOT) return app.products;
  if (!categoryList.value.some(item => item.name === activeCategory.value)) return app.products;
  return app.products.filter(p => p.category === activeCategory.value);
});

const filteredProducts = computed<Product[]>(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return baseProducts.value;
  return baseProducts.value.filter(p => p.title.toLowerCase().includes(kw));
});

const countText = computed(() => {
  const found = filteredProducts.value.length;
  const total = baseProducts.value.length;
  if (keyword.value.trim()) return `找到 ${found} 件商品 · 本分类共 ${total} 件`;
  return `共 ${found} 件商品`;
});

const currentTitle = computed(() => (activeCategory.value === HOT ? '全部商品' : activeCategory.value));

function selectCategory(name: string) {
  activeCategory.value = name;
  categoryOpen.value = false;
}

function clearKeyword() {
  keyword.value = '';
}

function openCoupon(plan: CouponPlan) {
  activePlan.value = plan;
  couponOpen.value = true;
}

function couponState(plan: CouponPlan) {
  const held = user.couponForPlan(plan.id);
  if (held) {
    return held.state === 'locked'
      ? { label: '使用中', cta: '查看', owned: true }
      : { label: '已拥有', cta: '查看', owned: true };
  }
  if (plan.kind === 'newcomer') {
    return user.loggedIn
      ? { label: '已认证', cta: '查看', owned: false }
      : { label: '认证自动领', cta: '去认证', owned: false };
  }
  return user.loggedIn
    ? { label: '点击领取', cta: '领取', owned: false }
    : { label: '登录领取', cta: '去登录', owned: false };
}

function goLoginFromCoupon() {
  router.push('/login?redirect=/');
}

async function onShare() {
  const url = window.location.href;
  const ok = await copyText(url);
  if (ok) ui.toast('分享已复制', 'success');
  else ui.openShareManual(url, '复制分享内容');
}
</script>

<template>
  <div class="home shell">
    <!-- 页面标题 -->
    <section class="home-intro">
      <div>
        <h1 class="page-title">商品中心</h1>
        <p class="page-sub">选择需要的 GPT 订阅服务 · 认证邮箱后自动匹配优惠券与优惠权益卡</p>
      </div>
      <span class="pill intro-pill">
        <AppIcon name="shield" :size="13" />
        {{ app.isDemo ? '演示站点 · 支付与验证码均为模拟' : (app.site?.domainTip || '官方自助充值 · 失败退款 · 30 天质保') }}
      </span>
    </section>

    <!-- 优惠券横条 -->
    <section class="coupon-strip" aria-label="优惠券领取">
      <button
        v-for="plan in app.couponPlans"
        :key="plan.id"
        type="button"
        class="coupon-card"
        :class="{ 'is-owned': couponState(plan).owned }"
        @click="openCoupon(plan)"
      >
        <span class="coupon-amount">
          <span class="coupon-cur">¥</span>
          <strong>{{ plan.discount }}</strong>
        </span>
        <span class="coupon-info">
          <strong class="coupon-name">{{ plan.name }}</strong>
          <span class="coupon-cond">满 ¥{{ plan.threshold }} 可用 · {{ plan.kind === 'newcomer' ? '首次认证自动发放' : `领取后 ${plan.validDays} 天有效` }}</span>
        </span>
        <span class="coupon-cta">
          <span class="coupon-state">{{ couponState(plan).label }}</span>
          <span class="coupon-btn">{{ couponState(plan).cta }}</span>
        </span>
      </button>
    </section>

    <div class="home-layout">
      <!-- 分类侧栏（桌面） -->
      <aside class="category-panel card" aria-label="商品分类">
        <h2 class="panel-title">
          <AppIcon name="category" :size="18" />
          商品分类
        </h2>
        <div class="category-list">
          <button
            v-for="item in categoryList"
            :key="item.name"
            type="button"
            class="category-item"
            :class="{ 'is-active': activeCategory === item.name }"
            @click="selectCategory(item.name)"
          >
            <span class="category-name">{{ item.name === HOT ? '热销' : item.name }}</span>
            <span class="category-count">{{ item.count }}</span>
          </button>
        </div>

        <div class="panel-tip">
          <AppIcon name="info" :size="15" />
          <p>首次认证邮箱自动赠送新人券；购买权益卡后每单再减 20 元，可与优惠券叠加。</p>
        </div>
      </aside>

      <!-- 商品区 -->
      <section class="product-area">
        <div class="toolbar card">
          <div class="toolbar-left">
            <button type="button" class="btn btn-secondary btn-sm category-trigger" @click="categoryOpen = true">
              <AppIcon name="category" :size="15" />
              {{ activeCategory === HOT ? '全部分类' : activeCategory }}
              <AppIcon name="chevron-down" :size="14" />
            </button>
            <div class="toolbar-titles">
              <h2>{{ currentTitle }}</h2>
              <span class="toolbar-count">{{ countText }}</span>
            </div>
          </div>

          <div class="toolbar-right">
            <label class="search-box">
              <AppIcon name="search" :size="16" />
              <input
                v-model="keyword"
                type="search"
                class="search-input"
                :placeholder="`在“${currentTitle}”中搜索商品`"
                aria-label="搜索商品"
              >
              <button v-if="keyword" type="button" class="search-clear" aria-label="清空搜索" @click="clearKeyword">
                <AppIcon name="close" :size="14" />
              </button>
            </label>
            <button type="button" class="btn btn-secondary btn-sm share-btn" @click="onShare">
              <AppIcon name="share" :size="15" />
              分享
            </button>
          </div>
        </div>

        <!-- 加载中 -->
        <div v-if="app.loading && !app.catalog" class="product-grid" aria-busy="true">
          <div v-for="n in 6" :key="n" class="skeleton-card card">
            <span class="skeleton skeleton-icon" />
            <span class="skeleton skeleton-title" />
            <span class="skeleton skeleton-line" />
            <span class="skeleton skeleton-line skeleton-line--short" />
            <span class="skeleton skeleton-price" />
          </div>
        </div>

        <!-- 加载失败 -->
        <div v-else-if="app.loadError && !app.catalog" class="empty card">
          <span class="empty-icon"><AppIcon name="info" :size="26" /></span>
          <strong>商品信息加载失败</strong>
          <p>{{ app.loadError }}</p>
          <button type="button" class="btn btn-primary" @click="app.loadCatalog(true).catch(() => {})">重新加载</button>
        </div>

        <!-- 商品网格 -->
        <div v-else-if="filteredProducts.length" class="product-grid">
          <ProductCard v-for="product in filteredProducts" :key="product.id" :product="product" />
        </div>

        <!-- 无结果 -->
        <div v-else class="empty card">
          <span class="empty-icon"><AppIcon name="search" :size="26" /></span>
          <strong>没有找到相关商品</strong>
          <p>换个关键词试试，或清空搜索查看“{{ currentTitle }}”下的全部商品。</p>
          <button type="button" class="btn btn-primary" @click="clearKeyword">清空搜索</button>
        </div>
      </section>
    </div>

    <!-- 移动端分类抽屉 -->
    <BaseDialog v-model:open="categoryOpen" title="商品分类" subtitle="选择分类查看对应商品" :width="400">
      <div class="category-list category-list--dialog">
        <button
          v-for="item in categoryList"
          :key="item.name"
          type="button"
          class="category-item"
          :class="{ 'is-active': activeCategory === item.name }"
          @click="selectCategory(item.name)"
        >
          <span class="category-name">{{ item.name }}</span>
          <span class="category-count">{{ item.count }}</span>
        </button>
      </div>
    </BaseDialog>

    <CouponClaimDialog v-model:open="couponOpen" :plan="activePlan" @login="goLoginFromCoupon" />
  </div>
</template>

<style scoped>
.home { padding-top: 26px; }

.home-intro {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.page-title {
  font-size: 26px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.page-sub {
  margin-top: 4px;
  font-size: 13px;
  color: var(--muted);
}

.intro-pill { flex: none; }

/* 优惠券横条 */
.coupon-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.coupon-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 12px 12px 12px 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--card);
  box-shadow: var(--shadow-card);
  text-align: left;
  transition: transform 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.coupon-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--indigo) 45%, var(--line));
  box-shadow: 0 12px 26px rgba(37, 30, 82, 0.1);
}

.coupon-amount {
  flex: none;
  display: flex;
  align-items: baseline;
  justify-content: center;
  width: 78px;
  height: 76px;
  padding-top: 19px;
  background: var(--primary-gradient);
  color: #fff;
  position: relative;
}

.coupon-amount::after {
  content: '';
  position: absolute;
  top: 8px;
  right: -1px;
  bottom: 8px;
  border-right: 2px dashed color-mix(in srgb, var(--card) 70%, transparent);
}

.coupon-card.is-owned .coupon-amount { background: linear-gradient(160deg, #8b93a9, #6b7690); }

.coupon-cur { font-size: 13px; font-weight: 700; margin-right: 1px; }

.coupon-amount strong {
  font-size: 30px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.02em;
}

.coupon-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.coupon-name {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.coupon-cond {
  font-size: 11px;
  line-height: 1.45;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.coupon-cta {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
}

.coupon-state { font-size: 10px; font-weight: 600; color: var(--muted); white-space: nowrap; }

.coupon-btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.coupon-card.is-owned .coupon-btn { background: var(--teal-soft); color: var(--teal-text); }

/* 主体布局 */
.home-layout {
  display: grid;
  grid-template-columns: 224px minmax(0, 1fr);
  gap: 18px;
  margin-top: 18px;
  align-items: start;
}

.category-panel {
  position: sticky;
  top: calc(var(--header-h) + 16px);
  padding: 18px 14px 14px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 8px 12px;
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}

.panel-title :deep(svg) { color: var(--indigo); }

.category-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.category-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--ink-2);
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  transition: background 0.2s, color 0.2s, border-color 0.2s;
}

.category-item:hover { background: var(--purple-soft); color: var(--indigo); }

.category-item.is-active {
  border-color: color-mix(in srgb, var(--indigo) 28%, transparent);
  background: var(--purple-soft);
  color: var(--indigo);
  font-weight: 700;
}

.category-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--muted) 12%, transparent);
  color: var(--muted);
  font-size: 11px;
  font-weight: 700;
}

.category-item.is-active .category-count {
  background: var(--indigo);
  color: #fff;
}

.panel-tip {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 14px;
  padding: 10px 11px;
  border-radius: 12px;
  background: var(--card-2);
  border: 1px dashed var(--line);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}

.panel-tip :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

/* 工具条 */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: 16px;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.category-trigger { display: none; }

.toolbar-titles {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.toolbar-titles h2 {
  font-size: 18px;
  font-weight: 800;
  color: var(--ink);
  white-space: nowrap;
}

.toolbar-count {
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 260px;
  height: 38px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--card-2);
  color: var(--muted);
  transition: border-color 0.2s, box-shadow 0.2s;
}

.search-box:focus-within {
  border-color: var(--indigo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--indigo) 14%, transparent);
  background: var(--card);
}

.search-box :deep(svg) { flex: none; }

.search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-size: 13px;
}

.search-input::-webkit-search-cancel-button { display: none; }

.search-clear {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: color-mix(in srgb, var(--muted) 18%, transparent);
  color: var(--muted);
}

.share-btn { height: 38px; border-radius: 11px; }

/* 商品网格 */
.product-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px 18px;
  min-height: 250px;
}

.skeleton {
  display: block;
  border-radius: 8px;
  background: linear-gradient(90deg, var(--card-2) 25%, color-mix(in srgb, var(--line) 60%, var(--card-2)) 50%, var(--card-2) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.3s infinite linear;
}

.skeleton-icon { width: 54px; height: 54px; border-radius: 15px; }
.skeleton-title { width: 65%; height: 18px; }
.skeleton-line { width: 100%; height: 13px; }
.skeleton-line--short { width: 72%; }
.skeleton-price { width: 34%; height: 24px; margin-top: auto; }

@keyframes shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 52px 20px;
  text-align: center;
}

.empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  margin-bottom: 4px;
  border-radius: 18px;
  background: var(--purple-soft);
  color: var(--indigo);
}

.empty strong { font-size: 16px; color: var(--ink); }
.empty p { max-width: 360px; font-size: 13px; color: var(--muted); line-height: 1.65; }
.empty .btn { margin-top: 8px; }

.category-list--dialog { gap: 6px; }
.category-list--dialog .category-item { height: 46px; }

@media (max-width: 1180px) {
  .coupon-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 1023px) {
  .home-layout { grid-template-columns: 1fr; }
  .category-panel { display: none; }
  .category-trigger { display: inline-flex; }
  .product-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 767px) {
  .home { padding-top: 14px; }
  .home-intro { flex-direction: column; align-items: flex-start; gap: 8px; margin-bottom: 12px; }
  .page-title { font-size: 21px; }
  .page-sub { font-size: 12px; }

  .coupon-strip {
    display: flex;
    gap: 10px;
    margin: 0 -14px;
    padding: 2px 14px 8px;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }
  .coupon-strip::-webkit-scrollbar { display: none; }
  .coupon-card { flex: 0 0 268px; scroll-snap-align: start; }
  .coupon-amount { width: 68px; height: 68px; padding-top: 16px; }
  .coupon-amount strong { font-size: 26px; }

  .home-layout { margin-top: 12px; gap: 12px; }

  .toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    padding: 10px;
    margin-bottom: 10px;
  }
  .toolbar-left { justify-content: space-between; }
  .toolbar-right { width: 100%; }
  .search-box { flex: 1; width: auto; }
  .share-btn { padding: 0 12px; }
  .toolbar-titles { flex-direction: column; align-items: flex-start; gap: 0; }
  .toolbar-titles h2 { font-size: 16px; }
  .toolbar-count { font-size: 11px; white-space: normal; }
  .category-trigger { height: 38px; flex: none; }

  .product-grid { gap: 10px; }
}
</style>
