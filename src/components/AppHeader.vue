<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';
import BrandLogo from './BrandLogo.vue';

const app = useAppStore();
const user = useUserStore();
const ui = useUiStore();
const orders = useOrdersStore();
const route = useRoute();
const router = useRouter();

const moreOpen = ref(false);
const loggingOut = ref(false);

const brand = computed(() => app.site?.brand || 'AI云充');
const tagline = computed(() => app.site?.tagline || 'GPT订阅服务');
const domainTip = computed(() => app.site?.domainTip || (app.isDemo ? '演示站点 · 仅供学习交流，支付与验证码均为模拟' : '官方自助充值 · 失败退款 · 30 天质保'));
const avatarLetter = computed(() => (user.user?.email || '?').slice(0, 1).toUpperCase());

const navItems = [
  { label: '首页', to: '/', icon: 'bag' },
  { label: '常见问题', to: '/faq', icon: 'help' },
  { label: '我的订单', to: '/orders', icon: 'list' },
];

function isActive(to: string) {
  if (to === '/') return route.path === '/';
  return route.path === to || route.path.startsWith(`${to}/`);
}

async function handleLogout() {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    await user.logout();
    orders.reset();
    moreOpen.value = false;
    ui.toast('已退出登录', 'success');
    if (route.meta.requiresAuth) await router.push('/');
  } finally {
    loggingOut.value = false;
  }
}

function goMore(to: string) {
  moreOpen.value = false;
  router.push(to);
}

function openFromMore(kind: 'tutorial' | 'cs') {
  moreOpen.value = false;
  if (kind === 'tutorial') ui.openTutorial();
  else ui.openCustomerService();
}
</script>

<template>
  <header class="site-header">
    <div class="shell header-inner">
      <RouterLink to="/" class="header-brand" :aria-label="`${brand} 首页`">
        <BrandLogo :name="brand" :tagline="tagline" :size="40" />
      </RouterLink>

      <span class="domain-pill" :title="domainTip">
        <AppIcon name="shield" :size="14" />
        <span class="domain-text">{{ domainTip }}</span>
      </span>

      <nav class="header-nav" aria-label="主导航">
        <RouterLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="nav-link"
          :class="{ 'is-active': isActive(item.to) }"
        >
          {{ item.label }}
        </RouterLink>
      </nav>

      <div class="header-actions">
        <button
          type="button"
          class="icon-btn theme-btn"
          :aria-label="app.theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
          :title="app.theme === 'dark' ? '浅色模式' : '深色模式'"
          @click="app.toggleTheme()"
        >
          <AppIcon :name="app.theme === 'dark' ? 'sun' : 'moon'" :size="18" />
        </button>

        <template v-if="user.loggedIn">
          <RouterLink to="/orders" class="user-chip" title="我的订单">
            <span class="avatar">{{ avatarLetter }}</span>
            <span class="user-mail">{{ user.user?.email }}</span>
          </RouterLink>
          <button type="button" class="icon-btn logout-btn" aria-label="退出登录" title="退出登录" :disabled="loggingOut" @click="handleLogout">
            <AppIcon name="logout" :size="18" />
          </button>
        </template>
        <RouterLink v-else to="/login" class="btn btn-primary btn-sm login-btn">
          <AppIcon name="user" :size="16" />
          登录 / 注册
        </RouterLink>

        <button type="button" class="icon-btn more-btn" aria-label="更多" @click="moreOpen = true">
          <AppIcon name="list" :size="20" />
        </button>
      </div>
    </div>

    <BaseDialog v-model:open="moreOpen" title="更多" :width="420">
      <div class="more-account">
        <template v-if="user.loggedIn">
          <span class="avatar avatar--lg">{{ avatarLetter }}</span>
          <div class="more-account-info">
            <strong>{{ user.user?.email }}</strong>
            <span>已认证邮箱 · 优惠与订单自动同步</span>
          </div>
        </template>
        <template v-else>
          <span class="avatar avatar--lg"><AppIcon name="user" :size="20" /></span>
          <div class="more-account-info">
            <strong>尚未登录</strong>
            <span>认证邮箱后可领取优惠券并下单</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" @click="goMore('/login')">去登录</button>
        </template>
      </div>

      <div class="more-list">
        <button type="button" class="more-item" @click="goMore('/')">
          <AppIcon name="bag" :size="18" /><span>全部商品</span><AppIcon name="chevron-right" :size="16" />
        </button>
        <button type="button" class="more-item" @click="goMore('/orders')">
          <AppIcon name="list" :size="18" /><span>我的订单</span><AppIcon name="chevron-right" :size="16" />
        </button>
        <button type="button" class="more-item" @click="goMore('/faq')">
          <AppIcon name="help" :size="18" /><span>常见问题</span><AppIcon name="chevron-right" :size="16" />
        </button>
        <button type="button" class="more-item" @click="openFromMore('tutorial')">
          <AppIcon name="book" :size="18" /><span>使用教程</span><AppIcon name="chevron-right" :size="16" />
        </button>
        <button type="button" class="more-item" @click="openFromMore('cs')">
          <AppIcon name="headset" :size="18" /><span>专属客服</span><AppIcon name="chevron-right" :size="16" />
        </button>
        <button v-if="user.loggedIn" type="button" class="more-item more-item--danger" :disabled="loggingOut" @click="handleLogout">
          <AppIcon name="logout" :size="18" /><span>退出登录</span><AppIcon name="chevron-right" :size="16" />
        </button>
      </div>
    </BaseDialog>
  </header>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 60;
  background: color-mix(in srgb, var(--page) 88%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}

