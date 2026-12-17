<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { errorMessage } from '@/api/http';
import type { VerifyResult } from '@/api/types';
import AppIcon from '@/components/AppIcon.vue';
import EmailVerifyDialog from '@/components/EmailVerifyDialog.vue';
import SliderCaptchaDialog from '@/components/SliderCaptchaDialog.vue';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import { fmtDate } from '@/utils/format';

const app = useAppStore();
const user = useUserStore();
const orders = useOrdersStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();

const email = ref('');
const sending = ref(false);
const error = ref('');
const loggingOut = ref(false);

const captchaOpen = ref(false);
const captchaEmail = ref('');

const verifyOpen = ref(false);
const verifyEmail = ref('');
const devCode = ref('');
const cooldown = ref(60);
const expiresIn = ref(600);

const redirectTarget = computed(() => {
  const raw = route.query.redirect;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) return value;
  return '/';
});

const availableCoupons = computed(() => user.coupons.filter(c => c.state === 'available'));
const activeBenefit = computed(() => user.activeBenefit);

const benefits = [
  { icon: 'ticket', title: '新人券自动到账', text: '首次认证邮箱即赠送满 100 减 10 新人券，7 天内下单自动抵扣。' },
  { icon: 'gift', title: '优惠自动择优', text: '每次下单自动匹配抵扣金额最大的优惠券，权益卡还能再减 20 元。' },
  { icon: 'list', title: '订单随时可查', text: '充值进度、稍后兑换、申请退款与开票都可以在“我的订单”中完成。' },
] as const;

function sendCode() {
  if (sending.value) return;
  const clean = email.value.trim();
  error.value = '';
  if (!clean) {
    error.value = '请输入邮箱地址';
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    error.value = '邮箱格式不正确，请检查后重试';
    return;
  }
  captchaEmail.value = clean;
  captchaOpen.value = true;
}

async function onCaptchaVerified(ticket: string) {
  if (sending.value) return;
  sending.value = true;
  try {
    const res = await user.sendCode(captchaEmail.value, 'login', ticket);
    captchaOpen.value = false;
    verifyEmail.value = res.email;
    devCode.value = res.devCode || '';
    cooldown.value = res.cooldown;
    expiresIn.value = res.expiresIn;
    verifyOpen.value = true;
  } catch (err) {
    captchaOpen.value = false;
    error.value = errorMessage(err, '验证码发送失败，请稍后重试');
  } finally {
    sending.value = false;
  }
}

async function onVerified(res: VerifyResult) {
  if (res.registered) {
    ui.toast('注册成功，新人券已发放到账户', 'success', 3200);
  } else {
    ui.toast('登录成功', 'success');
  }
  await router.replace(redirectTarget.value);
}

async function handleLogout() {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    await user.logout();
    orders.reset();
    ui.toast('已退出登录', 'success');
  } finally {
    loggingOut.value = false;
  }
}
</script>

