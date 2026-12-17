// 真实支付网关接入：支付宝当面付（alipay.trade.precreate）+ 微信支付 Native（API v3）
// 仅依赖 Node 内置 crypto 与 fetch；网关地址/API 基地址可通过环境变量覆盖，便于本地联调与自动化测试。
import crypto from 'node:crypto';
import { SERVER_CONFIG } from './config.mjs';

const httpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

/* ------------------------------ 密钥工具 ------------------------------ */

function wrapPem(base64, label) {
  const body = String(base64).replace(/\s+/g, '').match(/.{1,64}/g)?.join('\n') || '';
  return `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
}

function normalizePem(raw) {
  return String(raw || '').trim().replace(/\\n/g, '\n');
}

export function loadPrivateKey(raw) {
  const text = normalizePem(raw);
  if (!text) throw httpError(503, '支付私钥未配置');
  const candidates = [];
  if (text.includes('-----BEGIN')) candidates.push(text);
  candidates.push(wrapPem(text, 'PRIVATE KEY'));
  candidates.push(wrapPem(text, 'RSA PRIVATE KEY'));
  for (const pem of candidates) {
    try {
      return crypto.createPrivateKey(pem);
    } catch {
      /* 尝试下一种格式 */
    }
  }
  throw httpError(503, '支付私钥格式无效，请检查配置（需为 PKCS8/PKCS1 PEM 或 base64）');
}

export function loadPublicKey(raw) {
  const text = normalizePem(raw);
  if (!text) throw httpError(503, '支付公钥未配置');
  if (text.includes('-----BEGIN CERTIFICATE-----')) {
    return new crypto.X509Certificate(text).publicKey;
  }
  const candidates = [];
  if (text.includes('-----BEGIN')) candidates.push(text);
  candidates.push(wrapPem(text, 'PUBLIC KEY'));
  candidates.push(wrapPem(text, 'RSA PUBLIC KEY'));
  for (const pem of candidates) {
    try {
      return crypto.createPublicKey(pem);
    } catch {
      /* 尝试下一种格式 */
    }
  }
  throw httpError(503, '支付公钥格式无效，请检查配置');
}

const toCents = amount => Math.round(Number(amount) * 100);

/* ------------------------------ 支付宝 ------------------------------ */

export function isAlipayConfigured() {
  const cfg = SERVER_CONFIG.alipay;
  return Boolean(cfg.appId && cfg.privateKey && cfg.publicKey);
}

/** 支付宝 v2 签名串：剔除 sign、sign_type 与空值，按参数名 ASCII 升序拼接 */
export function alipaySignContent(params) {
  return Object.keys(params)
    .filter(key => key !== 'sign' && key !== 'sign_type')
    .filter(key => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .sort()
    .map(key => `${key}=${params[key]}`)
    .join('&');
}

export function signAlipayParams(params, privateKey) {
  const key = privateKey && typeof privateKey === 'object' && privateKey.type === 'private'
    ? privateKey
    : loadPrivateKey(privateKey);
  return crypto.sign('RSA-SHA256', Buffer.from(alipaySignContent(params), 'utf8'), key).toString('base64');
}

export function verifyAlipaySign(params, publicKey) {
  if (!params || typeof params.sign !== 'string' || !params.sign) return false;
  let key;
  try {
    key = publicKey && typeof publicKey === 'object' && publicKey.type === 'public' ? publicKey : loadPublicKey(publicKey);
  } catch {
    return false;
  }
  try {
    return crypto.verify(
      'RSA-SHA256',
      Buffer.from(alipaySignContent(params), 'utf8'),
      key,
      Buffer.from(params.sign, 'base64'),
    );
  } catch {
    return false;
  }
}

function beijingTimestamp(now = Date.now()) {
  return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

/** 从支付宝同步响应原文中提取指定节点的原始 JSON 文本（用于验签） */
export function extractAlipayNode(raw, nodeName) {
  const marker = `"${nodeName}"`;
  const keyIndex = raw.indexOf(marker);
  if (keyIndex < 0) return null;
  let index = raw.indexOf(':', keyIndex + marker.length);
  if (index < 0) return null;
  index += 1;
  while (index < raw.length && /\s/.test(raw[index])) index += 1;
  if (raw[index] !== '{') return null;
  const start = index;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (; index < raw.length; index += 1) {
    const ch = raw[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return raw.slice(start, index + 1);
    }
  }
  return null;
}

export function verifyAlipayResponse(rawResponse, nodeName, sign, publicKey) {
  const content = extractAlipayNode(rawResponse, nodeName);
  if (!content || !sign) return false;
  let key;
  try {
    key = publicKey && typeof publicKey === 'object' && publicKey.type === 'public' ? publicKey : loadPublicKey(publicKey);
  } catch {
    return false;
  }
  try {
    return crypto.verify('RSA-SHA256', Buffer.from(content, 'utf8'), key, Buffer.from(sign, 'base64'));
  } catch {
    return false;
  }
}

async function alipayRequest(method, bizContent, extra = {}, { tolerate = [] } = {}) {
  const cfg = SERVER_CONFIG.alipay;
  if (!isAlipayConfigured()) {
    throw httpError(503, '支付宝收款尚未配置，请联系站点管理员（ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY）');
  }
  const params = {
    app_id: cfg.appId,
    method,
    format: 'JSON',
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp: beijingTimestamp(),
    version: '1.0',
    biz_content: JSON.stringify(bizContent),
    ...extra,
  };
  params.sign = signAlipayParams(params, cfg.privateKey);
  let res;
  try {
    res = await fetch(cfg.gateway, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    throw httpError(502, `无法连接支付宝网关：${error.message || '网络异常'}`);
  }
  const raw = await res.text();
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw httpError(502, `支付宝网关返回异常（HTTP ${res.status}）`);
  }
  const nodeName = `${method.replace(/\./g, '_')}_response`;
  const node = json[nodeName] || json.error_response;
  if (!node) throw httpError(502, '支付宝网关返回数据缺少业务节点');
  if (json.sign && !verifyAlipayResponse(raw, nodeName, json.sign, cfg.publicKey)) {
    throw httpError(502, '支付宝网关响应验签失败');
  }
  if (node.code !== '10000' && !tolerate.includes(node.sub_code)) {
    throw httpError(502, node.sub_msg || node.msg || '支付宝请求失败');
  }
  return node;
}

export async function createAlipayPayment({ outTradeNo, amount, subject, notifyUrl, expiresAt }) {
  const biz = {
    out_trade_no: outTradeNo,
    total_amount: Number(amount).toFixed(2),
    subject: String(subject || '订单支付').slice(0, 256),
  };
  if (expiresAt) {
    biz.time_expire = beijingTimestamp(expiresAt);
  }
  const node = await alipayRequest('alipay.trade.precreate', biz, { notify_url: notifyUrl });
  if (!node.qr_code) throw httpError(502, '支付宝未返回收款二维码');
  return { codeContent: node.qr_code, outTradeNo };
}

export async function queryAlipayPayment(outTradeNo) {
  const node = await alipayRequest('alipay.trade.query', { out_trade_no: outTradeNo }, {}, {
    tolerate: ['ACQ.TRADE_NOT_EXIST'],
  });
  if (node.code !== '10000') {
    if (node.sub_code === 'ACQ.TRADE_NOT_EXIST') return { paid: false };
    throw httpError(502, node.sub_msg || node.msg || '支付宝订单查询失败');
  }
  const paid = node.trade_status === 'TRADE_SUCCESS' || node.trade_status === 'TRADE_FINISHED';
  return {
    paid,
    tradeNo: node.trade_no || '',
    amount: node.total_amount != null ? Number(node.total_amount) : undefined,
  };
}

export async function refundAlipayPayment({ outTradeNo, refundNo, amount, reason }) {
  const biz = {
    out_trade_no: outTradeNo,
    refund_amount: Number(amount).toFixed(2),
    out_request_no: refundNo,
  };
  if (reason) biz.refund_reason = String(reason).slice(0, 256);
  const node = await alipayRequest('alipay.trade.refund', biz);
  if (node.fund_change === 'Y' || node.code === '10000') {
    return { refundId: node.trade_no || refundNo };
  }
  throw httpError(502, '支付宝退款失败');
}

export async function closeAlipayPayment(outTradeNo) {
  await alipayRequest('alipay.trade.close', { out_trade_no: outTradeNo }, {}, {
    tolerate: ['ACQ.TRADE_NOT_EXIST'],
  });
}

export function verifyAlipayNotify(params) {
  const cfg = SERVER_CONFIG.alipay;
  if (!params || typeof params !== 'object') return null;
  if (!isAlipayConfigured()) return null;
  if (!verifyAlipaySign(params, cfg.publicKey)) return null;
  if (params.app_id && params.app_id !== cfg.appId) return null;
  if (!params.out_trade_no) return null;
  return {
    outTradeNo: params.out_trade_no,
    tradeNo: params.trade_no || '',
    amount: params.total_amount != null ? Number(params.total_amount) : undefined,
    success: params.trade_status === 'TRADE_SUCCESS' || params.trade_status === 'TRADE_FINISHED',
    tradeStatus: params.trade_status || '',
  };
}

/* ------------------------------ 微信支付 v3 ------------------------------ */

export function isWechatConfigured() {
  const cfg = SERVER_CONFIG.wechat;
  return Boolean(cfg.appId && cfg.mchId && cfg.apiV3Key && cfg.privateKey && cfg.serialNo);
}

export function buildWechatAuthorization(method, urlPath, body = '', cfg = SERVER_CONFIG.wechat, now = Date.now()) {
  const timestamp = String(Math.floor(now / 1000));
  const nonce = cfg._nonce || crypto.randomBytes(16).toString('hex');
  const message = `${String(method).toUpperCase()}\n${urlPath}\n${timestamp}\n${nonce}\n${body}\n`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(message, 'utf8'), loadPrivateKey(cfg.privateKey)).toString('base64');
  return `WECHATPAY2-SHA256-RSA2048 mchid="${cfg.mchId}",nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${cfg.serialNo}"`;
}