.header-inner {
  display: flex;
  align-items: center;
  gap: 16px;
  height: var(--header-h);
}

.header-brand {
  flex: none;
  border-radius: 12px;
}

.domain-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 380px;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--muted);
  font-size: 12px;
  font-weight: 500;
}

.domain-pill :deep(svg) { flex: none; color: var(--indigo); }

.domain-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.nav-link {
  position: relative;
  padding: 9px 14px;
  border-radius: 10px;
  color: var(--ink-2);
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  transition: color 0.2s, background 0.2s;
}

.nav-link:hover { color: var(--indigo); background: var(--purple-soft); }

.nav-link.is-active { color: var(--indigo); }

.nav-link.is-active::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: -2px;
  width: 20px;
  height: 3px;
  border-radius: 3px;
  background: var(--primary-gradient);
  transform: translateX(-50%);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: 10px;
}

.user-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 220px;
  padding: 4px 12px 4px 4px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  transition: border-color 0.2s;
}

.user-chip:hover { border-color: var(--indigo); }

.avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--primary-gradient);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
}

.avatar--lg { width: 44px; height: 44px; font-size: 18px; }

.user-mail {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.login-btn { height: 40px; padding: 0 16px; border-radius: 11px; font-size: 14px; }

.more-btn { display: none; }

.more-btn:hover { background: var(--card); }

/* 移动端抽屉 */
.more-account {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card-2);
}

.more-account-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  line-height: 1.4;
}

.more-account-info strong {
  overflow: hidden;
  font-size: 14px;
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.more-account-info span { font-size: 12px; color: var(--muted); }

.more-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 12px;
}

.more-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 13px 12px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  transition: background 0.2s, color 0.2s;
}

.more-item:hover { background: var(--purple-soft); color: var(--indigo); }

.more-item span { flex: 1; }

.more-item :last-child { color: var(--muted); }

.more-item--danger { color: var(--danger); }
.more-item--danger:hover { background: var(--rose-soft); color: var(--danger); }
.more-item--danger :deep(svg:last-child) { color: var(--danger); }

@media (max-width: 1180px) {
  .domain-pill { max-width: 250px; }
}

@media (max-width: 1023px) {
  .domain-pill { display: none; }
}

@media (max-width: 767px) {
  .header-inner { height: 62px; gap: 8px; }
  .header-nav { display: none; }
  .header-actions { margin-left: auto; gap: 8px; }
  .theme-btn, .logout-btn { width: 36px; height: 36px; border-radius: 10px; }
  .user-chip { max-width: 46px; padding: 3px; border-radius: 50%; }
  .user-mail { display: none; }
  .login-btn { height: 36px; padding: 0 12px; font-size: 13px; border-radius: 10px; }
  .login-btn :deep(svg) { display: none; }
  .more-btn { display: inline-flex; width: 36px; height: 36px; border-radius: 10px; }
}
</style>
