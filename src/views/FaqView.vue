<script setup lang="ts">
import { computed, ref } from 'vue';
import AppIcon from '@/components/AppIcon.vue';
import { FAQ_SECURITY_NOTE, getFaqFeatures, getFaqSections } from '@/data/faq';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';

const app = useAppStore();
const ui = useUiStore();

const openKey = ref('');
const sections = computed(() => getFaqSections(app.isDemo));
const features = computed(() => getFaqFeatures(app.isDemo));
const total = computed(() => sections.value.reduce((sum, section) => sum + section.items.length, 0));

function toggle(key: string) {
  openKey.value = openKey.value === key ? '' : key;
}

function isOpen(key: string) {
  return openKey.value === key;
}
</script>

<template>
  <div class="faq-page shell">
    <section class="faq-hero">
      <span class="hero-pill">
        <AppIcon name="shield" :size="14" />
        不需要提供账号密码或验证码
      </span>
      <h1>常见问题</h1>
      <p>关于优惠券、支付兑换、账户安全与售后保障的 {{ total }} 个常见疑问，点击问题即可展开查看答案。</p>
    </section>

    <!-- 分类概览卡 -->
    <section class="feature-grid" aria-label="服务保障">
      <div v-for="item in features" :key="item.title" class="feature-card card">
        <span class="feature-icon" :class="`feature-icon--${item.tone}`">
          <AppIcon :name="item.icon" :size="21" />
        </span>
        <strong>{{ item.title }}</strong>
        <p>{{ item.desc }}</p>
      </div>
    </section>

    <div class="faq-layout">
      <!-- 侧边目录（桌面） -->
      <aside class="faq-nav card">
        <h2>问题分类</h2>
        <a
          v-for="section in sections"
          :key="section.id"
          :href="`#${section.id}`"
          class="faq-nav-item"
        >
          <span class="faq-nav-icon"><AppIcon :name="section.icon" :size="16" /></span>
          <span class="faq-nav-text">
            <strong>{{ section.title }}</strong>
            <small>{{ section.items.length }} 个问题</small>
          </span>
        </a>
        <button type="button" class="btn btn-secondary btn-sm nav-cs" @click="ui.openCustomerService()">
          <AppIcon name="headset" :size="15" />
          联系专属客服
        </button>
      </aside>

      <!-- 问答列表 -->
      <div class="faq-sections">
        <section
          v-for="section in sections"
          :id="section.id"
          :key="section.id"
          class="faq-section card"
        >
          <header class="section-head">
            <span class="section-icon"><AppIcon :name="section.icon" :size="20" /></span>
            <div>
              <h2>{{ section.title }}</h2>
              <p>{{ section.desc }}</p>
            </div>
            <span class="section-count">{{ section.items.length }} 问</span>
          </header>

          <div class="faq-list">
            <div
              v-for="(item, index) in section.items"
              :key="item.q"
              class="faq-item"
              :class="{ 'is-open': isOpen(`${section.id}-${index}`) }"
            >
              <button
                :id="`faq-q-${section.id}-${index}`"
                type="button"
                class="faq-question"
                :aria-expanded="isOpen(`${section.id}-${index}`)"
                :aria-controls="`faq-a-${section.id}-${index}`"
                @click="toggle(`${section.id}-${index}`)"
              >
                <span class="q-mark">问</span>
                <span class="q-text">{{ item.q }}</span>
                <span class="q-arrow"><AppIcon name="chevron-down" :size="17" /></span>
              </button>
              <div
                :id="`faq-a-${section.id}-${index}`"
                class="faq-answer"
                role="region"
                :aria-labelledby="`faq-q-${section.id}-${index}`"
              >
                <div class="faq-answer-inner">
                  <p>{{ item.a }}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 安全提醒 -->
        <div class="security-note">
          <span class="security-icon"><AppIcon name="shield" :size="20" /></span>
          <p>{{ FAQ_SECURITY_NOTE }}</p>
        </div>

        <div class="faq-cta card">
          <div>
            <strong>没有找到想要的答案？</strong>
            <p>专属客服在线为你解答订单、兑换与售后问题，咨询时请准备好订单号。</p>
          </div>
          <button type="button" class="btn btn-primary" @click="ui.openCustomerService()">
            <AppIcon name="headset" :size="17" />
            联系专属客服
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.faq-page { padding-top: 30px; }

.faq-hero {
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
  background: var(--teal-soft);
  color: var(--teal-text);
  font-size: 12px;
  font-weight: 700;
}

.faq-hero h1 {
  font-size: 28px;
  font-weight: 800;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.faq-hero p {
  max-width: 540px;
  font-size: 14px;
  line-height: 1.65;
  color: var(--muted);
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}

.feature-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 18px 16px;
}

.feature-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  margin-bottom: 4px;
  border-radius: 13px;
}