<template>
  <div class="login-page shell">
    <section class="login-hero">
      <span class="hero-pill">
        <AppIcon name="shield" :size="14" />
        邮箱验证码登录 · 无需密码
      </span>
      <h1>{{ user.loggedIn ? '我的账户' : '登录 / 注册' }}</h1>
      <p>认证常用邮箱即可领取优惠券、下单充值并管理全部订单，未注册的邮箱验证通过后自动创建账号。</p>
    </section>

    <!-- 已登录：账户卡片 -->
    <section v-if="user.loggedIn" class="account-card card">
      <div class="account-head">
        <span class="account-avatar">{{ (user.user?.email || '?').slice(0, 1).toUpperCase() }}</span>
        <div class="account-info">
          <div class="account-name">
            <strong>{{ user.user?.email }}</strong>
            <span class="tag tag--success">已认证</span>
          </div>
          <p>注册时间：{{ fmtDate(user.user?.createdAt) }} · 首次认证新人券已发放</p>
        </div>
      </div>

      <div class="account-stats">
        <div class="stat">
          <span class="stat-num">{{ availableCoupons.length }}</span>
          <span class="stat-label">可用优惠券</span>
        </div>
        <div class="stat">
          <span class="stat-num">{{ activeBenefit ? activeBenefit.remainingUses : 0 }}</span>
          <span class="stat-label">权益卡剩余次数</span>
        </div>
        <div class="stat">
          <span class="stat-num">{{ orders.orders.length || '—' }}</span>
          <span class="stat-label">已加载订单</span>
        </div>
      </div>

      <div v-if="availableCoupons.length" class="account-coupons">
        <span
          v-for="coupon in availableCoupons"
          :key="coupon.id"
          class="mini-coupon"
        >
          <strong>¥{{ coupon.discount }}</strong>
          {{ coupon.name }} · 满 {{ coupon.threshold }} 可用 · {{ fmtDate(coupon.expiresAt) }} 到期
        </span>
      </div>

      <div class="account-actions">
        <RouterLink to="/orders" class="btn btn-primary">
          <AppIcon name="list" :size="17" />
          前往我的订单
        </RouterLink>
        <RouterLink to="/" class="btn btn-secondary">继续选购</RouterLink>
        <button type="button" class="btn btn-danger" :disabled="loggingOut" @click="handleLogout">
          <AppIcon name="logout" :size="16" />
          {{ loggingOut ? '退出中…' : '退出登录' }}
        </button>
      </div>
    </section>

    <!-- 未登录：登录表单 -->
    <section v-else class="login-grid">
      <div class="login-card card">
        <h2 class="card-title">邮箱验证码登录</h2>
        <p class="card-sub">输入邮箱获取 6 位验证码，验证通过即登录；新邮箱自动完成注册。</p>

        <form class="login-form" novalidate @submit.prevent="sendCode">
          <label class="field-label" for="login-email">邮箱地址</label>
          <div class="email-field" :class="{ 'has-error': !!error }">
            <AppIcon name="user" :size="17" />
            <input
              id="login-email"
              v-model="email"
              class="email-input"
              type="email"
              inputmode="email"
              autocomplete="email"
              placeholder="请输入常用邮箱，如 name@example.com"
              :disabled="sending"
            >
          </div>
          <p v-if="error" class="field-error" role="alert">{{ error }}</p>

          <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="sending">
            {{ sending ? '发送中…' : '发送验证码' }}
          </button>
        </form>

        <div class="demo-tip">
          <AppIcon name="shield" :size="16" />
          <p v-if="app.isDemo">为防止验证码被恶意刷取，发送前需要先完成滑块安全验证；本演示不会发送真实邮件，验证码会直接显示在下一步的验证弹窗中，可一键填入。</p>
          <p v-else>为防止验证码被恶意刷取，发送前需要先完成滑块安全验证；验证码将发送到你的邮箱，10 分钟内有效，请勿泄露给他人。</p>
        </div>

        <p v-if="app.isDemo" class="login-agree">
          继续即表示你已阅读并同意演示站点的说明：所有支付、验证码与充值均为模拟流程，仅供学习交流。
        </p>
        <p v-else class="login-agree">
          继续即表示你已同意本站服务条款与隐私说明：邮箱仅用于登录验证、订单通知与售后联系。
        </p>
      </div>

      <aside class="login-side">
        <h3>登录后可以</h3>
        <ul class="benefit-list">
          <li v-for="item in benefits" :key="item.title">
            <span class="benefit-icon"><AppIcon :name="item.icon" :size="19" /></span>
            <div>
              <strong>{{ item.title }}</strong>
              <p>{{ item.text }}</p>
            </div>
          </li>
        </ul>

        <div class="newcomer-card">
          <div class="newcomer-amount">
            <span>¥</span><strong>10</strong>
          </div>
          <div class="newcomer-info">
            <strong>新人券 · 满 100 减 10</strong>
            <p>首次认证邮箱自动发放，有效期 7 天，可与权益卡叠加。</p>
          </div>
        </div>
      </aside>
    </section>

    <SliderCaptchaDialog
      v-model:open="captchaOpen"
      :email="captchaEmail"
      :loading="sending"
      @verified="onCaptchaVerified"
    />

    <EmailVerifyDialog
      v-model:open="verifyOpen"
      :email="verifyEmail"
      purpose="login"
      :dev-code="devCode"
      :cooldown="cooldown"
      :expires-in="expiresIn"
      @verified="onVerified"
    />
  </div>
</template>

<style scoped>
.login-page { max-width: 1020px; padding-top: 30px; }

.login-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-bottom: 22px;
  text-align: center;
}

.hero-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 12px;
  font-weight: 700;
}

