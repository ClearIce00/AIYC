// AI云充 · 后端入口（Express）：REST API + 生产环境静态资源托管
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.mjs';
import * as captcha from './captcha.mjs';
import * as payments from './payments.mjs';
import { APP_MODE, IS_DEMO } from './config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 8787;

const app = express();
app.disable('x-powered-by');
app.use(express.json({
  limit: '64kb',
  verify: (req, res, buf) => {
    // 保留原始请求体，供微信支付回调验签使用
    req.rawBody = buf;
  },
}));

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

function auth(required = true) {
  return (req, res, next) => {
    const token = store.tokenFromRequest(req);
    const user = store.getUserByToken(token);
    req.user = user;
    req.token = token;
    if (required && !user) {
      return res.status(401).json({ message: '邮箱身份已失效，请重新认证邮箱。' });
    }
    next();
  };
}

/* ------------------------------- 基础 ------------------------------- */
app.get('/api/health', (req, res) => res.json({ ok: true, time: Date.now(), mode: APP_MODE }));

app.get('/api/catalog', (req, res) => res.json(store.getCatalog()));

/* ------------------------------- 滑块安全验证 ------------------------------- */
app.get('/api/captcha/slider', wrap((req, res) => {
  res.json(captcha.createSliderChallenge());
}));

app.post('/api/captcha/slider/verify', wrap((req, res) => {
  const { id, position } = req.body || {};
  const result = captcha.checkSliderChallenge(id, position);
  if (!result.ok) throw store.httpError(400, result.error);
  res.json({ ticket: result.ticket, expiresIn: result.expiresIn });
}));

/* ------------------------------- 邮箱验证码 ------------------------------- */
app.post('/api/email/send-code', wrap(async (req, res) => {
  const { email, purpose, captchaTicket } = req.body || {};
  res.json(await store.sendCode(email, purpose === 'login' ? 'login' : 'checkout', captchaTicket));
}));

app.post('/api/email/verify', wrap((req, res) => {
  const { email, code, purpose } = req.body || {};
  res.json(store.verifyCode(email, code, purpose === 'login' ? 'login' : 'checkout'));
}));

app.get('/api/me', auth(true), wrap((req, res) => {
  res.json(store.getMe(req.user));
}));

app.post('/api/logout', wrap((req, res) => {
  res.json(store.logout(req.token));
}));

/* ------------------------------- 优惠券 ------------------------------- */
app.post('/api/coupons/claim', auth(true), wrap((req, res) => {
  const { planId } = req.body || {};
  res.json(store.claimCoupon(req.user, planId));
}));

app.get('/api/coupons/mine', auth(true), wrap((req, res) => {
  res.json(store.listMine(req.user));
}));

/* ------------------------------- 权益卡分享 ------------------------------- */
app.post('/api/benefits/:id/share', auth(true), wrap((req, res) => {
  const { email } = req.body || {};
  res.json(store.shareBenefit(req.user, req.params.id, email));
}));

/* ------------------------------- 算价与 Session ------------------------------- */
app.post('/api/checkout/preview', auth(false), wrap((req, res) => {
  res.json(store.previewCheckout(req.user, req.body || {}));
}));

app.post('/api/session/parse', wrap((req, res) => {
  const { session } = req.body || {};
  res.json(store.parseSession(session));
}));

app.post('/api/upgrade/quote', auth(false), wrap(async (req, res) => {
  res.json(await store.quoteUpgrade(req.user, req.body || {}));
}));

/* ------------------------------- 订单 ------------------------------- */
app.post('/api/orders', auth(true), wrap(async (req, res) => {
  res.status(201).json(await store.createOrder(req.user, req.body || {}));
}));

app.get('/api/orders', auth(true), wrap(async (req, res) => {
  res.json(await store.listOrders(req.user));
}));

app.get('/api/orders/:id', auth(true), wrap(async (req, res) => {
  res.json(await store.getOrder(req.user, req.params.id));
}));

app.post('/api/orders/:id/pay', auth(true), wrap(async (req, res) => {
  const { result } = req.body || {};
  res.json(await store.payOrder(req.user, req.params.id, result === 'success' ? 'success' : 'fail'));
}));

