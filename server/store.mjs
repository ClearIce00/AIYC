// 业务逻辑：用户 / 验证码 / 优惠券 / 权益卡 / 订单 / 模拟支付
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db, save } from './db.mjs';
import { SITE, CATEGORIES } from './seed.mjs';
import {
  computeCheckout, isValidEmail, maskEmail, parseSessionAccount, normalizeQuantity, round2, calcInvoiceFee,
  deriveUpgradeProfile, UPGRADE_CYCLE_DAYS, calcSubscriptionRefund, REFUND_CYCLE_DAYS,
} from './pricing.mjs';
import { isValidSliderTicket, consumeSliderTicket } from './captcha.mjs';

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const CODE_TTL = 10 * MINUTE;
const CODE_COOLDOWN = 60 * 1000;
const SESSION_TTL = 30 * DAY;
const PAY_BASE = 'https://pay.aiyunchong.example/pay';

export function httpError(status, message, extra = {}) {
  const error = new Error(message);
  error.status = status;
  Object.assign(error, extra);
  return error;
}

const allProducts = () => db().products;
const publicProducts = () => db().products.filter(p => p.published !== false);
const allPlans = () => db().couponPlans;
const publicPlans = () => db().couponPlans.filter(p => p.enabled !== false);

export function getCatalog() {
  return { site: SITE, categories: CATEGORIES, products: publicProducts(), couponPlans: publicPlans() };
}

function findProduct(productId) {
  return publicProducts().find(p => p.id === Number(productId)) || null;
}
function findSku(product, skuId) {
  if (!product) return null;
  return product.skus.find(s => s.id === Number(skuId)) || product.skus[0] || null;
}

/* ----------------------------- 用户与验证码 ----------------------------- */

function publicUser(user) {
  return { id: user.id, email: user.email, createdAt: user.createdAt, newcomerGranted: !!user.newcomerGranted };
}

function findUserById(id) {
  return db().users.find(u => u.id === id) || null;
}

function createCouponInstance(userId, plan, now) {
  return {
    id: crypto.randomUUID(),
    planId: plan.id,
    userId,
    name: plan.name,
    discount: plan.discount,
    threshold: plan.threshold,
    stackable: plan.stackable,
    state: 'available',
    claimedAt: now,
    expiresAt: now + plan.validDays * DAY,
    orderId: null,
  };
}

/** 首次认证邮箱自动发放新人券 */
function grantNewcomer(user, now) {
  const plan = allPlans().find(p => p.id === 1);
  if (!plan || plan.enabled === false || user.newcomerGranted) return null;
  const exists = db().coupons.find(c => c.userId === user.id && c.planId === plan.id);
  user.newcomerGranted = true;
  if (exists) return null;
  const coupon = createCouponInstance(user.id, plan, now);
  db().coupons.push(coupon);
  return coupon;
}

export function sendCode(email, purpose = 'login', captchaTicket = '') {
  const clean = String(email || '').trim().toLowerCase();
  if (!isValidEmail(clean)) throw httpError(400, '请输入正确的邮箱地址');
  const now = Date.now();
  if (!isValidSliderTicket(captchaTicket, now)) throw httpError(400, '请先完成滑块安全验证');
  const data = db();
  const key = `${purpose}:${clean}`;
  const existing = data.codes[key];
  if (existing && now - existing.sentAt < CODE_COOLDOWN) {
    const retryAfter = Math.ceil((CODE_COOLDOWN - (now - existing.sentAt)) / 1000);
    throw httpError(429, `验证码发送过于频繁，请 ${retryAfter} 秒后再试`, { retryAfter });
  }
  if (!consumeSliderTicket(captchaTicket, now)) throw httpError(400, '请先完成滑块安全验证');
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  data.codes[key] = { code, sentAt: now, expiresAt: now + CODE_TTL, attempts: 0 };
  save();
  return {
    ok: true,
    email: clean,
    cooldown: Math.round(CODE_COOLDOWN / 1000),
    expiresIn: Math.round(CODE_TTL / 1000),
    // 演示模式：不发送真实邮件，直接返回验证码供前端展示
    devCode: code,
    demo: true,
  };
}

export function verifyCode(email, code, purpose = 'login') {
  const clean = String(email || '').trim().toLowerCase();
  const input = String(code || '').trim();
  if (!isValidEmail(clean)) throw httpError(400, '请输入正确的邮箱地址');
  if (!/^\d{6}$/.test(input)) throw httpError(400, '请输入 6 位数字验证码');
  const data = db();
  const key = `${purpose}:${clean}`;
  const record = data.codes[key];
  if (!record) throw httpError(400, '请先获取验证码');
  const now = Date.now();
  if (record.expiresAt <= now) {
    delete data.codes[key];
    save();
    throw httpError(400, '验证码已过期，请重新获取');
  }
  if (record.code !== input) {
    record.attempts = (record.attempts || 0) + 1;
    if (record.attempts >= 5) {
      delete data.codes[key];
      save();
      throw httpError(400, '验证码错误次数过多，请重新获取验证码');
    }
    save();
    throw httpError(400, '验证码错误，请重新输入');
  }
  delete data.codes[key];

  let user = data.users.find(u => u.email === clean);
  let registered = false;
  if (!user) {
    user = { id: crypto.randomUUID(), email: clean, createdAt: now, newcomerGranted: false };
    data.users.push(user);
    registered = true;
  }
  const newcomerCoupon = grantNewcomer(user, now);
  const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomBytes(8).toString('hex');
  data.sessions[token] = { userId: user.id, createdAt: now };
  save();
  return {
    token,
    user: publicUser(user),
    registered,
    newcomerGranted: !!newcomerCoupon,
    newcomerCoupon: newcomerCoupon ? decorateCoupon(newcomerCoupon, now) : null,
  };
}

export function getUserByToken(token) {
  if (!token) return null;
  const data = db();
  const session = data.sessions[token];
  if (!session) return null;
  if (Date.now() - session.createdAt > SESSION_TTL) {
    delete data.sessions[token];
    save();
    return null;
  }
  return findUserById(session.userId);
}