.login-hero h1 {
  font-size: 28px;
  font-weight: 800;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.login-hero p {
  max-width: 520px;
  font-size: 14px;
  line-height: 1.65;
  color: var(--muted);
}

/* 账户卡片 */
.account-card { padding: 24px; }

.account-head {
  display: flex;
  align-items: center;
  gap: 14px;
}

.account-avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: var(--primary-gradient);
  color: #fff;
  font-size: 24px;
  font-weight: 800;
  box-shadow: 0 10px 20px rgba(79, 70, 229, 0.25);
}

.account-info { min-width: 0; }

.account-name {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.account-name strong {
  font-size: 18px;
  font-weight: 700;
  color: var(--ink);
  word-break: break-all;
}

.account-info p { margin-top: 4px; font-size: 13px; color: var(--muted); }

.account-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-top: 20px;
}

.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 14px 8px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card-2);
}

.stat-num { font-size: 24px; font-weight: 800; color: var(--indigo); line-height: 1.2; }
.stat-label { font-size: 12px; color: var(--muted); }

.account-coupons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}

.mini-coupon {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 12px;
  font-weight: 600;
}

.mini-coupon strong { font-size: 14px; font-weight: 800; }

.account-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}

/* 登录表单布局 */
.login-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 18px;
  align-items: stretch;
}

.login-card { padding: 26px 26px 22px; }

.card-title { font-size: 19px; font-weight: 800; color: var(--ink); }
.card-sub { margin-top: 5px; font-size: 13px; color: var(--muted); line-height: 1.6; }

.login-form { margin-top: 20px; }

.field-label {
  display: block;
  margin-bottom: 7px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
}

.email-field {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 50px;
  padding: 0 14px;
  border: 1.5px solid var(--line);
  border-radius: 13px;
  background: var(--card);
  color: var(--muted);
  transition: border-color 0.2s, box-shadow 0.2s;
}

.email-field:focus-within {
  border-color: var(--indigo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--indigo) 14%, transparent);
  color: var(--indigo);
}

.email-field.has-error { border-color: var(--danger); }

.email-field :deep(svg) { flex: none; }

.email-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-size: 15px;
}

.login-form .btn { margin-top: 16px; }
.login-form .field-error { margin-top: 8px; }

.demo-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--amber-soft);
  color: var(--amber-text);
  font-size: 12.5px;
  line-height: 1.6;
  font-weight: 500;
}

.demo-tip :deep(svg) { flex: none; margin-top: 2px; }

.login-agree {
  margin-top: 12px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--muted);
}

.login-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px;
  border-radius: var(--radius-card);
  background: linear-gradient(160deg, #f3f1ff 0%, #eef4ff 100%);
  border: 1px solid color-mix(in srgb, var(--indigo) 14%, var(--line));
}

html[data-theme='dark'] .login-side {
  background: linear-gradient(160deg, #23224a 0%, #1a2b45 100%);
  border-color: var(--line);
}

.login-side h3 { font-size: 16px; font-weight: 800; color: var(--ink); }

.benefit-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.benefit-list li { display: flex; gap: 11px; align-items: flex-start; }

.benefit-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: var(--card);
  color: var(--indigo);
  box-shadow: var(--shadow-soft);
}

.benefit-list strong { font-size: 14px; color: var(--ink); }

.benefit-list p { margin-top: 2px; font-size: 12.5px; line-height: 1.6; color: var(--muted); }

.newcomer-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: auto;
  padding: 12px;
  border-radius: 14px;
  background: var(--card);
  border: 1px solid var(--line);
}

.newcomer-amount {
  flex: none;
  display: flex;
  align-items: baseline;
  justify-content: center;
  width: 72px;
  height: 62px;
  padding-top: 12px;
  border-radius: 11px;
  background: var(--primary-gradient);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}

.newcomer-amount strong { font-size: 28px; font-weight: 800; line-height: 1; }

.newcomer-info strong { font-size: 13.5px; color: var(--ink); }
.newcomer-info p { margin-top: 3px; font-size: 12px; line-height: 1.55; color: var(--muted); }

@media (max-width: 860px) {
  .login-grid { grid-template-columns: 1fr; }
}

@media (max-width: 767px) {
  .login-page { padding-top: 18px; }
  .login-hero { margin-bottom: 16px; }
  .login-hero h1 { font-size: 22px; }
  .login-hero p { font-size: 13px; }
  .login-card { padding: 18px 16px 16px; }
  .account-card { padding: 18px 16px; }
  .account-stats { gap: 8px; }
  .stat-num { font-size: 20px; }
  .account-actions .btn { flex: 1 1 auto; }
  .login-side { padding: 18px 16px; }
}
</style>
