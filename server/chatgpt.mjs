// ChatGPT 会话（Session）真实性核验与订阅信息查询（真实模式使用）
import { SERVER_CONFIG } from './config.mjs';
import { isValidEmail, normalizeEmail } from './pricing.mjs';

const httpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

function parseSessionJson(sessionText) {
  const text = String(sessionText || '').trim();
  if (!text) throw httpError(422, '请粘贴完整的 ChatGPT Session JSON');
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw httpError(422, 'Session 无法识别，请粘贴完整的 ChatGPT Session JSON（chatgpt.com/api/auth/session 的返回内容）');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw httpError(422, 'Session 无法识别，请粘贴完整的 ChatGPT Session JSON');
  }
  return obj;
}

export function extractSessionToken(sessionText) {
  const obj = parseSessionJson(sessionText);
  const accessToken = obj.accessToken || obj.access_token || obj.user?.accessToken || '';
  if (typeof accessToken !== 'string' || !accessToken.trim()) {
    throw httpError(422, 'Session 缺少 accessToken，请重新登录 ChatGPT 后复制最新 Session');
  }
  return accessToken.trim();
}

export async function verifyChatGptSession(sessionText, fetchImpl = fetch) {
  const obj = parseSessionJson(sessionText);
  const accessToken = extractSessionToken(sessionText);
  const base = SERVER_CONFIG.chatgpt.apiBase;
  let res;
  try {
    res = await fetchImpl(`${base}/backend-api/me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    throw httpError(502, `无法连接 ChatGPT 会话核验服务：${error.message || '网络异常'}`);
  }
  if (res.status === 401 || res.status === 403) {
    throw httpError(422, 'Session 已失效或无权限，请重新登录 ChatGPT 后复制最新 Session');
  }
  if (!res.ok) {
    throw httpError(502, `ChatGPT 会话核验失败（HTTP ${res.status}）`);
  }
  const me = await res.json().catch(() => null);
  const rawEmail = me?.email || me?.user?.email || obj.user?.email || obj.email;
  if (!rawEmail || !isValidEmail(String(rawEmail))) {
    throw httpError(422, 'Session 中未找到有效账号邮箱，请重新登录 ChatGPT 后复制最新 Session');
  }
  return { email: normalizeEmail(String(rawEmail)), accessToken };
}

function collectEntitlements(node, out = [], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return out;
  if (!Array.isArray(node)) {
    const hasPlan = typeof node.subscription_plan === 'string' || typeof node.plan_type === 'string' || typeof node.plan === 'string';
    const hasMeta = 'expires_at' in node || 'has_active_subscription' in node || 'is_active' in node || 'active_until' in node;
    if (hasPlan && hasMeta) out.push(node);
  }
  for (const value of Object.values(node)) collectEntitlements(value, out, depth + 1);
  return out;
}

function parseExpiry(value) {
  if (value == null || value === '') return NaN;
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  const asNumber = Number(value);
  if (Number.isFinite(asNumber) && String(value).trim() !== '') return asNumber < 1e12 ? asNumber * 1000 : asNumber;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : NaN;
}

function planLabelOf(entry) {
  const raw = String(entry.subscription_plan || entry.plan_type || entry.plan || '').toLowerCase();
  if (raw.includes('pro')) return 'ChatGPT Pro';
  if (raw.includes('plus')) return 'ChatGPT Plus';
  if (raw.includes('team')) return 'ChatGPT Team';
  if (raw.includes('free')) return 'ChatGPT Free';
  return entry.subscription_plan || entry.plan_type || entry.plan || 'ChatGPT Plus';
}

export function parseSubscriptionInfo(payload, now = Date.now()) {
  const entries = collectEntitlements(payload);
  const active = entries.filter(entry => {
    if (entry.has_active_subscription === false || entry.is_active === false) return false;
    const expires = parseExpiry(entry.expires_at ?? entry.active_until);
    return Number.isFinite(expires) && expires > now;
  });
  if (!active.length) {
    throw httpError(409, '未查询到有效的 ChatGPT Plus 订阅，无法办理补差价升级');
  }
  active.sort((a, b) => parseExpiry(b.expires_at ?? b.active_until) - parseExpiry(a.expires_at ?? a.active_until));
  const current = active[0];
  const expiresAt = parseExpiry(current.expires_at ?? current.active_until);
  const days = Math.max(1, Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000)));
  return { currentPlan: planLabelOf(current), remainingDays: days, expiresAt };
}

export async function fetchChatGptSubscription(accessToken, fetchImpl = fetch) {
  const base = SERVER_CONFIG.chatgpt.apiBase;
  let res;
  try {
    res = await fetchImpl(`${base}/backend-api/accounts/check/v4-2023-04-27`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    throw httpError(502, `无法查询 ChatGPT 订阅信息：${error.message || '网络异常'}`);
  }
  if (res.status === 401 || res.status === 403) {
    throw httpError(422, 'Session 已失效或无权限，请重新登录 ChatGPT 后复制最新 Session');
  }
  if (!res.ok) {
    throw httpError(502, `查询 ChatGPT 订阅信息失败（HTTP ${res.status}）`);
  }
  const data = await res.json().catch(() => null);
  return parseSubscriptionInfo(data);
}
