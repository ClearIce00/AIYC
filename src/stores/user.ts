import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api, ApiError, getToken, setToken } from '@/api/http';
import type {
  BenefitCard, ClaimResult, CouponInstance, MyData, SendCodeResult, UserInfo, VerifyResult,
} from '@/api/types';

export const useUserStore = defineStore('user', () => {
  const token = ref(getToken());
  const user = ref<UserInfo | null>(null);
  const coupons = ref<CouponInstance[]>([]);
  const benefits = ref<BenefitCard[]>([]);
  const ready = ref(false);

  const loggedIn = computed(() => !!user.value);
  const activeBenefit = computed(() => benefits.value.find(b => b.active) || null);

  function clearLocal() {
    token.value = '';
    user.value = null;
    coupons.value = [];
    benefits.value = [];
    setToken(null);
  }

  function applyMe(data: MyData) {
    user.value = data.user;
    coupons.value = data.coupons;
    benefits.value = data.benefits;
  }

  async function refreshMe() {
    if (!token.value) {
      clearLocal();
      ready.value = true;
      return;
    }
    try {
      const data = await api<MyData>('/api/me');
      applyMe(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) clearLocal();
    } finally {
      ready.value = true;
    }
  }

  async function sendCode(email: string, purpose: 'login' | 'checkout' = 'login', captchaTicket = '') {
    return api<SendCodeResult>('/api/email/send-code', { method: 'POST', body: { email, purpose, captchaTicket } });
  }

  async function verify(email: string, code: string, purpose: 'login' | 'checkout' = 'login') {
    const res = await api<VerifyResult>('/api/email/verify', { method: 'POST', body: { email, code, purpose } });
    token.value = res.token;
    setToken(res.token);
    await refreshMe();
    ready.value = true;
    return res;
  }

  async function logout() {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch {
      /* 忽略登出接口异常，本地状态照常清理 */
    }
    clearLocal();
  }

  async function claimCoupon(planId: number) {
    const res = await api<ClaimResult>('/api/coupons/claim', { method: 'POST', body: { planId } });
    await refreshMe();
    return res;
  }

  async function shareBenefit(id: string, email: string) {
    await api(`/api/benefits/${id}/share`, { method: 'POST', body: { email } });
    await refreshMe();
  }

  /** 当前持有（可用或锁定中）的某方案优惠券 */
  function couponForPlan(planId: number) {
    return coupons.value.find(c => c.planId === planId && (c.state === 'available' || c.state === 'locked')) || null;
  }

  return {
    token, user, coupons, benefits, ready, loggedIn, activeBenefit,
    refreshMe, sendCode, verify, logout, clearLocal, claimCoupon, couponForPlan,
    shareBenefit,
  };
});