export function tokenFromRequest(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

export function logout(token) {
  const data = db();
  if (token && data.sessions[token]) {
    delete data.sessions[token];
    save();
  }
  return { ok: true };
}

/* ----------------------------- 优惠券与权益卡 ----------------------------- */

function decorateCoupon(coupon, now = Date.now()) {
  const state = coupon.state === 'available' && coupon.expiresAt <= now ? 'expired' : coupon.state;
  return {
    id: coupon.id, planId: coupon.planId, name: coupon.name,
    discount: coupon.discount, threshold: coupon.threshold, stackable: coupon.stackable,
    state, // available | locked | used | expired
    claimedAt: coupon.claimedAt, expiresAt: coupon.expiresAt, usedAt: coupon.usedAt || null, orderId: coupon.orderId || null,
  };
}

const benefitShareLimit = () => Number(SITE.benefitShareLimit) || 2;

function sharedList(benefit) {
  return Array.isArray(benefit.sharedWith) ? benefit.sharedWith : [];
}

/** 某账号可用的权益卡：自己购买的 + 被分享给该邮箱的（已退款作废的卡仅持有人可见，且不再共享） */
function benefitsForUser(user) {
  const now = Date.now();
  let changed = false;
  for (const order of db().orders) {
    if (reconcileRefundedBenefitOrder(order, now)) changed = true;
  }
  if (changed) save();
  const email = String(user?.email || '').toLowerCase();
  return db().benefits.filter(b => {
    if (b.userId === user.id) return true;
    if (b.revokedAt) return false;
    return sharedList(b).some(s => s.email === email);
  });
}

function decorateBenefit(benefit, now = Date.now(), viewer = null) {
  const revoked = !!benefit.revokedAt;
  const expired = benefit.expiresAt <= now;
  const isOwner = !viewer || benefit.userId === viewer.id;
  const owner = isOwner ? null : findUserById(benefit.userId);
  return {
    id: benefit.id, discount: benefit.discount, totalUses: benefit.totalUses,
    remainingUses: benefit.remainingUses, createdAt: benefit.createdAt, expiresAt: benefit.expiresAt,
    expired, revoked, revokedAt: benefit.revokedAt || null,
    active: !revoked && !expired && benefit.remainingUses > 0,
    orderId: isOwner ? benefit.orderId || null : null,
    role: isOwner ? 'owner' : 'shared',
    ownerEmail: isOwner ? null : (owner?.email || ''),
    sharedWith: isOwner ? sharedList(benefit).map(s => ({ email: s.email, sharedAt: s.sharedAt })) : [],
    shareLimit: benefitShareLimit(),
  };
}

export function listMine(user) {
  const now = Date.now();
  const data = db();
  const coupons = data.coupons
    .filter(c => c.userId === user.id)
    .map(c => decorateCoupon(c, now))
    .sort((a, b) => {
      const rank = s => (s === 'available' ? 0 : s === 'locked' ? 1 : s === 'used' ? 2 : 3);
      return rank(a.state) - rank(b.state) || b.claimedAt - a.claimedAt;
    });
  const benefits = benefitsForUser(user)
    .map(b => decorateBenefit(b, now, user))
    .sort((a, b) => Number(b.active) - Number(a.active)
      || Number(b.role === 'owner') - Number(a.role === 'owner')
      || b.createdAt - a.createdAt);
  return { coupons, benefits };
}

function findOwnedBenefit(user, id) {
  const benefit = db().benefits.find(b => b.id === id);
  if (!benefit) throw httpError(404, '未找到该权益卡');
  if (benefit.userId !== user.id) throw httpError(403, '只有权益卡持有人可以管理分享');
  return benefit;
}

export function shareBenefit(user, id, email) {
  const now = Date.now();
  const clean = String(email || '').trim().toLowerCase();
  if (!isValidEmail(clean)) throw httpError(400, '请输入正确的邮箱地址');
  const benefit = findOwnedBenefit(user, id);
  if (benefit.revokedAt) throw httpError(409, '权益卡已退款作废，无法分享');
  if (clean === String(user.email || '').toLowerCase()) throw httpError(400, '不能分享给自己');
  const list = sharedList(benefit);
  if (list.some(s => s.email === clean)) throw httpError(409, '该账号已在分享名单中');
  if (benefit.expiresAt <= now || benefit.remainingUses <= 0) {
    throw httpError(409, '权益卡已过期或次数已用完，无法分享');
  }
  const limit = benefitShareLimit();
  if (list.length >= limit) throw httpError(409, `最多只能分享给 ${limit} 位好友，确认后的分享不可修改或移除`);
  if (!Array.isArray(benefit.sharedWith)) benefit.sharedWith = [];
  benefit.sharedWith.push({ email: clean, sharedAt: now });
  save();
  return { benefit: decorateBenefit(benefit, now, user) };
}

export function claimCoupon(user, planId) {
  const now = Date.now();
  const data = db();
  const plan = allPlans().find(p => p.id === Number(planId));
  if (!plan || plan.enabled === false) throw httpError(404, '优惠券活动不存在或已结束');
  if (plan.kind === 'newcomer') {
    const owned = data.coupons.find(c => c.userId === user.id && c.planId === plan.id && c.state === 'available' && c.expiresAt > now);
    if (owned) return { state: 'ALREADY_OWNED', coupon: decorateCoupon(owned, now) };
    throw httpError(409, '新人券为首次认证自动赠送，无需手动领取');
  }
  const owned = data.coupons.find(c => c.userId === user.id && c.planId === plan.id && c.state === 'available' && c.expiresAt > now);
  if (owned) return { state: 'ALREADY_OWNED', coupon: decorateCoupon(owned, now) };
  const coupon = createCouponInstance(user.id, plan, now);
  data.coupons.push(coupon);
  save();
  return { state: 'CLAIMED', coupon: decorateCoupon(coupon, now) };
}

export function getMe(user) {
  const mine = listMine(user);
  return { user: publicUser(user), ...mine };
}

/* ----------------------------- 算价预览 ----------------------------- */

export function previewCheckout(user, body) {
  const product = findProduct(body.productId);
  if (!product) throw httpError(404, '商品不存在或已下架');
  const sku = findSku(product, body.skuId);
  if (!sku) throw httpError(400, '请选择有效的商品规格');
  if (product.soldOut) throw httpError(409, '该商品暂时缺货');
  const now = Date.now();
  let coupons = [];
  let benefits = [];
  if (user) {
    const data = db();
    coupons = data.coupons.filter(c => c.userId === user.id && c.state === 'available');
    benefits = benefitsForUser(user);
  }
  const result = computeCheckout({
    product, sku, quantity: body.quantity, coupons, benefits, plans: publicPlans(), now,
    benefitDiscount: SITE.benefitDiscount,
  });
  return { ...result, loggedIn: !!user, benefitUses: SITE.benefitUses };
}

/* ----------------------------- 订单 ----------------------------- */

function genOrderNo(now) {
  const d = new Date(now);
  const pad = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const data = db();
  data.counters.orderSeq = (data.counters.orderSeq || 0) + 1;
  const seq = String(data.counters.orderSeq % 1000).padStart(3, '0');
  return `YC${stamp}${seq}`;
}

async function buildPayment(order) {
  const payUrl = `${PAY_BASE}/${order.orderNo}?amount=${order.total}`;
  const qrDataUrl = await QRCode.toDataURL(payUrl, {
    width: 360, margin: 1, errorCorrectionLevel: 'M',
    color: { dark: '#101b38', light: '#ffffff' },
  });
  order.payUrl = payUrl;
  order.payQr = qrDataUrl;
  return { payUrl, qrDataUrl, expiresAt: order.expiresAt };
}

function publicOrder(order) {
  const { payQr, payUrl, refundReadyAt, refundBenefitFreeze, ...rest } = order;
  const copy = { ...rest, timeline: order.timeline.map(t => ({ ...t })) };
  if (order.status === 'pending_payment') {
    copy.pendingExpiresIn = Math.max(0, Math.round((order.expiresAt - Date.now()) / 1000));
  }
  return copy;
}

function orderWithPayment(order) {
  const base = publicOrder(order);
  if (order.status === 'pending_payment' && order.payQr) {
    base.payment = { qrDataUrl: order.payQr, payUrl: order.payUrl, expiresAt: order.expiresAt };
  }
  return base;
}

function lockOrderResources(order) {
  const data = db();
  if (order.couponId) {
    const coupon = data.coupons.find(c => c.id === order.couponId);
    if (coupon && coupon.state === 'available') {
      coupon.state = 'locked';
      coupon.orderId = order.id;
    }
  }
  if (order.benefitCardId) {
    const benefit = data.benefits.find(b => b.id === order.benefitCardId);
    if (benefit) {
      benefit.remainingUses = Math.max(0, benefit.remainingUses - 1);
      benefit.lockedOrders = [...(benefit.lockedOrders || []), order.id];
    }
  }
}

function releaseOrderResources(order) {
  const data = db();
  if (order.couponId) {
    const coupon = data.coupons.find(c => c.id === order.couponId);
    if (coupon && coupon.state === 'locked' && coupon.orderId === order.id) {
      coupon.state = 'available';
      coupon.orderId = null;
    }
  }
  if (order.benefitCardId) {
    const benefit = data.benefits.find(b => b.id === order.benefitCardId);
    if (benefit && (benefit.lockedOrders || []).includes(order.id)) {
      benefit.lockedOrders = benefit.lockedOrders.filter(id => id !== order.id);
      benefit.remainingUses = Math.min(benefit.totalUses, benefit.remainingUses + 1);
    }
  }
}

function consumeOrderResources(order, now) {
  const data = db();
  if (order.couponId) {
    const coupon = data.coupons.find(c => c.id === order.couponId);
    if (coupon && (coupon.state === 'locked' || coupon.state === 'available')) {
      coupon.state = 'used';
      coupon.usedAt = now;
      coupon.orderId = order.id;
    }
  }
  if (order.benefitCardId) {
    const benefit = data.benefits.find(b => b.id === order.benefitCardId);
    if (benefit) {
      benefit.lockedOrders = (benefit.lockedOrders || []).filter(id => id !== order.id);
    }
  }
  if (order.productKind === 'benefit-card') {
    const exists = data.benefits.find(b => b.orderId === order.id);
    if (!exists) {
      data.benefits.push({
        id: crypto.randomUUID(),
        userId: order.userId,
        discount: SITE.benefitDiscount,
        totalUses: SITE.benefitUses,
        remainingUses: SITE.benefitUses,
        createdAt: now,
        expiresAt: now + SITE.benefitValidDays * DAY,
        orderId: order.id,
        lockedOrders: [],
        sharedWith: [],
      });
    }
  }
}

function deliverNoteFor(order, justDelivered = false) {
  if (order.productKind === 'benefit-card') {
    return justDelivered
      ? `优惠权益卡已发放至您的账户（共 ${SITE.benefitUses} 次，${SITE.benefitValidDays} 天有效），下单时自动抵扣。`
      : '支付成功后权益卡将自动发放至您的账户。';
  }
  if (order.productKind === 'tool') {
    return '免费自助通道：请使用本订单号在 Codex 手机验证页面完成验证。';
  }
  return justDelivered
    ? '充值已完成。请登录 GPT 官网（左下角头像 → 设置 → 账单）核对订阅，30 天内享质保。'
    : '正在为您充值，预计 1–2 分钟完成，请稍候…';
}

/** 权益卡订单退款：作废权益卡并同步取消所有好友分享，返回受影响的分享人数 */
function revokeBenefitForOrder(order, now) {
  const benefit = db().benefits.find(b => b.orderId === order.id);
  if (!benefit || benefit.revokedAt) return { revoked: false, sharedCount: 0 };
  const sharedCount = sharedList(benefit).length;
  benefit.revokedAt = now;
  benefit.revokedReason = 'refund';
  benefit.remainingUses = 0;
  benefit.sharedWith = [];
  benefit.lockedOrders = [];
  return { revoked: true, sharedCount };
}

/** 退款驳回后恢复权益卡（按申请时的冻结快照恢复分享与使用次数） */
function restoreBenefitForOrder(order) {
  const benefit = db().benefits.find(b => b.orderId === order.id);
  if (!benefit || !benefit.revokedAt) return false;
  const freeze = order.refundBenefitFreeze || {};
  delete benefit.revokedAt;
  delete benefit.revokedReason;
  benefit.remainingUses = benefit.totalUses;
  benefit.sharedWith = structuredClone(freeze.sharedWith || []);
  benefit.lockedOrders = structuredClone(freeze.lockedOrders || []);
  return true;
}

/** 兼容旧数据：已退款的权益卡订单若卡片仍未作废，则补作废并取消分享 */
function reconcileRefundedBenefitOrder(order, now) {
  if (!order || order.status !== 'refunded' || order.productKind !== 'benefit-card') return false;
  const { revoked, sharedCount } = revokeBenefitForOrder(order, now);
  if (revoked) {
    order.timeline.push({
      at: order.finishedAt || now,
      text: sharedCount > 0 ? `权益卡已作废，同步取消 ${sharedCount} 位好友的权益分享` : '权益卡已作废',
    });
  }
  return revoked;
}

/** 推进订单状态（超时取消 / 充值完成 / 退款到账），在读取订单时调用 */
export function advanceOrder(order, now = Date.now()) {
  if (!order) return order;
  if (order.status === 'refunded' && order.productKind === 'benefit-card') {
    reconcileRefundedBenefitOrder(order, now);
  } else if (order.status === 'pending_payment' && order.expiresAt <= now) {
    order.status = 'cancelled';
    order.cancelReason = 'expired';
    order.timeline.push({ at: now, text: '超时未支付，订单已自动取消' });
    releaseOrderResources(order);
    delete order.payQr;
    delete order.payUrl;
  } else if (order.status === 'delivering' && order.deliverAt && now >= order.deliverAt) {
    order.status = 'delivered';
    order.finishedAt = now;
    order.timeline.push({ at: now, text: order.productKind === 'benefit-card' ? '优惠权益卡已发放到账' : '充值完成，订阅权益已到账' });
    order.deliveryNote = deliverNoteFor(order, true);
  }
  return order;
}

function mustOwnOrder(user, id) {
  const order = db().orders.find(o => o.id === id && o.userId === user.id);
  if (!order) throw httpError(404, '未找到可访问的订单');
  return order;
}

export async function createOrder(user, body) {
  const now = Date.now();
  const data = db();
  const product = findProduct(body.productId);
  if (!product) throw httpError(404, '商品不存在或已下架');
  if (product.soldOut) throw httpError(409, '该商品暂时缺货，暂不可下单');
  const sku = findSku(product, body.skuId);
  if (!sku) throw httpError(400, '请选择有效的商品规格');
  const quantity = normalizeQuantity(body.quantity, product);
  const paymentMethod = body.paymentMethod === 'wechat' ? 'wechat' : 'alipay';
  let redeemMode = body.redeemMode === 'later' ? 'later' : 'now';

  const needsSessionNow = sku.price > 0 && (product.kind === 'subscription' || product.kind === 'upgrade') && redeemMode === 'now';
  let account = null;
  if (needsSessionNow) {
    account = parseSessionAccount(body.session);
    if (!account) throw httpError(422, 'Session 无法识别，请粘贴完整 Session，或选择“稍后兑换”');
  }
  if (product.kind === 'benefit-card' || product.kind === 'tool') redeemMode = 'later';

  const userCoupons = data.coupons.filter(c => c.userId === user.id && c.state === 'available');
  const userBenefits = benefitsForUser(user);
  const calc = computeCheckout({
    product, sku, quantity, coupons: userCoupons, benefits: userBenefits,
    plans: publicPlans(), now, benefitDiscount: SITE.benefitDiscount,
  });

  const order = {
    id: crypto.randomUUID(),
    orderNo: genOrderNo(now),
    userId: user.id,
    email: user.email,
    productId: product.id,
    productTitle: product.title,
    productIcon: product.icon,
    productKind: product.kind,
    skuId: sku.id,
    skuName: sku.name,
    quantity: calc.quantity,
    unitPrice: sku.price,
    unit: sku.unit || '',
    subtotal: calc.subtotal,
    couponDiscount: calc.couponDiscount,
    benefitDiscount: calc.benefitDiscount,
    total: calc.total,
    couponId: calc.coupon?.id,
    couponName: calc.coupon ? `${calc.coupon.name} 满${calc.coupon.threshold}减${calc.coupon.discount}` : undefined,
    benefitCardId: calc.benefit?.id,
    paymentMethod,
    redeemMode,
    account: account ? maskEmail(account) : undefined,
    status: 'pending_payment',
    createdAt: now,
    expiresAt: now + SITE.payExpireMinutes * MINUTE,
    timeline: [{ at: now, text: '订单已创建，等待支付' }],
  };

  if (order.total <= 0) {
    // 免费订单：直接完成
    order.status = 'delivered';
    order.paidAt = now;
    order.finishedAt = now;
    order.deliveryNote = deliverNoteFor(order, true);
    order.timeline.push({ at: now, text: '免费订单无需支付，已自动完成' });
    consumeOrderResources(order, now);
    data.orders.push(order);
    save();
    return { order: publicOrder(order), payment: null };
  }

  const payment = await buildPayment(order);
  lockOrderResources(order);
  data.orders.push(order);
  save();
  return { order: publicOrder(order), payment };
}

export function listOrders(user) {
  const now = Date.now();
  const mine = db().orders.filter(o => o.userId === user.id);
  mine.forEach(o => advanceOrder(o, now));
  save();
  return { orders: mine.slice().sort((a, b) => b.createdAt - a.createdAt).map(orderWithPayment) };
}

export function getOrder(user, id) {
  const now = Date.now();
  const order = mustOwnOrder(user, id);
  advanceOrder(order, now);
  save();
  return { order: orderWithPayment(order) };
}

export async function payOrder(user, id, result) {
  const now = Date.now();
  const order = mustOwnOrder(user, id);
  advanceOrder(order, now);
  if (order.status !== 'pending_payment') {
    throw httpError(409, order.status === 'cancelled' ? '订单已取消或超时，请重新下单' : '订单当前状态不可支付');
  }
  if (result !== 'success') {
    save();
    return { order: orderWithPayment(order), paid: false, message: '支付未完成，请重新扫码或切换支付方式' };
  }
  order.paidAt = now;
  order.timeline.push({ at: now, text: `支付成功（${order.paymentMethod === 'wechat' ? '微信支付' : '支付宝'}）` });
  consumeOrderResources(order, now);
  delete order.payQr;
  delete order.payUrl;
  if (order.redeemMode === 'later' && (order.productKind === 'subscription' || order.productKind === 'upgrade')) {
    order.status = 'awaiting_redeem';
    order.timeline.push({ at: now, text: '支付成功，等待提交 Session 完成兑换' });
    order.deliveryNote = '支付成功！请在「我的订单」中点击“去兑换”，粘贴 Session 完成充值。';
  } else {
    order.status = 'delivering';
    order.deliverAt = now + SITE.deliverDelayMs;
    order.timeline.push({ at: now, text: order.productKind === 'benefit-card' ? '权益卡发放中…' : '已提交至充值通道，正在为您充值' });
    order.deliveryNote = deliverNoteFor(order, false);
  }
  save();
  return { order: orderWithPayment(order), paid: true };
}

export async function switchPayment(user, id, method) {
  const now = Date.now();
  const order = mustOwnOrder(user, id);
  advanceOrder(order, now);
  if (order.status !== 'pending_payment') throw httpError(409, '订单当前状态不可切换支付方式');
  const next = method === 'wechat' ? 'wechat' : 'alipay';
  if (order.paymentMethod === next && order.payQr) {
    return { order: orderWithPayment(order), payment: { qrDataUrl: order.payQr, payUrl: order.payUrl, expiresAt: order.expiresAt } };
  }
  order.paymentMethod = next;
  order.timeline.push({ at: now, text: `已切换支付方式为${next === 'wechat' ? '微信支付' : '支付宝'}` });
  const payment = await buildPayment(order);
  save();
  return { order: orderWithPayment(order), payment };
}

export function redeemOrder(user, id, session) {
  const now = Date.now();
  const order = mustOwnOrder(user, id);
  advanceOrder(order, now);
  if (order.status !== 'awaiting_redeem') throw httpError(409, '当前订单无需兑换或已完成兑换');
  const account = parseSessionAccount(session);
  if (!account) throw httpError(422, 'Session 无法识别，请粘贴完整 Session');
  order.account = maskEmail(account);
  order.status = 'delivering';
  order.deliverAt = now + 2500;
  order.timeline.push({ at: now, text: '已提交 Session，正在为您充值' });
  order.deliveryNote = '正在为您充值，预计 1–2 分钟完成，请稍候…';
  save();
  return { order: orderWithPayment(order) };
}

export function cancelOrder(user, id) {
  const now = Date.now();
  const order = mustOwnOrder(user, id);
  advanceOrder(order, now);
  if (order.status !== 'pending_payment') throw httpError(409, '仅待支付订单可以取消');
  order.status = 'cancelled';
  order.cancelReason = 'user';
  order.timeline.push({ at: now, text: '订单已取消' });
  releaseOrderResources(order);
  delete order.payQr;
  delete order.payUrl;
  save();
  return { order: orderWithPayment(order) };
}

export function refundOrder(user, id, reason, type) {
  const now = Date.now();
  const order = mustOwnOrder(user, id);
  advanceOrder(order, now);
  if (order.status !== 'delivered') throw httpError(409, '当前订单状态不支持申请退款');
  if (order.productKind === 'tool' || order.total <= 0) throw httpError(400, '免费订单无需申请退款');
  const base = order.finishedAt || now;
  if (now - base >= REFUND_CYCLE_DAYS * DAY) throw httpError(409, '已超过 30 天质保期，无法申请退款');

  const isBenefit = order.productKind === 'benefit-card';
  if (isBenefit) {
    const benefit = db().benefits.find(b => b.orderId === order.id);
    if (benefit && !benefit.revokedAt) {
      const locked = (benefit.lockedOrders || []).length;
      if (benefit.remainingUses < benefit.totalUses || locked > 0) {
        throw httpError(409, '权益卡已产生使用次数（含好友共享使用），无法退款');
      }
    }
  } else if (String(type || '') !== 'offline') {
    throw httpError(400, '仅支持订阅掉线退款，请选择“订阅掉线”后提交');
  }

  let refundAmount;
  let remainingDays = null;
  if (isBenefit) {
    refundAmount = round2(Number(order.total) || 0);
  } else {
    const calc = calcSubscriptionRefund(order.total, base, now);
    if (calc.remainingDays <= 0 || calc.refundAmount <= 0) throw httpError(409, '已超过 30 天质保期，无法申请退款');
    refundAmount = calc.refundAmount;
    remainingDays = calc.remainingDays;
  }

  const text = String(reason || '').trim().slice(0, 200);
  order.status = 'refunding';
  order.refundStatus = 'pending';
  order.refundReasonType = isBenefit ? 'benefit' : 'offline';
  order.refundReason = text || (isBenefit ? '权益卡未使用，申请退款' : '订阅掉线');
  order.refundRequestedAt = now;
  order.refundRemainingDays = remainingDays;
  order.refundAmount = refundAmount;
  delete order.refundReadyAt;
  delete order.refundReviewedAt;
  delete order.refundReviewedBy;
  delete order.refundRejectReason;
  delete order.refundedAt;

  if (isBenefit) {
    const benefit = db().benefits.find(b => b.orderId === order.id);
    if (benefit && !benefit.revokedAt) {
      order.refundBenefitFreeze = {
        sharedWith: structuredClone(benefit.sharedWith || []),
        lockedOrders: structuredClone(benefit.lockedOrders || []),
      };
    }
    order.timeline.push({ at: now, text: '退款申请已提交，等待后台审核' });
    const { revoked, sharedCount } = revokeBenefitForOrder(order, now);
    if (revoked) {
      order.timeline.push({
        at: now,
        text: sharedCount > 0
          ? `权益卡已冻结作废，同步取消 ${sharedCount} 位好友的权益分享`
          : '权益卡已冻结作废',
      });
    }
    order.deliveryNote = '退款审核中，权益卡已停用并取消分享，请等待后台审核…';
  } else {
    order.timeline.push({
      at: now,
      text: `退款申请已提交，等待后台审核（剩余 ${remainingDays} 天，按 ${remainingDays}/${REFUND_CYCLE_DAYS} 天折算，应退 ¥${refundAmount.toFixed(2)}）`,
    });
    order.deliveryNote = '退款审核中，请等待后台审核…';
  }
  save();
  return { order: orderWithPayment(order) };
}

export function invoiceOrder(user, id) {
  const now = Date.now();
  const order = mustOwnOrder(user, id);
  advanceOrder(order, now);
  if (order.status !== 'delivered') throw httpError(409, '仅已完成订单可申请开票');
  if (order.invoiceRequested) throw httpError(409, '该订单已申请过开票');
  const { amount, fee, payable } = calcInvoiceFee(order.total);
  order.invoiceRequested = true;
  order.invoiceRequestedAt = now;
  order.invoiceAmount = amount;
  order.invoiceServiceFee = fee;
  order.invoiceFeePaidAt = now;
  order.timeline.push({
    at: now,
    text: `已支付开票服务费 ¥${fee.toFixed(2)}（发票金额 ¥${amount.toFixed(2)} × 8%，合计 ¥${payable.toFixed(2)}），开票申请已提交`,
  });
  save();
  return { order: orderWithPayment(order) };
}

export function parseSession(session) {
  const account = parseSessionAccount(session);
  if (!account) throw httpError(422, 'Session 无法识别。演示模式支持粘贴含 email 字段的 JSON，或 demo-session:你的邮箱');
  return { account: maskEmail(account) };
}

/* ----------------------------- 自助升级核验 ----------------------------- */

const UPGRADE_CURRENT_PLAN = 'ChatGPT Plus 月付';

/**
 * 自助升级查询：解析 Session 账号，核对当前订阅地区与剩余天数，并匹配同地区有货源的升级套餐。
 * 演示环境不保存 Session 原文，按账号稳定推导核验结果。
 */
export function quoteUpgrade(user, body) {
  const product = findProduct(body.productId);
  if (!product || product.kind !== 'upgrade') throw httpError(404, '升级商品不存在或已下架');
  if (product.soldOut) throw httpError(409, '该商品暂时缺货');
  const account = parseSessionAccount(body.session);
  if (!account) throw httpError(422, 'Session 无法识别，请粘贴完整 Session JSON（需包含账号邮箱）后重试');
  const { region, remainingDays } = deriveUpgradeProfile(account);
  const options = product.skus
    .filter(s => s.name.includes(region.skuKeyword))
    .map(s => ({
      skuId: s.id, name: s.name, price: s.price, unit: s.unit || '/月',
      stock: s.stock || '', note: s.note || '',
    }));
  if (!options.length) throw httpError(409, `当前账号所在地区（${region.name}）暂无可用的升级套餐`);
  return {
    account: maskEmail(account),
    region: region.name,
    currentPlan: UPGRADE_CURRENT_PLAN,
    remainingDays,
    cycleDays: UPGRADE_CYCLE_DAYS,
    targetPlan: options[0].name,
    options,
    checkedAt: Date.now(),
  };
}

/* ----------------------------- 管理后台 ----------------------------- */

const ADMIN_SESSION_TTL = 7 * DAY;
const ADMIN_USERNAME = 'root';
const ADMIN_DEFAULT_PASSWORD = process.env.ADMIN_PASSWORD || 'root123456';
const PRODUCT_ICONS = ['gpt', 'codex', 'gemini', 'coupon'];
const adminLoginFails = new Map();

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}