.feature-icon--purple { background: var(--purple-soft); color: var(--indigo); }
.feature-icon--teal { background: var(--teal-soft); color: var(--teal-text); }
.feature-icon--amber { background: var(--amber-soft); color: var(--amber-text); }
.feature-icon--blue { background: var(--blue-soft); color: var(--blue-text); }

.feature-card strong { font-size: 15px; font-weight: 700; color: var(--ink); }

.feature-card p {
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--muted);
}

.faq-layout {
  display: grid;
  grid-template-columns: 236px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.faq-nav {
  position: sticky;
  top: calc(var(--header-h) + 16px);
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 12px 12px;
}

.faq-nav h2 {
  padding: 0 8px 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.faq-nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 8px;
  border-radius: 11px;
  transition: background 0.2s;
}

.faq-nav-item:hover { background: var(--purple-soft); }

.faq-nav-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: var(--purple-soft);
  color: var(--indigo);
}

.faq-nav-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}

.faq-nav-text strong { font-size: 13.5px; font-weight: 700; color: var(--ink); }
.faq-nav-text small { font-size: 11px; color: var(--muted); }

.nav-cs { margin-top: 8px; width: 100%; }

.faq-sections {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.faq-section {
  padding: 20px 20px 10px;
  scroll-margin-top: 100px;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 11px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line-soft);
}

.section-icon {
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

.section-head > div { flex: 1; min-width: 0; }
.section-head h2 { font-size: 17px; font-weight: 800; color: var(--ink); }
.section-head p { margin-top: 1px; font-size: 12.5px; color: var(--muted); }

.section-count {
  flex: none;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--card-2);
  border: 1px solid var(--line);
  color: var(--muted);
  font-size: 11px;
  font-weight: 700;
}

.faq-item { border-bottom: 1px solid var(--line-soft); }
.faq-item:last-child { border-bottom: none; }

.faq-question {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 14px 2px;
  border: none;
  background: transparent;
  text-align: left;
  color: var(--ink);
}

.q-mark {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: var(--card-2);
  border: 1px solid var(--line);
  color: var(--indigo);
  font-size: 12px;
  font-weight: 800;
  transition: background 0.2s, color 0.2s, border-color 0.2s;
}

.faq-item.is-open .q-mark {
  background: var(--primary-gradient);
  border-color: transparent;
  color: #fff;
}

.q-text {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ink);
}

.faq-item.is-open .q-text { color: var(--indigo); }

.q-arrow {
  flex: none;
  display: inline-flex;
  color: var(--muted);
  transition: transform 0.25s ease, color 0.25s;
}

.faq-item.is-open .q-arrow {
  transform: rotate(180deg);
  color: var(--indigo);
}

.faq-answer {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.26s ease;
}

.faq-item.is-open .faq-answer { grid-template-rows: 1fr; }

.faq-answer-inner { overflow: hidden; }

.faq-answer-inner p {
  margin: 0 2px 15px 34px;
  padding: 11px 13px;
  border-radius: 12px;
  background: var(--card-2);
  border: 1px solid var(--line-soft);
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--ink-2);
}

.security-note {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px dashed color-mix(in srgb, var(--amber-text) 50%, var(--line));
  background: var(--amber-soft);
  color: var(--amber-text);
}

.security-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--amber-text) 14%, transparent);
}

.security-note p {
  font-size: 13px;
  line-height: 1.7;
  font-weight: 500;
}

.faq-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px;
}

.faq-cta strong { font-size: 15px; font-weight: 700; color: var(--ink); }
.faq-cta p { margin-top: 4px; font-size: 13px; color: var(--muted); line-height: 1.6; }
.faq-cta .btn { flex: none; }

@media (max-width: 1023px) {
  .feature-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .faq-layout { grid-template-columns: 1fr; }
  .faq-nav { display: none; }
}

@media (max-width: 767px) {
  .faq-page { padding-top: 16px; }
  .faq-hero { margin-bottom: 14px; }
  .faq-hero h1 { font-size: 22px; }
  .faq-hero p { font-size: 13px; }
  .feature-grid { gap: 10px; margin-bottom: 12px; }
  .feature-card { padding: 13px 12px; border-radius: 16px; }
  .feature-icon { width: 36px; height: 36px; border-radius: 11px; }
  .feature-card strong { font-size: 13.5px; }
  .feature-card p { font-size: 11.5px; }
  .faq-sections { gap: 10px; }
  .faq-section { padding: 14px 12px 4px; border-radius: 16px; }
  .section-icon { width: 34px; height: 34px; border-radius: 10px; }
  .section-head h2 { font-size: 15px; }
  .section-head p { font-size: 11.5px; }
  .q-text { font-size: 14px; }
  .faq-answer-inner p { margin-left: 0; font-size: 13px; }
  .faq-cta { flex-direction: column; align-items: stretch; padding: 14px; }
  .faq-cta .btn { width: 100%; }
}
</style>
