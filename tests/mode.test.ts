import crypto from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const privPem = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const pubPem = rsa.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const API_V3_KEY = '0123456789abcdef0123456789abcdef';

process.env.ALIPAY_APP_ID = '2021000000000001';
process.env.ALIPAY_PRIVATE_KEY = privPem;
process.env.ALIPAY_PUBLIC_KEY = pubPem;
process.env.ALIPAY_GATEWAY = 'http://127.0.0.1:9/gateway.do';
process.env.WECHAT_APP_ID = 'wx-test-app';
process.env.WECHAT_MCH_ID = '1900000001';
process.env.WECHAT_API_V3_KEY = API_V3_KEY;
process.env.WECHAT_PRIVATE_KEY = privPem;
process.env.WECHAT_SERIAL_NO = 'TESTSERIAL';
process.env.WECHAT_PLATFORM_CERT = pubPem;
process.env.CHATGPT_API_BASE = 'http://127.0.0.1:9';

let secret: typeof import('../server/secret.mjs');
let payments: typeof import('../server/payments.mjs');
let chatgpt: typeof import('../server/chatgpt.mjs');

beforeAll(async () => {
  secret = await import('../server/secret.mjs');
  payments = await import('../server/payments.mjs');
  chatgpt = await import('../server/chatgpt.mjs');
});

function encryptWechatResource(plain: string, key: string, nonce: string, aad: string) {
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(key, 'utf8'), Buffer.from(nonce, 'utf8'));
  if (aad) cipher.setAAD(Buffer.from(aad, 'utf8'));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([data, tag]).toString('base64');
}

describe('secret 加解密', () => {
  it('可以加密并解密文本', () => {
    const payload = secret.encryptText('{"accessToken":"abc"}', 'site-secret');
    expect(payload.data).not.toContain('accessToken');
    expect(secret.decryptText(payload, 'site-secret')).toBe('{"accessToken":"abc"}');
  });

  it('密钥错误或密文不完整时抛错', () => {
    const payload = secret.encryptText('hello', 'site-secret');
    expect(() => secret.decryptText(payload, 'other-secret')).toThrow();
    expect(() => secret.decryptText({ iv: '', tag: '', data: '' }, 'site-secret')).toThrow();
  });
});

describe('支付宝 RSA2 签名与验签', () => {
  it('签名串剔除 sign、sign_type 与空值并按名称排序', () => {
    const content = payments.alipaySignContent({
      b: '2', a: '1', sign: 'x', sign_type: 'RSA2', empty: '', none: undefined, nil: null,
    });
    expect(content).toBe('a=1&b=2');
  });

  it('请求参数加签后可验签，篡改后验签失败', () => {
    const params: Record<string, string> = { app_id: '2021000000000001', method: 'alipay.trade.precreate', biz_content: '{"a":1}' };
    params.sign = payments.signAlipayParams(params, privPem);
    expect(payments.verifyAlipaySign(params, pubPem)).toBe(true);
    expect(payments.verifyAlipaySign({ ...params, app_id: 'other' }, pubPem)).toBe(false);
    expect(payments.verifyAlipaySign({ ...params, sign: '' }, pubPem)).toBe(false);
  });

  it('可以提取响应节点原文并验证网关签名', () => {
    const node = '{"code":"10000","msg":"Success","qr_code":"https://qr.alipay.com/bax{test}"}';
    const raw = `{"alipay_trade_precreate_response":${node},"sign":"ignored"}`;
    expect(payments.extractAlipayNode(raw, 'alipay_trade_precreate_response')).toBe(node);
    const sign = crypto.sign('RSA-SHA256', Buffer.from(node, 'utf8'), rsa.privateKey).toString('base64');
    expect(payments.verifyAlipayResponse(raw, 'alipay_trade_precreate_response', sign, pubPem)).toBe(true);
    expect(payments.verifyAlipayResponse(raw.replace('10000', '40004'), 'alipay_trade_precreate_response', sign, pubPem)).toBe(false);
    expect(payments.extractAlipayNode('{"a":1}', 'missing')).toBeNull();
  });

  it('校验异步通知参数', () => {
    const params: Record<string, string> = {
      app_id: '2021000000000001',
      out_trade_no: 'ORD202612170001',
      trade_no: '2026121722001400001',
      total_amount: '128.00',
      trade_status: 'TRADE_SUCCESS',
      sign_type: 'RSA2',
    };
    params.sign = payments.signAlipayParams(params, privPem);
    const result = payments.verifyAlipayNotify(params);
    expect(result).toMatchObject({
      outTradeNo: 'ORD202612170001',
      tradeNo: '2026121722001400001',
      amount: 128,
      success: true,
      tradeStatus: 'TRADE_SUCCESS',
    });
    expect(payments.verifyAlipayNotify({ ...params, total_amount: '0.01' })).toBeNull();
    expect(payments.verifyAlipayNotify({ ...params, app_id: 'other' })).toBeNull();
    expect(payments.verifyAlipayNotify({ ...params, sign: undefined as unknown as string })).toBeNull();
  });
});

