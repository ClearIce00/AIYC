// 轻量 JSON 文件存储：启动时加载，变更后落盘
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS, COUPON_PLANS } from './seed.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'db.json');

function emptyDb() {
  return {
    version: 1,
    users: [],
    sessions: {},
    codes: {},
    coupons: [],
    benefits: [],
    orders: [],
    counters: { orderSeq: 0 },
    products: null,
    couponPlans: null,
    adminUsers: [],
    adminSessions: {},
  };
}

function applyChannelMigration(state) {
  if (state.channelMode === 'ph-only') return;
  for (const product of state.products) {
    if (Array.isArray(product.skus) && product.skus.length > 1) {
      const kept = product.skus.filter(s => String(s.name || '').includes('菲区'));
      if (kept.length) product.skus = kept;
    }
    if (product.corner === '多渠道' || product.corner === '双渠道') product.corner = '菲区充值';
    if (product.id === 18) product.desc = '目前仅支持 菲区 补差价升级';
  }
  state.channelMode = 'ph-only';
}

function ensureDefaults(state) {
  if (!Array.isArray(state.products) || !state.products.length) {
    state.products = structuredClone(PRODUCTS);
  }
  applyChannelMigration(state);
  if (!Array.isArray(state.couponPlans) || !state.couponPlans.length) {
    state.couponPlans = structuredClone(COUPON_PLANS);
  }
  if (!Array.isArray(state.adminUsers)) state.adminUsers = [];
  if (!state.adminSessions || typeof state.adminSessions !== 'object') state.adminSessions = {};
}

let state = null;
let writeTimer = null;

function load() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    state = { ...emptyDb(), ...parsed };
    state.counters = { ...emptyDb().counters, ...(parsed.counters || {}) };
  } catch {
    state = emptyDb();
  }
  ensureDefaults(state);
  return state;
}

export function db() {
  if (!state) load();
  return state;
}

function flush() {
  writeTimer = null;
  try {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (error) {
    console.error('[db] 写入失败：', error.message);
  }
}

export function save() {
  if (writeTimer) return;
  writeTimer = setTimeout(flush, 40);
}

export function saveNow() {
  if (writeTimer) clearTimeout(writeTimer);
  flush();
}

export function resetDb() {
  state = emptyDb();
  flush();
}