app.post('/api/orders/:id/payment-method', auth(true), wrap(async (req, res) => {
  const { paymentMethod } = req.body || {};
  res.json(await store.switchPayment(req.user, req.params.id, paymentMethod));
}));

app.post('/api/orders/:id/redeem', auth(true), wrap((req, res) => {
  const { session } = req.body || {};
  res.json(store.redeemOrder(req.user, req.params.id, session));
}));

app.post('/api/orders/:id/cancel', auth(true), wrap(async (req, res) => {
  res.json(await store.cancelOrder(req.user, req.params.id));
}));

app.post('/api/orders/:id/refund', auth(true), wrap((req, res) => {
  const { reason, type } = req.body || {};
  res.json(store.refundOrder(req.user, req.params.id, reason, type));
}));

app.post('/api/orders/:id/invoice', auth(true), wrap(async (req, res) => {
  res.json(await store.invoiceOrder(req.user, req.params.id));
}));

/* ------------------------------- 支付网关异步通知（真实模式） ------------------------------- */
app.post('/api/payments/alipay/notify', express.urlencoded({ extended: false, limit: '64kb' }), wrap(async (req, res) => {
  res.type('text/plain');
  if (IS_DEMO) {
    res.status(404).send('failure');
    return;
  }
  const info = payments.verifyAlipayNotify(req.body || {});
  if (!info) {
    console.warn('[pay] 支付宝回调验签失败');
    res.status(400).send('failure');
    return;
  }
  if (!info.success) {
    res.send('success');
    return;
  }
  const applied = await store.applyPaymentResult(info.outTradeNo, { amount: info.amount, tradeNo: info.tradeNo });
  if (!applied.ok) {
    console.error(`[pay] 支付宝回调入账失败（${info.outTradeNo}）：${applied.reason}`);
    res.status(500).send('failure');
    return;
  }
  res.send('success');
}));

app.post('/api/payments/wechat/notify', wrap(async (req, res) => {
  if (IS_DEMO) {
    res.status(404).json({ code: 'FAIL', message: 'not found' });
    return;
  }
  const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
  let info;
  try {
    info = await payments.parseWechatNotify(req.headers, rawBody);
  } catch (error) {
    console.warn(`[pay] 微信支付回调校验失败：${error.message}`);
    res.status(error.status || 401).json({ code: 'FAIL', message: error.message || '验签失败' });
    return;
  }
  if (!info.ignored && info.success) {
    const applied = await store.applyPaymentResult(info.outTradeNo, { amount: info.amount, tradeNo: info.tradeNo });
    if (!applied.ok) {
      console.error(`[pay] 微信支付回调入账失败（${info.outTradeNo}）：${applied.reason}`);
      res.status(500).json({ code: 'FAIL', message: applied.reason });
      return;
    }
  }
  res.json({ code: 'SUCCESS', message: '成功' });
}));

/* ------------------------------- 管理后台 ------------------------------- */
function adminAuth(req, res, next) {
  const token = store.tokenFromRequest(req);
  const admin = store.getAdminByToken(token);
  if (!admin) return res.status(401).json({ message: '管理登录已失效，请重新登录。' });
  req.admin = admin;
  req.adminToken = token;
  next();
}

app.post('/api/admin/login', wrap((req, res) => {
  const { username, password } = req.body || {};
  res.json(store.adminLogin(username, password));
}));

app.post('/api/admin/logout', adminAuth, wrap((req, res) => {
  res.json(store.adminLogout(req.adminToken));
}));

app.get('/api/admin/me', adminAuth, wrap((req, res) => {
  res.json({ username: req.admin.username });
}));

app.get('/api/admin/overview', adminAuth, wrap((req, res) => {
  res.json(store.adminOverview());
}));

app.get('/api/admin/products', adminAuth, wrap((req, res) => {
  res.json(store.adminListProducts());
}));

app.put('/api/admin/products/:id', adminAuth, wrap((req, res) => {
  res.json(store.adminSaveProduct(req.params.id, req.body || {}));
}));

