<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { errorMessage } from '@/api/http';
import type { BenefitCard, CouponState } from '@/api/types';
import { useUiStore } from '@/stores/ui';
import { useUserStore } from '@/stores/user';
import { fmtDate } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const user = useUserStore();
const ui = useUiStore();

const STATE_ORDER: Record<CouponState, number> = { available: 0, locked: 1, expired: 2, used: 3 };
const STATE_LABEL: Record<CouponState, string> = {
  available: '可使用',
  locked: '使用中',
  used: '已使用',
  expired: '已过期',
};
const STATE_TONE: Record<CouponState, string> = {
  available: 'success',
  locked: 'amber',
  used: 'gray',
  expired: 'gray',
};

const coupons = computed(() =>
  [...user.coupons].sort((a, b) => (STATE_ORDER[a.state] - STATE_ORDER[b.state]) || (a.expiresAt - b.expiresAt)),
);
const availableCount = computed(() => user.coupons.filter(c => c.state === 'available').length);

const benefits = computed(() =>
  [...user.benefits].sort((a, b) => Number(b.active) - Number(a.active) || b.expiresAt - a.expiresAt),
);

const shareInputs = reactive<Record<string, string>>({});
const shareErrors = reactive<Record<string, string>>({});
const busyCard = ref('');

const confirmOpen = ref(false);
const confirmTarget = ref<{ benefitId: string; email: string } | null>(null);
const confirmError = ref('');
const confirming = ref(false);

watch(confirmOpen, value => {
  if (value || confirming.value) return;
  confirmTarget.value = null;
  confirmError.value = '';
});

function share(b: BenefitCard) {
  if (busyCard.value || confirming.value) return;
  const email = (shareInputs[b.id] || '').trim();
  if (!email) {
    shareErrors[b.id] = '请输入好友邮箱';
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    shareErrors[b.id] = '邮箱格式不正确，请检查后重试';
    return;
  }
  shareErrors[b.id] = '';
  confirmTarget.value = { benefitId: b.id, email: email.toLowerCase() };
  confirmError.value = '';
  confirmOpen.value = true;
}

async function confirmShare() {
  const target = confirmTarget.value;
  if (!target || confirming.value) return;
  confirming.value = true;
  confirmError.value = '';
  busyCard.value = target.benefitId;
  try {
    await user.shareBenefit(target.benefitId, target.email);
    shareInputs[target.benefitId] = '';
    ui.toast(`已分享给 ${target.email}，对方用该邮箱登录后下单即可共享立减`, 'success', 3400);
    confirmOpen.value = false;
    confirmTarget.value = null;
  } catch (err) {
    confirmError.value = errorMessage(err, '分享失败，请稍后重试');
  } finally {
    confirming.value = false;
    busyCard.value = '';
  }
}
</script>

