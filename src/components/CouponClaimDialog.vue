<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { errorMessage } from '@/api/http';
import type { CouponPlan } from '@/api/types';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import { fmtDate } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const props = defineProps<{
  open: boolean;
  plan: CouponPlan | null;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'login'): void;
}>();

const user = useUserStore();
const ui = useUiStore();
const router = useRouter();

const claiming = ref(false);
const claimError = ref('');
const justClaimed = ref(false);

const open = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

const held = computed(() => (props.plan ? user.couponForPlan(props.plan.id) : null));
const isNewcomer = computed(() => props.plan?.kind === 'newcomer');

watch(() => props.open, value => {
  if (value) {
    claiming.value = false;
    claimError.value = '';
    justClaimed.value = false;
  }
});

async function claim() {
  if (!props.plan || claiming.value) return;
  claiming.value = true;
  claimError.value = '';
  try {
    const res = await user.claimCoupon(props.plan.id);
    justClaimed.value = res.state === 'CLAIMED';
    ui.toast(res.state === 'CLAIMED' ? `领取成功：${props.plan.name}` : '你已拥有这张优惠券', res.state === 'CLAIMED' ? 'success' : 'info');
  } catch (error) {
    claimError.value = errorMessage(error, '领取失败，请稍后重试');
  } finally {
    claiming.value = false;
  }
}

function goShop() {
  open.value = false;
  router.push('/');
}

function goMine() {
  open.value = false;
  router.push('/orders');
}

function goLogin() {
  open.value = false;
  emit('login');
}
</script>

<template>
  <BaseDialog v-model:open="open" :title="plan ? `领取优惠券 · ${plan.name}` : '领取优惠券'" :width="480">
    <template v-if="plan">
      <div class="ticket">
        <div class="ticket-amount">
          <span class="ticket-cur">¥</span>
          <strong>{{ plan.discount }}</strong>
        </div>
        <div class="ticket-main">
          <div class="ticket-head">
            <strong>{{ plan.name }}</strong>
            <span v-if="held" class="tag tag--success">已拥有</span>
            <span v-else-if="justClaimed" class="tag tag--purple">已领取</span>
          </div>
          <p>满 ¥{{ plan.threshold }} 可用 · 全场订阅类商品通用</p>
          <div class="ticket-tags">
            <span class="tag tag--purple">可与权益卡叠加</span>
            <span class="tag tag--gray">{{ isNewcomer ? '首次认证自动发放' : '领取后 ' + plan.validDays + ' 天内有效' }}</span>
          </div>
        </div>
      </div>

      <p class="plan-desc">{{ plan.description }}</p>

      <!-- 未登录 -->
      <div v-if="!user.loggedIn" class="state-box">
        <AppIcon name="info" :size="18" />
        <p v-if="isNewcomer">新人券为首次认证邮箱自动赠送。完成邮箱认证后，系统会把这张券直接发放到你的账户，无需手动领取。</p>
        <p v-else>这张券需要登录后领取。完成邮箱认证即可一键领取，每位用户每个券种同时最多持有 1 张。</p>
      </div>

      <!-- 已登录 -->
      <template v-else>
        <!-- 已持有 -->
        <div v-if="held" class="state-box state-box--success">
          <AppIcon name="check" :size="18" />
          <p>
            {{ held.state === 'locked' ? '这张券正被一笔待支付订单占用，取消订单后会退回。' : justClaimed ? '领取成功！' : '你已拥有这张优惠券。' }}
            有效期至 <strong>{{ fmtDate(held.expiresAt) }}</strong>，下单时系统会自动匹配最优优惠。
          </p>
        </div>

        <!-- 新人券已领过 -->
        <div v-else-if="isNewcomer" class="state-box">
          <AppIcon name="info" :size="18" />
          <p>新人券为首次认证邮箱自动发放，每个账号仅一次。当前账号暂无可用的新人券，可以领取回购券或大额券继续享受优惠。</p>
        </div>

        <!-- 可领取 -->
        <template v-else>
          <div class="state-box">
            <AppIcon name="ticket" :size="18" />
            <p>领取后 <strong>{{ plan.validDays }} 天</strong>内有效，满 ¥{{ plan.threshold }} 自动抵扣 ¥{{ plan.discount }}。每个券种同一时间最多持有 1 张，用完或过期后可再次领取。</p>
          </div>
          <p v-if="claimError" class="field-error" role="alert">{{ claimError }}</p>
        </template>
      </template>
    </template>

    <template #footer>
      <template v-if="plan && !user.loggedIn">
        <button type="button" class="btn btn-secondary" @click="open = false">暂不需要</button>
        <button type="button" class="btn btn-primary" @click="goLogin">
          <AppIcon name="user" :size="16" />
          {{ isNewcomer ? '去认证邮箱，自动领券' : '去登录并领取' }}
        </button>
      </template>
      <template v-else-if="plan">
        <button type="button" class="btn btn-secondary" @click="goMine">查看我的券</button>
        <button v-if="held || isNewcomer" type="button" class="btn btn-primary" @click="goShop">去选购</button>
        <button v-else type="button" class="btn btn-primary" :disabled="claiming" @click="claim">
          {{ claiming ? '领取中…' : `立即领取 ¥${plan.discount}` }}
        </button>
      </template>
    </template>
  </BaseDialog>
</template>

<style scoped>
.ticket {
  display: flex;
  overflow: hidden;
  border-radius: 16px;
  background: var(--primary-gradient-soft);
  border: 1px solid color-mix(in srgb, var(--indigo) 22%, var(--line));
}

.ticket-amount {
  flex: none;
  display: flex;
  align-items: baseline;
  justify-content: center;
  width: 118px;
  padding: 22px 8px;
  background: var(--primary-gradient);
  color: #fff;
  position: relative;
}

.ticket-amount::after {
  content: '';
  position: absolute;
  top: 10px;
  right: -1px;
  bottom: 10px;
  border-right: 2px dashed color-mix(in srgb, var(--card) 75%, transparent);
}

.ticket-cur { font-size: 16px; font-weight: 700; margin-right: 2px; }

.ticket-amount strong {
  font-size: 40px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.02em;
}

.ticket-main {
  flex: 1;
  min-width: 0;
  padding: 14px 16px;
}

.ticket-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ticket-head strong { font-size: 16px; color: var(--ink); }

.ticket-main p {
  margin-top: 4px;
  font-size: 13px;
  color: var(--ink-2);
}

.ticket-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.plan-desc {
  margin-top: 14px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--muted);
}

.state-box {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card-2);
  color: var(--ink-2);
  font-size: 13px;
  line-height: 1.65;
}

.state-box :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }
.state-box strong { color: var(--ink); }

.state-box--success {
  border-color: color-mix(in srgb, var(--success) 35%, var(--line));
  background: var(--teal-soft);
}

.state-box--success :deep(svg),
.state-box--success strong { color: var(--success); }

@media (max-width: 420px) {
  .ticket-amount { width: 92px; }
  .ticket-amount strong { font-size: 32px; }
}
</style>