describe('微信支付 API v3', () => {
  it('生成合法的请求签名头', () => {
    const cfg = { mchId: '1900000001', privateKey: privPem, serialNo: 'TESTSERIAL', _nonce: 'nonce123' };
    const now = 1_797_000_000_000;
    const body = '{"a":1}';
    const header = payments.buildWechatAuthorization('POST', '/v3/pay/transactions/native', body, cfg as never, now);
    expect(header.startsWith('WECHATPAY2-SHA256-RSA2048 ')).toBe(true);
    expect(header).toContain('mchid="1900000001"');
    expect(header).toContain('nonce_str="nonce123"');
    expect(header).toContain('serial_no="TESTSERIAL"');
    const signature = /signature="([^"]+)"/.exec(header)?.[1] || '';
    const ts = String(Math.floor(now / 1000));
    const message = `POST\n/v3/pay/transactions/native\n${ts}\nnonce123\n${body}\n`;
    expect(crypto.verify('RSA-SHA256', Buffer.from(message, 'utf8'), rsa.publicKey, Buffer.from(signature, 'base64'))).toBe(true);
  });

  it('可以解密回调资源密文', () => {
    const plain = '{"out_trade_no":"ORD1"}';
    const nonce = 'abcdefghijkl';
    const aad = 'transaction';
    const ciphertext = encryptWechatResource(plain, API_V3_KEY, nonce, aad);
    expect(payments.decryptWechatResource({ ciphertext, nonce, associated_data: aad }, API_V3_KEY)).toBe(plain);
    expect(() => payments.decryptWechatResource({ ciphertext, nonce, associated_data: aad }, 'short')).toThrow();
  });

  it('可以验证回调签名并解析支付成功通知', async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const nonce = 'cbnonce';
    const resourcePlain = JSON.stringify({
      out_trade_no: 'ORD202612170002',
      transaction_id: '4200001234567890',
      trade_state: 'SUCCESS',
      amount: { total: 12800, payer_total: 12800, currency: 'CNY' },
    });
    const body = JSON.stringify({
      id: 'evt-1',
      event_type: 'TRANSACTION.SUCCESS',
      resource: {
        algorithm: 'AEAD_AES_256_GCM',
        ciphertext: encryptWechatResource(resourcePlain, API_V3_KEY, 'resourcenonce', 'transaction'),
        nonce: 'resourcenonce',
        associated_data: 'transaction',
      },
    });
    const sign = crypto.sign('RSA-SHA256', Buffer.from(`${ts}\n${nonce}\n${body}\n`, 'utf8'), rsa.privateKey).toString('base64');
    const headers = {
      'wechatpay-timestamp': ts,
      'wechatpay-nonce': nonce,
      'wechatpay-signature': sign,
      'wechatpay-serial': 'TESTSERIAL',
    };
    payments.resetPaymentCaches();
    const result = await payments.parseWechatNotify(headers, body);
    expect(result).toMatchObject({
      outTradeNo: 'ORD202612170002',
      tradeNo: '4200001234567890',
      amount: 128,
      success: true,
    });
    await expect(payments.parseWechatNotify(headers, `${body} `)).rejects.toMatchObject({ status: 401 });
    await expect(payments.parseWechatNotify({ ...headers, 'wechatpay-nonce': '' }, body)).rejects.toMatchObject({ status: 401 });

    const ignoredBody = JSON.stringify({ event_type: 'REFUND.SUCCESS' });
    const ignoredSign = crypto.sign('RSA-SHA256', Buffer.from(`${ts}\n${nonce}\n${ignoredBody}\n`, 'utf8'), rsa.privateKey).toString('base64');
    const ignored = await payments.parseWechatNotify({ ...headers, 'wechatpay-signature': ignoredSign }, ignoredBody);
    expect(ignored).toMatchObject({ ignored: true, eventType: 'REFUND.SUCCESS' });
  });
});