export function verifyWechatSignature({ timestamp, nonce, signature, body, platformCert }) {
  if (!timestamp || !nonce || !signature || !platformCert) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(Number(timestamp)) || Math.abs(nowSec - Number(timestamp)) > 300) return false;
  const message = `${timestamp}\n${nonce}\n${body}\n`;
  let key;
  try {
    key = platformCert && typeof platformCert === 'object' && platformCert.type === 'public'
      ? platformCert
      : loadPublicKey(platformCert);
  } catch {
    return false;
  }
  try {
    return crypto.verify('RSA-SHA256', Buffer.from(message, 'utf8'), key, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

/** 解密微信支付回调/证书中的 AES-256-GCM 资源密文 */
export function decryptWechatResource({ ciphertext, nonce, associated_data: associatedData }, apiV3Key) {
  const key = Buffer.from(String(apiV3Key || ''), 'utf8');
  if (key.length !== 32) throw new Error('微信支付 APIv3 密钥长度必须为 32 字节');
  const raw = Buffer.from(String(ciphertext || ''), 'base64');
  if (raw.length <= 16) throw new Error('微信支付密文长度无效');
  const authTag = raw.subarray(raw.length - 16);
  const data = raw.subarray(0, raw.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(String(nonce || ''), 'utf8'));
  decipher.setAuthTag(authTag);
  if (associatedData) decipher.setAAD(Buffer.from(String(associatedData), 'utf8'));
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

const platformCertCache = new Map();
let platformCertFetchedAt = 0;

export function resetPaymentCaches() {
  platformCertCache.clear();
  platformCertFetchedAt = 0;
}

async function getWechatPlatformCert(serial) {
  const cfg = SERVER_CONFIG.wechat;
  if (cfg.platformCert) {
    const text = normalizePem(cfg.platformCert);
    if (text.includes('-----BEGIN CERTIFICATE-----')) {
      const blocks = text.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) || [];
      for (const block of blocks) {
        try {
          const cert = new crypto.X509Certificate(block);
          platformCertCache.set(String(cert.serialNumber).toUpperCase(), cert.publicKey);
        } catch {
          /* 跳过无法解析的证书 */
        }
      }
      if (!serial && blocks.length === 1) return new crypto.X509Certificate(blocks[0]).publicKey;
    } else {
      return loadPublicKey(text);
    }
  }
  const wanted = String(serial || '').toUpperCase();
  if (platformCertCache.has(wanted)) return platformCertCache.get(wanted);
  if (platformCertCache.size && !serial) return [...platformCertCache.values()][0];
  if (Date.now() - platformCertFetchedAt < 10 * 60 * 1000 && platformCertCache.size) {
    throw httpError(502, '未找到匹配的微信支付平台证书');
  }
  let res;
  try {
    res = await fetch(`${cfg.apiBase}/v3/certificates`, {
      headers: {
        Accept: 'application/json',
        Authorization: buildWechatAuthorization('GET', '/v3/certificates', ''),
        'User-Agent': 'aiyunchong-server/1.0',
      },
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    throw httpError(502, `无法获取微信支付平台证书：${error.message || '网络异常'}`);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(json?.data)) {
    throw httpError(502, json?.message || `获取微信支付平台证书失败（${res.status}）`);
  }
  platformCertFetchedAt = Date.now();
  for (const item of json.data) {
    try {
      const enc = item.encrypt_certificate;
      const pem = decryptWechatResource(enc, cfg.apiV3Key);
      const cert = new crypto.X509Certificate(pem);
      platformCertCache.set(String(cert.serialNumber).toUpperCase(), cert.publicKey);
    } catch {
      /* 单个证书解密失败时跳过 */
    }
  }
  if (platformCertCache.has(wanted)) return platformCertCache.get(wanted);
  if (!serial && platformCertCache.size) return [...platformCertCache.values()][0];
  throw httpError(502, '未找到匹配的微信支付平台证书');
}

export function verifyWechatNotifyHeaders(headers, rawBody) {
  const timestamp = headers['wechatpay-timestamp'];
  const nonce = headers['wechatpay-nonce'];
  const signature = headers['wechatpay-signature'];
  const serial = headers['wechatpay-serial'];
  if (!timestamp || !nonce || !signature || !serial) throw httpError(401, '缺少微信支付签名头');
  return { timestamp, nonce, signature, serial };
}

export async function parseWechatNotify(headers, rawBody, { now = Date.now() } = {}) {
  const cfg = SERVER_CONFIG.wechat;
  if (!isWechatConfigured()) throw httpError(503, '微信支付收款尚未配置');
  const { timestamp, nonce, signature, serial } = verifyWechatNotifyHeaders(headers, rawBody);
  const platformCert = await getWechatPlatformCert(serial);
  const ok = verifyWechatSignature({ timestamp, nonce, signature, body: rawBody, platformCert });
  if (!ok) throw httpError(401, '微信支付回调验签失败');
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw httpError(400, '微信支付回调报文格式错误');
  }
  if (payload.event_type !== 'TRANSACTION.SUCCESS') {
    return { ignored: true, eventType: payload.event_type || '' };
  }
  let resource;
  try {
    resource = JSON.parse(decryptWechatResource(payload.resource || {}, cfg.apiV3Key));
  } catch (error) {
    throw httpError(400, `微信支付回调解密失败：${error.message}`);
  }
  if (resource.trade_state !== 'SUCCESS') return { ignored: true, eventType: payload.event_type, tradeState: resource.trade_state };
  const amount = resource.amount?.total != null ? Number(resource.amount.total) / 100 : undefined;
  return {
    outTradeNo: resource.out_trade_no,
    tradeNo: resource.transaction_id || '',
    amount,
    success: true,
    eventType: payload.event_type,
  };
}

async function wechatRequest(method, urlPath, bodyObj, { tolerateStatus = [] } = {}) {
  const cfg = SERVER_CONFIG.wechat;
  if (!isWechatConfigured()) {
    throw httpError(503, '微信支付收款尚未配置，请联系站点管理员（WECHAT_APP_ID / WECHAT_MCH_ID / WECHAT_API_V3_KEY / WECHAT_PRIVATE_KEY / WECHAT_SERIAL_NO）');
  }
  const body = bodyObj === undefined ? '' : JSON.stringify(bodyObj);
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': 'aiyunchong-server/1.0',
    Authorization: buildWechatAuthorization(method, urlPath, body, cfg),
  };
  let res;
  try {
    res = await fetch(cfg.apiBase + urlPath, {
      method,
      headers,
      body: body || undefined,
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    throw httpError(502, `无法连接微信支付网关：${error.message || '网络异常'}`);
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      /* 允许非 JSON 响应 */
    }
  }
  if (!res.ok && !tolerateStatus.includes(res.status)) {
    throw httpError(502, data?.message || `微信支付请求失败（HTTP ${res.status}）`);
  }
  return { status: res.status, data };
}

export async function createWechatPayment({ outTradeNo, amount, subject, notifyUrl, expiresAt }) {
  const cfg = SERVER_CONFIG.wechat;
  const body = {
    appid: cfg.appId,
    mchid: cfg.mchId,
    description: String(subject || '订单支付').slice(0, 127),
    out_trade_no: outTradeNo,
    notify_url: notifyUrl,
    amount: { total: toCents(amount), currency: 'CNY' },
  };
  if (expiresAt) body.time_expire = new Date(expiresAt).toISOString().replace(/\.\d{3}Z$/, '+00:00');
  const { data } = await wechatRequest('POST', '/v3/pay/transactions/native', body);
  if (!data?.code_url) throw httpError(502, '微信支付未返回收款二维码');
  return { codeContent: data.code_url, outTradeNo };
}

export async function queryWechatPayment(outTradeNo) {
  const cfg = SERVER_CONFIG.wechat;
  const urlPath = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(outTradeNo)}?mchid=${encodeURIComponent(cfg.mchId)}`;
  const { status, data } = await wechatRequest('GET', urlPath, undefined, { tolerateStatus: [404] });
  if (status === 404 || !data) return { paid: false };
  const paid = data.trade_state === 'SUCCESS';
  return {
    paid,
    tradeNo: data.transaction_id || '',
    amount: data.amount?.total != null ? Number(data.amount.total) / 100 : undefined,
  };
}

export async function refundWechatPayment({ outTradeNo, refundNo, amount, total, reason }) {
  const body = {
    out_trade_no: outTradeNo,
    out_refund_no: refundNo,
    amount: { refund: toCents(amount), total: toCents(total ?? amount), currency: 'CNY' },
  };
  if (reason) body.reason = String(reason).slice(0, 80);
  const { data } = await wechatRequest('POST', '/v3/refund/domestic/refunds', body);
  return { refundId: data?.refund_id || refundNo, status: data?.status || '' };
}

export async function closeWechatPayment(outTradeNo) {
  await wechatRequest(
    'POST',
    `/v3/pay/transactions/out-trade-no/${encodeURIComponent(outTradeNo)}/close`,
    { mchid: SERVER_CONFIG.wechat.mchId },
    { tolerateStatus: [204, 400, 404] },
  );
}

/* ------------------------------ 统一接口 ------------------------------ */

const METHODS = ['alipay', 'wechat'];

export function isMethodConfigured(method) {
  if (method === 'alipay') return isAlipayConfigured();
  if (method === 'wechat') return isWechatConfigured();
  return false;
}

export function availableMethods() {
  return METHODS.filter(isMethodConfigured);
}

export async function createPayment(method, payload) {
  if (method === 'alipay') return createAlipayPayment(payload);
  if (method === 'wechat') return createWechatPayment(payload);
  throw httpError(400, '不支持的支付方式');
}

export async function queryPayment(method, outTradeNo) {
  if (method === 'alipay') return queryAlipayPayment(outTradeNo);
  if (method === 'wechat') return queryWechatPayment(outTradeNo);
  return { paid: false };
}

export async function refundPayment(method, payload) {
  if (method === 'alipay') return refundAlipayPayment(payload);
  if (method === 'wechat') return refundWechatPayment(payload);
  throw httpError(400, '不支持的支付方式');
}

export async function closePayment(method, outTradeNo) {
  try {
    if (method === 'alipay') await closeAlipayPayment(outTradeNo);
    else if (method === 'wechat') await closeWechatPayment(outTradeNo);
  } catch (error) {
    console.warn(`[pay] 关闭未支付订单失败（${method}/${outTradeNo}）：${error.message}`);
  }
}