<template>
  <section class="wallet card" aria-label="我的优惠券与权益卡">
    <header class="wallet-head">
      <div class="wallet-title">
        <span class="wallet-icon"><AppIcon name="ticket" :size="19" /></span>
        <div>
          <h2>我的优惠券与权益卡</h2>
          <p>下单时会自动匹配最优优惠，无需手动勾选</p>
        </div>
      </div>
      <RouterLink to="/" class="btn btn-secondary btn-sm wallet-link">
        <AppIcon name="gift" :size="15" />
        去首页领券
      </RouterLink>
    </header>

    <div class="wallet-grid">
      <!-- 优惠券 -->
      <div class="wallet-col">
        <h3>优惠券 <small>{{ availableCount }} 张可用</small></h3>
        <div v-if="!coupons.length" class="wallet-empty">
          还没有优惠券。首次认证邮箱会自动发放新人券，首页还可以领取回购券和大额券。
          <RouterLink to="/" class="link">去首页看看</RouterLink>
        </div>
        <div v-else class="ticket-list">
          <div v-for="c in coupons" :key="c.id" class="ticket" :class="`ticket--${c.state}`">
            <div class="ticket-left">
              <strong><small>¥</small>{{ c.discount }}</strong>
              <span>满{{ c.threshold }}可用</span>
            </div>
            <div class="ticket-right">
              <div class="ticket-top">
                <strong>{{ c.name }}</strong>
                <span class="tag" :class="`tag--${STATE_TONE[c.state]}`">{{ STATE_LABEL[c.state] }}</span>
              </div>
              <small>有效期至 {{ fmtDate(c.expiresAt) }}</small>
              <small v-if="c.state === 'locked'">已被待支付订单占用，取消订单后自动退回</small>
              <small v-else-if="c.state === 'used'">已在下单时抵扣</small>
            </div>
          </div>
        </div>
      </div>

      <!-- 权益卡 -->
      <div class="wallet-col">
        <h3>优惠权益卡 <small>{{ user.activeBenefit ? '生效中' : '暂无可用' }}</small></h3>
        <div v-if="!benefits.length" class="wallet-empty">
          还没有权益卡。购买后可获得 10 次立减 20 元的抵扣额度，支持分享给 2 位好友一起使用，且能与优惠券叠加。
          <RouterLink to="/p/6" class="link">去购买权益卡</RouterLink>
        </div>
        <div v-else class="benefit-list">
          <div
            v-for="b in benefits"
            :key="b.id"
            class="benefit"
            :class="{ 'is-inactive': !b.active, 'benefit--shared': b.role === 'shared' }"
          >
            <div class="benefit-top">
              <strong>{{ b.discount }} 元优惠权益卡</strong>
              <span class="tag" :class="b.active ? 'tag--success' : b.revoked || b.expired ? 'tag--gray' : 'tag--amber'">
                {{ b.active ? '生效中' : b.revoked ? '已退款作废' : b.expired ? '已过期' : '已用完' }}
              </span>
            </div>
            <div class="benefit-bar" role="progressbar" :aria-valuenow="b.remainingUses" :aria-valuemin="0" :aria-valuemax="b.totalUses">
              <span :style="{ width: `${b.totalUses > 0 ? (b.remainingUses / b.totalUses) * 100 : 0}%` }" />
            </div>
            <small>剩余 {{ b.remainingUses }} / {{ b.totalUses }} 次 · 每单立减 {{ b.discount }} 元 · 有效期至 {{ fmtDate(b.expiresAt) }}</small>

            <!-- 好友分享得到的权益卡 -->
            <div v-if="b.role === 'shared'" class="benefit-owner">
              <AppIcon name="users" :size="13" />
              <span>好友分享：来自 {{ b.ownerEmail || '好友' }}，与你共享剩余次数</span>
            </div>

            <!-- 自己购买的权益卡：管理分享名单（最多 2 位好友，确认后不可修改或移除） -->
            <div v-else class="benefit-share">
              <div class="share-head">
                <span class="share-title">
                  <AppIcon name="share" :size="13" />
                  分享给好友（{{ b.sharedWith.length }}/{{ b.shareLimit }}）
                </span>
                <small>好友用该邮箱登录后，下单自动共享立减</small>
              </div>

              <ul v-if="b.sharedWith.length" class="share-list">
                <li v-for="s in b.sharedWith" :key="s.email">
                  <span class="share-email">
                    <AppIcon name="user" :size="13" />
                    {{ s.email }}
                  </span>
                  <span class="share-done">已确认</span>
                </li>
              </ul>

              <form
                v-if="!b.revoked && b.active && b.sharedWith.length < b.shareLimit"
                class="share-form"
                novalidate
                @submit.prevent="share(b)"
              >
                <input
                  v-model="shareInputs[b.id]"
                  class="input share-input"
                  type="email"
                  inputmode="email"
                  autocomplete="off"
                  placeholder="输入好友邮箱，如 friend@example.com"
                  aria-label="分享权益卡给好友邮箱"
                  :disabled="!!busyCard || confirming"
                  @input="shareErrors[b.id] = ''"
                >
                <button type="submit" class="btn btn-primary btn-sm share-btn" :disabled="!!busyCard || confirming">
                  {{ busyCard === b.id && confirming ? '分享中…' : '分享' }}
                </button>
              </form>
              <small v-else-if="b.revoked" class="share-locked">权益卡已退款作废，分享已同步取消。</small>
              <small v-else-if="!b.active" class="share-locked">权益卡已过期或次数已用完，当前不可新增分享。</small>
              <small v-else class="share-locked">已达到分享上限（{{ b.shareLimit }} 位好友），确认后的分享不可修改或移除。</small>
              <small
                v-if="!b.revoked && b.active && b.sharedWith.length < b.shareLimit"
                class="share-tip"
              >提交后需二次确认，确认后不可修改或移除，请核对邮箱无误。</small>

              <p v-if="shareErrors[b.id]" class="field-error share-error" role="alert">{{ shareErrors[b.id] }}</p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <BaseDialog
      v-model:open="confirmOpen"
      title="确认分享好友邮箱"
      subtitle="请核对邮箱，确认后不可修改或移除"
      :width="460"
      :closable="!confirming"
      :close-on-backdrop="!confirming"
    >
      <div v-if="confirmTarget" class="share-confirm">
        <p class="share-confirm-lead">确认将这张权益卡分享给以下邮箱？</p>
        <div class="share-confirm-mail">
          <AppIcon name="user" :size="15" />
          <strong>{{ confirmTarget.email }}</strong>
        </div>
        <div class="share-confirm-warn">
          <AppIcon name="info" :size="15" />
          <span>确认后<strong>不可修改或移除</strong>，名额会一直被占用（仅当权益卡订单退款时，分享才会同步取消）。请务必核对邮箱准确无误。</span>
        </div>
        <p v-if="confirmError" class="field-error share-error" role="alert">{{ confirmError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="confirming" @click="confirmOpen = false">取消</button>
        <button type="button" class="btn btn-primary" :disabled="confirming" @click="confirmShare">
          {{ confirming ? '分享中…' : '确认分享' }}
        </button>
      </template>
    </BaseDialog>
  </section>
</template>

<style scoped>
.wallet { padding: 20px; }

.wallet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--line-soft);
}

.wallet-title {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.wallet-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--purple-soft);
  color: var(--indigo);
}

