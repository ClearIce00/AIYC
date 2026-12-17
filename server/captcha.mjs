// 滑块安全验证：内存挑战 + 一次性票据（演示级，不落盘）
import crypto from 'node:crypto';

const MINUTE = 60 * 1000;
const CHALLENGE_TTL = 2 * MINUTE;
const TICKET_TTL = 5 * MINUTE;
const TOLERANCE = 3; // 与目标位置相差不超过 3% 视为对齐
const MAX_ATTEMPTS = 3;

const challenges = new Map();
const tickets = new Map();

function sweep(now) {
  for (const [id, item] of challenges) {
    if (item.expiresAt <= now) challenges.delete(id);
  }
  for (const [key, item] of tickets) {
    if (item.expiresAt <= now) tickets.delete(key);
  }
}

export function createSliderChallenge(now = Date.now()) {
  sweep(now);
  const id = crypto.randomUUID();
  const targetPercent = 22 + crypto.randomInt(0, 57); // 22% ~ 78%
  challenges.set(id, { id, targetPercent, attempts: 0, expiresAt: now + CHALLENGE_TTL });
  return { id, targetPercent, expiresIn: Math.round(CHALLENGE_TTL / 1000) };
}

export function checkSliderChallenge(id, position, now = Date.now()) {
  sweep(now);
  const challenge = challenges.get(String(id || ''));
  if (!challenge) return { ok: false, error: '滑块验证已失效，请刷新后重试' };
  const pos = Number(position);
  if (position === null || position === undefined || position === '' || !Number.isFinite(pos)) {
    return { ok: false, error: '滑块位置无效，请重试' };
  }
  if (Math.abs(pos - challenge.targetPercent) <= TOLERANCE) {
    challenges.delete(challenge.id);
    const ticket = crypto.randomUUID().replace(/-/g, '') + crypto.randomBytes(8).toString('hex');
    tickets.set(ticket, { expiresAt: now + TICKET_TTL });
    return { ok: true, ticket, expiresIn: Math.round(TICKET_TTL / 1000) };
  }
  challenge.attempts += 1;
  if (challenge.attempts >= MAX_ATTEMPTS) {
    challenges.delete(challenge.id);
    return { ok: false, error: '滑块未对齐，失败次数过多，请刷新后重试' };
  }
  return { ok: false, error: '滑块未对齐，请重试' };
}

export function isValidSliderTicket(ticket, now = Date.now()) {
  sweep(now);
  const key = String(ticket || '').trim();
  return !!key && tickets.has(key);
}

export function consumeSliderTicket(ticket, now = Date.now()) {
  sweep(now);
  const key = String(ticket || '').trim();
  if (!key || !tickets.has(key)) return false;
  tickets.delete(key);
  return true;
}
