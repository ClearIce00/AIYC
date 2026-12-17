<script setup lang="ts">
withDefaults(defineProps<{
  size?: number;
  name?: string;
  tagline?: string;
}>(), {
  size: 38,
  name: 'AI云充',
  tagline: '',
});
</script>

<template>
  <span class="brand-logo">
    <svg :width="size" :height="size" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="brand-logo-grad" x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#4f46e5" />
          <stop offset="1" stop-color="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#brand-logo-grad)" />
      <path d="M24 9.5c1.5 7.4 5.1 11 12.5 12.5C29.1 23.5 25.5 27.1 24 34.5 22.5 27.1 18.9 23.5 11.5 22 18.9 20.5 22.5 16.9 24 9.5Z" fill="#fff" />
      <circle cx="35" cy="35" r="3.6" fill="#fbbf24" />
    </svg>
    <span v-if="name || tagline" class="brand-text">
      <strong class="brand-name">{{ name }}</strong>
      <span v-if="tagline" class="brand-tag">{{ tagline }}</span>
    </span>
  </span>
</template>

<style scoped>
.brand-logo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand-logo svg {
  flex: none;
  filter: drop-shadow(0 6px 12px rgba(79, 70, 229, 0.28));
}

.brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.15;
}

.brand-name {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 0.01em;
  color: var(--ink);
  white-space: nowrap;
}

.brand-tag {
  margin-top: 3px;
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
  white-space: nowrap;
}

@media (max-width: 767px) {
  .brand-name { font-size: 18px; }
  .brand-tag { font-size: 11px; }
}
</style>