describe('ChatGPT 会话核验与订阅解析', () => {
  const session = JSON.stringify({ user: { email: 'User@Example.com' }, accessToken: 'tok_123' });

  it('核验 Session 并返回规范化邮箱', async () => {
    const fakeFetch = (async () => new Response(JSON.stringify({ email: 'User@Example.com' }), { status: 200 })) as typeof fetch;
    await expect(chatgpt.verifyChatGptSession(session, fakeFetch)).resolves.toEqual({
      email: 'user@example.com',
      accessToken: 'tok_123',
    });
  });

  it('Session 缺 accessToken 或已失效时返回 422', async () => {
    await expect(chatgpt.verifyChatGptSession(JSON.stringify({ email: 'a@b.com' }))).rejects.toMatchObject({ status: 422 });
    const unauthorized = (async () => new Response('', { status: 401 })) as typeof fetch;
    await expect(chatgpt.verifyChatGptSession(session, unauthorized)).rejects.toMatchObject({ status: 422 });
    const broken = (async () => { throw new Error('network down'); }) as typeof fetch;
    await expect(chatgpt.verifyChatGptSession(session, broken)).rejects.toMatchObject({ status: 502 });
  });

  it('从订阅数据中解析当前套餐与剩余天数', () => {
    const now = Date.parse('2026-12-17T00:00:00Z');
    const payload = {
      accounts: {
        default: {
          entitlement: { subscription_plan: 'chatgptplusplan', expires_at: '2027-01-01T00:00:00Z', has_active_subscription: true },
          last: { subscription_plan: 'free', expires_at: '2027-06-01T00:00:00Z', has_active_subscription: false },
        },
      },
    };
    const info = chatgpt.parseSubscriptionInfo(payload, now);
    expect(info.currentPlan).toBe('ChatGPT Plus');
    expect(info.remainingDays).toBe(15);
    expect(info.expiresAt).toBe(Date.parse('2027-01-01T00:00:00Z'));
  });

  it('多个有效订阅时取到期最晚的一项，无有效订阅时返回 409', () => {
    const now = Date.parse('2026-12-17T00:00:00Z');
    const pick = chatgpt.parseSubscriptionInfo({
      list: [
        { plan_type: 'plus', active_until: Math.floor(Date.parse('2026-12-25T00:00:00Z') / 1000) },
        { plan_type: 'pro', expires_at: Math.floor(Date.parse('2027-01-16T00:00:00Z') / 1000) },
      ],
    }, now);
    expect(pick.currentPlan).toBe('ChatGPT Pro');
    expect(pick.remainingDays).toBe(30);
    expect(() => chatgpt.parseSubscriptionInfo({
      x: { subscription_plan: 'plus', expires_at: '2026-01-01T00:00:00Z' },
    }, now)).toThrow(/Plus/);
  });
});