.wallet-title h2 { font-size: 17px; font-weight: 800; color: var(--ink); }
.wallet-title p { margin-top: 1px; font-size: 12.5px; color: var(--muted); }

.wallet-link { flex: none; }

.wallet-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 18px;
  align-items: start;
}

.wallet-col { min-width: 0; }

.wallet-col h3 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.wallet-col h3 small {
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}

.wallet-empty {
  padding: 16px 14px;
  border: 1px dashed var(--line);
  border-radius: 13px;
  background: var(--card-2);
  font-size: 13px;
  line-height: 1.7;
  color: var(--muted);
}

.ticket-list,
.benefit-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.ticket {
  display: flex;
  align-items: stretch;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card);
}

.ticket-left {
  position: relative;
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  width: 92px;
  padding: 10px 6px;
  background: var(--primary-gradient);
  color: #fff;
}

.ticket-left::after {
  content: '';
  position: absolute;
  top: 0;
  right: -1px;
  bottom: 0;
  width: 0;
  border-right: 2px dashed color-mix(in srgb, var(--card) 70%, transparent);
}

.ticket-left strong {
  font-size: 24px;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.02em;
}

.ticket-left strong small { font-size: 13px; margin-right: 1px; }

.ticket-left span { font-size: 11px; font-weight: 600; opacity: 0.92; }

.ticket-right {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 10px 12px;
}

.ticket-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ticket-top strong {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ticket-right small {
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--muted);
}

.ticket--locked .ticket-left,
.ticket--used .ticket-left,
.ticket--expired .ticket-left {
  background: linear-gradient(135deg, #b9c1d4, #98a2b8);
}

.ticket--used,
.ticket--expired { opacity: 0.72; }

.benefit {
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--success) 30%, var(--line));
  border-radius: 13px;
  background: var(--teal-soft);
}

.benefit.is-inactive {
  border-color: var(--line);
  background: var(--card-2);
  opacity: 0.75;
}

.benefit-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.benefit-top strong { font-size: 14px; font-weight: 700; color: var(--ink); }

.benefit-bar {
  height: 7px;
  margin: 9px 0 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--success) 16%, var(--card));
  overflow: hidden;
}

.benefit-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #18a673, #3ad29a);
  transition: width 0.4s ease;
}

.benefit small {
  display: block;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--muted);
}

.benefit--shared {
  border-color: color-mix(in srgb, var(--indigo) 30%, var(--line));
  background: var(--purple-soft);
}

.benefit-owner {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin-top: 9px;
  padding-top: 8px;
  border-top: 1px dashed color-mix(in srgb, var(--indigo) 28%, var(--line));
  font-size: 12px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--purple-text);
  overflow-wrap: anywhere;
}

.benefit-owner :deep(svg) { flex: none; margin-top: 2px; }

.benefit-share {
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px dashed color-mix(in srgb, var(--success) 30%, var(--line));
}

.share-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
}

.share-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink-2);
}

.share-head small { font-size: 11px; color: var(--muted); }

.share-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.share-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--card);
}

.share-email {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-2);
  overflow-wrap: anywhere;
}

.share-email :deep(svg) { flex: none; color: var(--muted); }

.share-done {
  flex: none;
  padding: 2px 8px;
  border: 1px solid color-mix(in srgb, var(--success) 35%, var(--line));
  border-radius: 7px;
  background: var(--teal-soft);
  color: var(--teal-text);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.share-form {
  display: flex;
  align-items: stretch;
  gap: 7px;
  margin-top: 8px;
}

.share-input {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 10px;
  font-size: 12.5px;
}

.share-btn {
  flex: none;
  height: 36px;
}

.benefit small.share-locked,
.benefit small.share-tip {
  display: block;
  margin-top: 8px;
}

.share-error { margin-top: 6px; font-size: 12px; }

.share-confirm {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.share-confirm-lead {
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--ink-2);
}

.share-confirm-mail {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card-2);
  color: var(--ink);
  font-size: 14px;
  overflow-wrap: anywhere;
}

.share-confirm-mail :deep(svg) { flex: none; color: var(--muted); }

.share-confirm-warn {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 9px 11px;
  border-radius: 11px;
  background: var(--amber-soft);
  color: var(--amber-text);
  font-size: 12.5px;
  line-height: 1.6;
}

.share-confirm-warn :deep(svg) { flex: none; margin-top: 2px; }
.share-confirm-warn strong { font-weight: 800; }
.share-confirm .share-error { margin-top: 0; }

@media (max-width: 900px) {
  .wallet-grid { grid-template-columns: 1fr; gap: 16px; }
}

@media (max-width: 767px) {
  .wallet { padding: 14px 12px; border-radius: 16px; }
  .wallet-head { flex-wrap: wrap; padding-bottom: 12px; margin-bottom: 12px; }
  .wallet-title h2 { font-size: 15.5px; }
  .wallet-title p { font-size: 11.5px; }
  .wallet-link { width: 100%; }
  .ticket-left { width: 78px; }
  .ticket-left strong { font-size: 21px; }
}
</style>
