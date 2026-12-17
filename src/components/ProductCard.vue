<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import type { Product } from '@/api/types';
import { fmtPrice } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import ProductIcon from './ProductIcon.vue';

const props = defineProps<{ product: Product }>();

const tagClasses = ['tag--purple', 'tag--teal', 'tag--amber', 'tag--blue'];

const priceNumber = computed(() => props.product.fromPrice ?? 0);
const isFree = computed(() => !props.product.priceText && priceNumber.value === 0);
const actionText = computed(() => {
  if (props.product.soldOut) return '即将开放';
  if (isFree.value) return '免费使用';
  return '查看详情';
});
</script>

<template>
  <component
    :is="product.soldOut ? 'div' : RouterLink"
    :to="product.soldOut ? undefined : `/p/${product.id}`"
    class="product-card card"
    :class="{ 'is-soldout': product.soldOut }"
  >
    <span v-if="product.corner" class="corner">{{ product.corner }}</span>

    <div class="card-top">
      <span class="icon-tile" :class="`icon-tile--${product.icon}`">
        <ProductIcon :icon="product.icon" :size="40" />
      </span>
      <div class="title-wrap">
        <h3 class="title">{{ product.title }}</h3>
        <div v-if="product.badges.length" class="tags">
          <span
            v-for="(badge, index) in product.badges"
            :key="badge"
            class="tag"
            :class="tagClasses[index % tagClasses.length]"
          >{{ badge }}</span>
        </div>
      </div>
    </div>

    <p class="desc">{{ product.desc }}</p>

    <div v-if="product.chips?.length" class="chips">
      <span v-for="chip in product.chips" :key="chip" class="chip">
        <AppIcon name="check" :size="12" />
        {{ chip }}
      </span>
    </div>

    <div class="card-foot">
      <div class="price">
        <template v-if="product.priceText">
          <strong class="price-text">{{ product.priceText }}</strong>
        </template>
        <template v-else-if="isFree">
          <strong class="price-num">免费</strong>
        </template>
        <template v-else>
          <span class="price-cur">¥</span>
          <strong class="price-num">{{ fmtPrice(priceNumber) }}</strong>
          <span v-if="product.unit" class="price-unit">{{ product.unit }}起</span>
        </template>
      </div>
      <span class="card-action">
        {{ actionText }}
        <AppIcon v-if="!product.soldOut" name="arrow-right" :size="15" />
      </span>
    </div>

    <p v-if="product.hint" class="hint">
      <AppIcon name="info" :size="13" />
      <span>{{ product.hint }}</span>
    </p>
  </component>
</template>

<style scoped>
.product-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  padding: 20px 18px 18px;
  overflow: hidden;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

a.product-card:hover {
  transform: translateY(-3px);
  border-color: color-mix(in srgb, var(--indigo) 35%, var(--line));
  box-shadow: 0 14px 30px rgba(37, 30, 82, 0.1);
}

.product-card.is-soldout { opacity: 0.82; }

.corner {
  position: absolute;
  top: 34px;
  right: 12px;
  padding: 3px 7px;
  border-radius: 7px;
  background: var(--purple-soft);
  color: var(--purple-text);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
}

.is-soldout .corner {
  background: var(--amber-soft);
  color: var(--amber-text);
}

.card-top {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-right: 70px;
  min-height: 56px;
}

.icon-tile {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  border-radius: 15px;
  background: var(--primary-gradient-soft);
  color: var(--indigo);
}

.icon-tile--gpt { background: linear-gradient(135deg, #ebe8ff 0%, #dcd6ff 100%); color: #4f46e5; }
.icon-tile--codex { background: linear-gradient(135deg, #e3f0ff 0%, #d3e6ff 100%); color: #2563eb; }
.icon-tile--gemini { background: linear-gradient(135deg, #fff1dc 0%, #ffe4f1 100%); color: #d97706; }
.icon-tile--coupon { background: linear-gradient(135deg, #ffe9e6 0%, #ffdfe8 100%); color: #e5484d; }

html[data-theme='dark'] .icon-tile--gpt { background: linear-gradient(135deg, #2b2a5a 0%, #38327a 100%); color: #b7aaff; }
html[data-theme='dark'] .icon-tile--codex { background: linear-gradient(135deg, #1b2f4a 0%, #23406a 100%); color: #8fc0ff; }
html[data-theme='dark'] .icon-tile--gemini { background: linear-gradient(135deg, #3a2d1c 0%, #4a2c3a 100%); color: #f4b567; }
html[data-theme='dark'] .icon-tile--coupon { background: linear-gradient(135deg, #3d2430 0%, #4a2636 100%); color: #ff9aa8; }

.title-wrap { min-width: 0; }

.title {
  display: -webkit-box;
  overflow: hidden;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--ink);
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 6px;
}

.desc {
  display: -webkit-box;
  min-height: 42px;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.65;
  color: var(--muted);
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 7px;
  background: var(--card-2);
  border: 1px solid var(--line);
  color: var(--ink-2);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
}

.chip :deep(svg) { color: var(--success); flex: none; }

.card-foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 4px;
}

.price {
  display: flex;
  align-items: baseline;
  gap: 2px;
  min-width: 0;
  color: var(--ink);
}

.price-cur { font-size: 14px; font-weight: 700; color: var(--indigo); }

.price-num {
  font-size: 26px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.02em;
  color: var(--indigo);
}

.price-text {
  font-size: 20px;
  font-weight: 800;
  line-height: 1.2;
  color: var(--indigo);
}

.price-unit {
  margin-left: 3px;
  font-size: 12px;
  color: var(--muted);
}

.card-action {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
  font-size: 12px;
  font-weight: 700;
  color: var(--indigo);
  white-space: nowrap;
}

.is-soldout .card-action { color: var(--muted); }

.hint {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
  font-size: 12px;
  line-height: 1.5;
  color: var(--muted);
}

.hint :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }

@media (max-width: 767px) {
  .product-card { padding: 14px 12px 12px; gap: 9px; border-radius: 16px; }
  .card-top { padding-right: 0; gap: 9px; min-height: 46px; }
  .icon-tile { width: 42px; height: 42px; border-radius: 12px; }
  .icon-tile :deep(svg) { width: 30px; height: 30px; }
  .corner { top: 10px; right: 8px; font-size: 10px; padding: 2px 5px; }
  .card-top { padding-right: 52px; }
  .title { font-size: 14px; }
  .tags .tag { font-size: 10px; padding: 2px 5px; }
  .desc { font-size: 12px; min-height: 38px; -webkit-line-clamp: 2; }
  .chips { display: none; }
  .price-num { font-size: 21px; }
  .price-text { font-size: 17px; }
  .price-unit { font-size: 11px; }
  .card-action { font-size: 11px; }
  .card-action :deep(svg) { display: none; }
  .hint { font-size: 11px; padding-top: 8px; }
  .hint :deep(svg) { display: none; }
  .hint span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
}
</style>
