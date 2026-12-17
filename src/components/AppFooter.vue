<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import AppIcon from './AppIcon.vue';
import BrandLogo from './BrandLogo.vue';

const app = useAppStore();
const user = useUserStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();

const brand = computed(() => app.site?.brand || 'AI云充');
const slogan = computed(() => app.site?.footerSlogan || '全自动兑换 · 失败退款 · 专属客服');
const year = new Date().getFullYear();

function go(path: string) {
  router.push(path);
}

function active(path: string) {
  if (path === '/') return route.path === '/';
  return route.path === path || route.path.startsWith(`${path}/`) || (path === '/login' && route.path === '/orders');
}
</script>

<template>
  <footer class="site-footer">
    <div class="shell footer-grid">
      <div class="footer-brand">
        <BrandLogo :name="brand" :size="38" />
        <p class="footer-slogan">{{ slogan }}</p>
        <p v-if="app.isDemo" class="footer-note">本站为技术演示站点，所有商品、支付与验证码均为模拟，不提供真实充值服务。</p>
        <p v-else-if="app.site?.footerNote" class="footer-note">{{ app.site.footerNote }}</p>
      </div>

      <div class="footer-col">
        <h4>快速导航</h4>
        <RouterLink to="/">商品首页</RouterLink>
        <RouterLink to="/orders">我的订单</RouterLink>
        <RouterLink to="/faq">常见问题</RouterLink>
        <RouterLink :to="user.loggedIn ? '/orders' : '/login'">{{ user.loggedIn ? '优惠券与权益' : '登录 / 注册' }}</RouterLink>
      </div>

      <div class="footer-col">
        <h4>帮助与支持</h4>
        <button type="button" @click="ui.openTutorial()">使用教程</button>
        <button type="button" @click="ui.openCustomerService()">专属客服</button>
        <RouterLink to="/faq#security">安全提醒</RouterLink>
        <RouterLink to="/faq#order">退款与开票</RouterLink>
        <RouterLink to="/admin">管理后台</RouterLink>
      </div>

      <div class="footer-col">
        <h4>优惠提示</h4>
        <p>首次认证邮箱自动发放新人券，满 100 减 10。</p>
        <p>购买 20 元优惠权益卡，100 天内 10 次下单立减 20 元。</p>
      </div>
    </div>

    <div class="shell footer-bottom">
      <template v-if="app.isDemo">
        <span>© {{ year }} {{ brand }} · 演示项目</span>
        <span>支付与验证码均为模拟，仅供学习交流使用</span>
      </template>
      <template v-else>
        <span>© {{ year }} {{ brand }} · 保留所有权利</span>
        <span>自助充值 · 失败退款 · 30 天质保</span>
      </template>
    </div>

    <nav class="mobile-tabbar" aria-label="底部导航">
      <button type="button" :class="{ 'is-active': active('/') }" @click="go('/')">
        <AppIcon name="bag" :size="21" />
        <span>首页</span>
      </button>
      <button type="button" :class="{ 'is-active': active('/orders') }" @click="go('/orders')">
        <AppIcon name="list" :size="21" />
        <span>订单</span>
      </button>
      <button type="button" @click="ui.openCustomerService()">
        <AppIcon name="headset" :size="21" />
        <span>客服</span>
      </button>
      <button type="button" :class="{ 'is-active': active('/login') }" @click="go(user.loggedIn ? '/orders' : '/login')">
        <AppIcon name="user" :size="21" />
        <span>{{ user.loggedIn ? '我的' : '登录' }}</span>
      </button>
    </nav>
  </footer>
</template>

<style scoped>
.site-footer {
  margin-top: 56px;
  padding-top: 40px;
  border-top: 1px solid var(--line);
  background: color-mix(in srgb, var(--card) 55%, transparent);
}

.footer-grid {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr 1.2fr;
  gap: 32px;
}

.footer-brand { min-width: 0; }

.footer-slogan {
  margin-top: 14px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.footer-note {
  margin-top: 6px;
  max-width: 320px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--muted);
}

.footer-col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}

.footer-col h4 {
  margin-bottom: 3px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.footer-col a,
.footer-col button {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  transition: color 0.2s;
}

.footer-col a:hover,
.footer-col button:hover { color: var(--indigo); }

.footer-col p {
  font-size: 13px;
  line-height: 1.65;
  color: var(--muted);
}

.footer-bottom {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 16px;
  margin-top: 28px;
  padding-top: 16px;
  padding-bottom: 22px;
  border-top: 1px solid var(--line-soft);
  font-size: 12px;
  color: var(--muted);
}

.mobile-tabbar { display: none; }

@media (max-width: 1023px) {
  .footer-grid { grid-template-columns: 1fr 1fr; }
}

@media (max-width: 767px) {
  .site-footer { margin-top: 36px; padding-top: 28px; }
  .footer-grid { grid-template-columns: 1fr; gap: 22px; }
  .footer-col:last-child { display: none; }
  .footer-bottom {
    flex-direction: column;
    margin-top: 22px;
    padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px));
  }

  .mobile-tabbar {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 55;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--line);
    background: color-mix(in srgb, var(--card) 92%, transparent);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 -6px 20px rgba(37, 30, 82, 0.06);
  }

  .mobile-tabbar button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    height: 48px;
    padding: 0;
    border: none;
    border-radius: 12px;
    background: transparent;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
  }

  .mobile-tabbar button.is-active { color: var(--indigo); }
}
</style>