function ensureAdminRoot() {
  const data = db();
  if (data.adminUsers.some(u => u.username === ADMIN_USERNAME)) return;
  const salt = crypto.randomBytes(16).toString('hex');
  data.adminUsers.push({
    username: ADMIN_USERNAME,
    salt,
    passwordHash: hashPassword(ADMIN_DEFAULT_PASSWORD, salt),
    createdAt: Date.now(),
  });
  save();
}

export function adminLogin(username, password) {
  ensureAdminRoot();
  const name = String(username || '').trim().toLowerCase();
  const pwd = String(password || '');
  const now = Date.now();
  const fail = adminLoginFails.get(name);
  if (fail && fail.until > now) {
    const wait = Math.ceil((fail.until - now) / 1000);
    throw httpError(429, `密码错误次数过多，请 ${wait} 秒后再试`, { retryAfter: wait });
  }
  const admin = db().adminUsers.find(u => u.username === name);
  let ok = false;
  if (admin) {
    const actual = Buffer.from(hashPassword(pwd, admin.salt), 'hex');
    const expected = Buffer.from(admin.passwordHash, 'hex');
    ok = actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  if (!ok) {
    const rec = fail && fail.until > now ? fail : { count: 0, until: 0 };
    rec.count += 1;
    if (rec.count >= 5) {
      rec.count = 0;
      rec.until = now + 60 * 1000;
      adminLoginFails.set(name, rec);
      throw httpError(429, '密码错误次数过多，请 60 秒后再试', { retryAfter: 60 });
    }
    adminLoginFails.set(name, rec);
    throw httpError(401, '用户名或密码错误');
  }
  adminLoginFails.delete(name);
  const data = db();
  for (const [token, session] of Object.entries(data.adminSessions)) {
    if (now - session.createdAt > ADMIN_SESSION_TTL) delete data.adminSessions[token];
  }
  const token = 'adm' + crypto.randomUUID().replace(/-/g, '') + crypto.randomBytes(8).toString('hex');
  data.adminSessions[token] = { username: admin.username, createdAt: now };
  save();
  return { token, username: admin.username };
}

export function getAdminByToken(token) {
  if (!token) return null;
  const data = db();
  const session = data.adminSessions[token];
  if (!session) return null;
  if (Date.now() - session.createdAt > ADMIN_SESSION_TTL) {
    delete data.adminSessions[token];
    save();
    return null;
  }
  return { username: session.username };
}

export function adminLogout(token) {
  const data = db();
  if (token && data.adminSessions[token]) {
    delete data.adminSessions[token];
    save();
  }
  return { ok: true };
}

function orderSalesStats(orders) {
  const paid = orders.filter(o => o.paidAt);
  const refunded = orders.filter(o => o.status === 'refunded');
  const revenue = paid.filter(o => o.status !== 'refunded').reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const refundAmount = refunded.reduce((sum, o) => sum + (Number(o.refundAmount ?? o.total) || 0), 0);
  return {
    count: orders.length,
    paidCount: paid.length,
    revenue: round2(revenue),
    refundedCount: refunded.length,
    refundAmount: round2(refundAmount),
  };
}

function advanceAllOrders() {
  const data = db();
  const now = Date.now();
  data.orders.forEach(o => advanceOrder(o, now));
}

export function adminOverview() {
  const data = db();
  advanceAllOrders();
  save();
  const sales = orderSalesStats(data.orders);
  const products = data.products;
  return {
    ordersTotal: sales.count,
    paidOrders: sales.paidCount,
    revenue: sales.revenue,
    refundedOrders: sales.refundedCount,
    refundAmount: sales.refundAmount,
    pendingRefunds: data.orders.filter(o => o.status === 'refunding').length,
    pendingOrders: data.orders.filter(o => o.status === 'pending_payment').length,
    users: data.users.length,
    productsTotal: products.length,
    productsOnSale: products.filter(p => p.published !== false && !p.soldOut).length,
    productsSoldOut: products.filter(p => p.published !== false && p.soldOut).length,
    productsOffShelf: products.filter(p => p.published === false).length,
    plansTotal: data.couponPlans.length,
    plansActive: data.couponPlans.filter(p => p.enabled !== false).length,
  };
}

export function adminListProducts() {
  const data = db();
  advanceAllOrders();
  save();
  return {
    products: data.products.map(p => {
      const sales = orderSalesStats(data.orders.filter(o => o.productId === p.id));
      return {
        ...structuredClone(p),
        published: p.published !== false,
        stats: { orders: sales.count, paidOrders: sales.paidCount, revenue: sales.revenue },
      };
    }),
  };
}

function clampText(value, max, fallback = '') {
  const text = String(value ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) return fallback;
  return text.slice(0, max);
}

function textList(value, maxItems = 6, maxLen = 16) {
  const arr = Array.isArray(value) ? value : String(value ?? '').split(/[,，\n]/);
  return arr.map(v => String(v).trim()).filter(Boolean).slice(0, maxItems).map(v => v.slice(0, maxLen));
}

export function adminSaveProduct(id, patch = {}) {
  const data = db();
  const product = data.products.find(p => p.id === Number(id));
  if (!product) throw httpError(404, '商品不存在');
  const next = structuredClone(product);

  if (patch.title !== undefined) {
    const title = clampText(patch.title, 60);
    if (!title) throw httpError(400, '商品标题不能为空');
    next.title = title;
  }
  if (patch.category !== undefined) {
    if (!CATEGORIES.includes(patch.category)) throw httpError(400, '商品分类无效');
    next.category = patch.category;
  }
  if (patch.icon !== undefined) {
    if (!PRODUCT_ICONS.includes(patch.icon)) throw httpError(400, '商品图标无效');
    next.icon = patch.icon;
  }
  if (patch.corner !== undefined) next.corner = clampText(patch.corner, 12);
  if (patch.desc !== undefined) next.desc = clampText(patch.desc, 200);
  if (patch.hint !== undefined) next.hint = clampText(patch.hint, 120);
  if (patch.pageTitle !== undefined) next.pageTitle = clampText(patch.pageTitle, 60);
  if (patch.unit !== undefined) next.unit = clampText(patch.unit, 8);
  if (patch.priceText !== undefined) next.priceText = clampText(patch.priceText, 12);
  if (patch.badges !== undefined) next.badges = textList(patch.badges);
  if (patch.chips !== undefined) next.chips = textList(patch.chips, 6, 40);
  if (patch.limitPerOrder !== undefined) {
    const limit = Math.floor(Number(patch.limitPerOrder));
    if (!Number.isFinite(limit) || limit < 1 || limit > 99) throw httpError(400, '每单限购需为 1–99 的整数');
    next.limitPerOrder = limit;
  }
  if (patch.soldOut !== undefined) next.soldOut = !!patch.soldOut;
  if (patch.published !== undefined) next.published = !!patch.published;

  if (patch.skus !== undefined) {
    if (!Array.isArray(patch.skus) || !patch.skus.length) throw httpError(400, '至少保留一个商品规格');
    if (patch.skus.length > 12) throw httpError(400, '商品规格最多 12 个');
    const existingIds = new Set(product.skus.map(s => s.id));
    let maxSkuId = 0;
    data.products.forEach(p => p.skus.forEach(s => { if (s.id > maxSkuId) maxSkuId = s.id; }));
    const usedIds = new Set();
    next.skus = patch.skus.map((raw, index) => {
      const name = clampText(raw?.name, 40);
      if (!name) throw httpError(400, `第 ${index + 1} 个规格的名称不能为空`);
      const price = raw?.price === '' || raw?.price === null || raw?.price === undefined ? NaN : Number(raw.price);
      if (!Number.isFinite(price) || price < 0 || price > 1e7) throw httpError(400, `规格「${name}」的价格需为不小于 0 的数字`);
      let skuId = Number(raw?.id);
      if (!existingIds.has(skuId) || usedIds.has(skuId)) skuId = ++maxSkuId;
      usedIds.add(skuId);
      return {
        id: skuId,
        name,
        price: round2(price),
        unit: clampText(raw?.unit, 8),
        stock: clampText(raw?.stock, 12) || '充足',
        note: clampText(raw?.note, 60),
      };
    });
  }

  // 起价：传数字则直接使用；留空（'' 或 null）则自动取最低规格价
  if (patch.fromPrice !== undefined) {
    if (patch.fromPrice === '' || patch.fromPrice === null) {
      next.fromPrice = Math.min(...next.skus.map(s => Number(s.price) || 0));
    } else {
      const num = Number(patch.fromPrice);
      if (!Number.isFinite(num) || num < 0) throw httpError(400, '展示起价需为不小于 0 的数字');
      next.fromPrice = round2(num);
    }
  }

  ['corner', 'hint', 'pageTitle', 'priceText'].forEach(key => { if (next[key] === '') delete next[key]; });
  if (next.chips && !next.chips.length) delete next.chips;

  data.products = data.products.map(p => (p.id === product.id ? next : p));
  save();
  return { product: { ...structuredClone(next), published: next.published !== false } };
}

export function adminSetPublished(id, published) {
  const product = db().products.find(p => p.id === Number(id));
  if (!product) throw httpError(404, '商品不存在');
  product.published = !!published;
  save();
  return { product: { ...structuredClone(product), published: product.published } };
}

function sanitizePlanFields(target, patch, { isCreate = false } = {}) {
  if (isCreate || patch.name !== undefined) {
    const name = clampText(patch.name, 20);
    if (!name) throw httpError(400, '优惠券名称不能为空');
    target.name = name;
  }
  if (isCreate || patch.discount !== undefined) {
    const n = Number(patch.discount);
    if (!Number.isFinite(n) || n <= 0 || n > 100000) throw httpError(400, '优惠金额需为大于 0 的数字');
    target.discount = round2(n);
  }
  if (isCreate || patch.threshold !== undefined) {
    const n = Number(patch.threshold);
    if (!Number.isFinite(n) || n < 0 || n > 1000000) throw httpError(400, '使用门槛需为不小于 0 的数字');
    target.threshold = round2(n);
  }
  if (isCreate || patch.validDays !== undefined) {
    const n = Math.floor(Number(patch.validDays));
    if (!Number.isFinite(n) || n < 1 || n > 3650) throw httpError(400, '有效天数需为 1–3650 的整数');
    target.validDays = n;
  }
  if (isCreate || patch.note !== undefined) target.note = clampText(patch.note, 40);
  if (isCreate || patch.description !== undefined) target.description = clampText(patch.description, 300);
  if (isCreate || patch.stackable !== undefined) target.stackable = patch.stackable === undefined ? true : !!patch.stackable;
  if (isCreate || patch.enabled !== undefined) target.enabled = patch.enabled === undefined ? true : !!patch.enabled;
  return target;
}

function planStats(planId) {
  const now = Date.now();
  const coupons = db().coupons.filter(c => c.planId === planId);
  return {
    issued: coupons.length,
    available: coupons.filter(c => c.state === 'available' && c.expiresAt > now).length,
    used: coupons.filter(c => c.state === 'used').length,
  };
}

export function adminListPlans() {
  return {
    plans: db().couponPlans.map(p => ({
      ...structuredClone(p),
      enabled: p.enabled !== false,
      stats: planStats(p.id),
    })),
  };
}

export function adminSavePlan(id, patch = {}) {
  const data = db();
  const plan = data.couponPlans.find(p => p.id === Number(id));
  if (!plan) throw httpError(404, '优惠券活动不存在');
  const next = sanitizePlanFields(structuredClone(plan), patch);
  data.couponPlans = data.couponPlans.map(p => (p.id === plan.id ? next : p));
  save();
  return { plan: { ...next, enabled: next.enabled !== false, stats: planStats(next.id) } };
}

export function adminCreatePlan(patch = {}) {
  const data = db();
  if (data.couponPlans.length >= 20) throw httpError(400, '优惠券活动数量已达上限（20 个）');
  const nextId = Math.max(0, ...data.couponPlans.map(p => p.id)) + 1;
  const plan = sanitizePlanFields({ id: nextId, kind: 'manual' }, patch, { isCreate: true });
  data.couponPlans.push(plan);
  save();
  return { plan: { ...plan, enabled: plan.enabled !== false, stats: planStats(plan.id) } };
}

export function adminListOrders(query = {}) {
  const data = db();
  advanceAllOrders();
  save();
  const productId = query.productId ? Number(query.productId) : null;
  const status = String(query.status || '').trim();
  const kw = String(query.q || '').trim().toLowerCase();
  const all = data.orders.slice().sort((a, b) => b.createdAt - a.createdAt);
  const filtered = all.filter(o => {
    if (productId && o.productId !== productId) return false;
    if (status && o.status !== status) return false;
    if (kw) {
      const hay = `${o.orderNo} ${o.email} ${o.productTitle} ${o.skuName} ${o.account || ''}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
  const orders = filtered.map(o => {
    const { payQr: payQrRemoved, payUrl: payUrlRemoved, refundBenefitFreeze: freezeRemoved, ...copy } = o;
    return { ...copy, timeline: o.timeline.map(t => ({ ...t })) };
  });
  const sales = orderSalesStats(filtered);
  const overall = orderSalesStats(all);
  const byStatus = {};
  all.forEach(o => { byStatus[o.status] = (byStatus[o.status] || 0) + 1; });
  const productMap = new Map();
  all.forEach(o => {
    const row = productMap.get(o.productId) || {
      productId: o.productId, productTitle: o.productTitle, orders: 0, paidOrders: 0, revenue: 0, refundedOrders: 0,
    };
    const current = data.products.find(p => p.id === o.productId);
    if (current) row.productTitle = current.title;
    row.orders += 1;
    if (o.paidAt) row.paidOrders += 1;
    if (o.paidAt && o.status !== 'refunded') row.revenue = round2(row.revenue + (Number(o.total) || 0));
    if (o.status === 'refunded') row.refundedOrders += 1;
    productMap.set(o.productId, row);
  });
  return {
    orders,
    stats: {
      count: sales.count,
      paidCount: sales.paidCount,
      revenue: sales.revenue,
      refundedCount: sales.refundedCount,
      refundAmount: sales.refundAmount,
      overall: { ...overall, byStatus },
      byProduct: [...productMap.values()].sort((a, b) => b.orders - a.orders),
    },
  };
}

function refundViewStatus(order) {
  if (order.status === 'refunding') return 'pending';
  if (order.status === 'refunded') return 'approved';
  if (order.refundStatus === 'rejected') return 'rejected';
  return '';
}

function hasRefundRecord(order) {
  return order.status === 'refunding' || order.status === 'refunded' || order.refundStatus === 'rejected' || !!order.refundRequestedAt;
}

export function adminListRefunds(query = {}) {
  const data = db();
  advanceAllOrders();
  save();
  const status = String(query.status || '').trim();
  const all = data.orders
    .filter(hasRefundRecord)
    .sort((a, b) => (b.refundRequestedAt || b.createdAt) - (a.refundRequestedAt || a.createdAt))
    .map(o => {
      const { payQr: _q, payUrl: _u, refundBenefitFreeze: _f, ...copy } = o;
      return { ...copy, timeline: o.timeline.map(t => ({ ...t })), refundViewStatus: refundViewStatus(o) };
    });
  const refunds = status && status !== 'all' ? all.filter(o => o.refundViewStatus === status) : all;
  const sumAmount = list => round2(list.reduce((sum, o) => sum + (Number(o.refundAmount ?? o.total) || 0), 0));
  return {
    refunds,
    stats: {
      total: all.length,
      pending: all.filter(o => o.refundViewStatus === 'pending').length,
      approved: all.filter(o => o.refundViewStatus === 'approved').length,
      rejected: all.filter(o => o.refundViewStatus === 'rejected').length,
      pendingAmount: sumAmount(all.filter(o => o.refundViewStatus === 'pending')),
      refundedAmount: sumAmount(all.filter(o => o.refundViewStatus === 'approved')),
    },
  };
}

export function adminApproveRefund(id, admin = {}) {
  const now = Date.now();
  const data = db();
  advanceAllOrders();
  const order = data.orders.find(o => o.id === id);
  if (!order) throw httpError(404, '订单不存在');
  if (order.status !== 'refunding') throw httpError(409, '该订单当前不在退款审核中');
  const amount = round2(Number(order.refundAmount ?? order.total) || 0);
  order.status = 'refunded';
  order.refundStatus = 'approved';
  order.refundAmount = amount;
  order.refundReviewedAt = now;
  order.refundReviewedBy = admin.username || 'admin';
  order.refundedAt = now;
  order.finishedAt = now;
  if (order.productKind === 'benefit-card') {
    const { revoked, sharedCount } = revokeBenefitForOrder(order, now);
    if (revoked) {
      order.timeline.push({
        at: now,
        text: sharedCount > 0 ? `权益卡已作废，同步取消 ${sharedCount} 位好友的权益分享` : '权益卡已作废',
      });
    }
  }
  delete order.refundBenefitFreeze;
  order.timeline.push({ at: now, text: `退款审核通过，退款 ¥${amount.toFixed(2)} 已原路退回（模拟）` });
  order.deliveryNote = `退款已完成（模拟），退款金额 ¥${amount.toFixed(2)}，到账时间以支付平台为准。`;
  save();
  return { order: orderWithPayment(order) };
}

export function adminRejectRefund(id, reason, admin = {}) {
  const now = Date.now();
  const data = db();
  advanceAllOrders();
  const order = data.orders.find(o => o.id === id);
  if (!order) throw httpError(404, '订单不存在');
  if (order.status !== 'refunding') throw httpError(409, '该订单当前不在退款审核中');
  const note = clampText(reason, 200) || '不符合退款条件';
  order.status = 'delivered';
  order.refundStatus = 'rejected';
  order.refundReviewedAt = now;
  order.refundReviewedBy = admin.username || 'admin';
  order.refundRejectReason = note;
  order.timeline.push({ at: now, text: `退款审核未通过：${note}` });
  if (order.productKind === 'benefit-card') {
    const restored = restoreBenefitForOrder(order);
    if (restored) order.timeline.push({ at: now, text: '权益卡已恢复生效，分享同步恢复' });
  }
  delete order.refundBenefitFreeze;
  order.deliveryNote = deliverNoteFor(order, true);
  save();
  return { order: orderWithPayment(order) };
}

export function adminListUsers(query = {}) {
  const data = db();
  advanceAllOrders();
  save();
  const now = Date.now();
  const kw = String(query.q || '').trim().toLowerCase();

  const lastLoginByUser = new Map();
  const onlineUsers = new Set();
  for (const session of Object.values(data.sessions)) {
    if (!session || !session.userId) continue;
    if (now - session.createdAt > SESSION_TTL) continue;
    onlineUsers.add(session.userId);
    const prev = lastLoginByUser.get(session.userId) || 0;
    if (session.createdAt > prev) lastLoginByUser.set(session.userId, session.createdAt);
  }

  const allUsers = data.users.map((user, index) => {
    const orders = data.orders.filter(o => o.userId === user.id);
    const paid = orders.filter(o => o.paidAt);
    const revenue = paid
      .filter(o => o.status !== 'refunded')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const lastOrderAt = orders.reduce((max, o) => Math.max(max, o.createdAt || 0), 0);
    const coupons = data.coupons.filter(c => c.userId === user.id);
    const benefits = benefitsForUser(user);
    return {
      id: user.id,
      email: user.email,
      seq: index + 1,
      createdAt: user.createdAt,
      newcomerGranted: !!user.newcomerGranted,
      lastLoginAt: lastLoginByUser.get(user.id) || 0,
      online: onlineUsers.has(user.id),
      stats: {
        orders: orders.length,
        paidOrders: paid.length,
        revenue: round2(revenue),
        lastOrderAt,
        coupons: coupons.length,
        availableCoupons: coupons.filter(c => c.state === 'available' && c.expiresAt > now).length,
        lockedCoupons: coupons.filter(c => c.state === 'locked').length,
        usedCoupons: coupons.filter(c => c.state === 'used').length,
        benefits: benefits.length,
        activeBenefits: benefits.filter(b => b.remainingUses > 0 && b.expiresAt > now).length,
      },
    };
  });

  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const stats = {
    total: allUsers.length,
    today: allUsers.filter(u => u.createdAt >= dayStart.getTime()).length,
    last7Days: allUsers.filter(u => now - u.createdAt <= 7 * DAY).length,
    orderedUsers: allUsers.filter(u => u.stats.orders > 0).length,
    paidUsers: allUsers.filter(u => u.stats.paidOrders > 0).length,
    onlineUsers: allUsers.filter(u => u.online).length,
  };

  const users = allUsers
    .filter(u => !kw || u.email.toLowerCase().includes(kw) || u.id.toLowerCase().includes(kw))
    .sort((a, b) => b.createdAt - a.createdAt);
  return { users, stats };
}