app.post('/api/admin/products/:id/publish', adminAuth, wrap((req, res) => {
  const { published } = req.body || {};
  res.json(store.adminSetPublished(req.params.id, !!published));
}));

app.get('/api/admin/plans', adminAuth, wrap((req, res) => {
  res.json(store.adminListPlans());
}));

app.post('/api/admin/plans', adminAuth, wrap((req, res) => {
  res.status(201).json(store.adminCreatePlan(req.body || {}));
}));

app.put('/api/admin/plans/:id', adminAuth, wrap((req, res) => {
  res.json(store.adminSavePlan(req.params.id, req.body || {}));
}));

app.get('/api/admin/orders', adminAuth, wrap((req, res) => {
  const { productId, status, q } = req.query || {};
  res.json(store.adminListOrders({ productId, status, q }));
}));

app.get('/api/admin/orders/:id/session', adminAuth, wrap((req, res) => {
  res.json(store.adminOrderSession(req.params.id));
}));

app.post('/api/admin/orders/:id/deliver', adminAuth, wrap((req, res) => {
  const { note } = req.body || {};
  res.json(store.adminDeliverOrder(req.params.id, note, req.admin));
}));

app.get('/api/admin/refunds', adminAuth, wrap((req, res) => {
  const { status } = req.query || {};
  res.json(store.adminListRefunds({ status }));
}));

app.post('/api/admin/orders/:id/refund/approve', adminAuth, wrap(async (req, res) => {
  res.json(await store.adminApproveRefund(req.params.id, req.admin));
}));

app.post('/api/admin/orders/:id/refund/reject', adminAuth, wrap((req, res) => {
  const { reason } = req.body || {};
  res.json(store.adminRejectRefund(req.params.id, reason, req.admin));
}));

app.get('/api/admin/users', adminAuth, wrap((req, res) => {
  const { q } = req.query || {};
  res.json(store.adminListUsers({ q }));
}));

/* ------------------------------- 404 与错误处理 ------------------------------- */
app.use('/api', (req, res) => res.status(404).json({ message: '接口不存在' }));

// 生产环境：托管前端构建产物 + SPA 回退
const indexHtml = path.join(DIST, 'index.html');
if (fs.existsSync(indexHtml)) {
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(indexHtml));
} else {
  app.get('*', (req, res) => {
    res.status(200).type('text/plain; charset=utf-8').send('前端尚未构建：开发模式请访问 Vite 地址（默认 http://localhost:5173），或先执行 npm run build。');
  });
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = Number(err.status) || 500;
  if (status >= 500) console.error('[api] 未处理错误：', err);
  const payload = { message: err.message || '服务器开小差了，请稍后重试' };
  if (err.retryAfter) payload.retryAfter = err.retryAfter;
  res.status(status).json(payload);
});

app.listen(PORT, () => {
  console.log(`[server] AI云充 API 已启动： http://localhost:${PORT}（运行模式：${IS_DEMO ? 'demo 模拟演示' : 'real 真实'}）`);
  if (!IS_DEMO) {
    const status = store.runtimeStatus();
    console.log(`[server] 支付渠道：${status.payMethods.length ? status.payMethods.join(' / ') : '未配置（真实模式下无法在线收款）'}`);
    console.log(`[server] 邮件服务：${status.mailConfigured ? '已配置' : '未配置（真实模式下无法发送验证码）'}`);
    console.log(`[server] 回调基地址：${status.publicBaseUrl}${status.publicBaseUrl.includes('127.0.0.1') || status.publicBaseUrl.includes('localhost') ? '（本地地址，线上部署请设置 PUBLIC_BASE_URL）' : ''}`);
    console.log(`[server] 管理员密码：${status.adminPasswordFromEnv ? '来自环境变量 ADMIN_PASSWORD' : '使用默认密码 root123456（建议通过 ADMIN_PASSWORD 修改）'}`);
    console.log(`[server] Session 加密密钥：${status.sessionSecretFromEnv ? '来自环境变量 APP_SECRET' : '自动生成并保存在数据文件中'}`);
  }
});
