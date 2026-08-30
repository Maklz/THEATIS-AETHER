import crypto from 'crypto';
import { PaymentGatewayStrategy, PaymentInitParams, PaymentResult } from './types';
import { proxyManager } from '../proxyManager';

export class CryptomusProvider implements PaymentGatewayStrategy {
  public readonly name = 'CRYPTOMUS';
  private merchantId: string;
  private apiKey: string;
  private apiUrl: string;
  private isDemo: boolean;

  constructor() {
    // No hardcoded fallback credentials: a known default key would let anyone
    // forge the webhook signature. Without real env credentials the gateway
    // runs in demo mode and verifyWebhook() rejects every callback.
    this.merchantId = process.env.CRYPTOMUS_MERCHANT_ID || '';
    this.apiKey = process.env.CRYPTOMUS_API_KEY || '';
    this.apiUrl = process.env.CRYPTOMUS_API_URL || 'https://api.cryptomus.com/v1/';
    this.isDemo = !process.env.CRYPTOMUS_MERCHANT_ID || !process.env.CRYPTOMUS_API_KEY;
  }

  private generateSign(data: Record<string, any>): string {
    const jsonStr = JSON.stringify(data);
    const base64Str = Buffer.from(jsonStr).toString('base64');
    return crypto.createHash('md5').update(base64Str + this.apiKey).digest('hex');
  }

  public async initPayment(params: PaymentInitParams): Promise<PaymentResult> {
    const payload = {
      amount: params.amount.toString(),
      currency: params.currency === 'RUB' ? 'USD' : params.currency, // Crypto default USD
      order_id: params.orderId,
      url_return: params.returnUrl || 'https://theatis.int/cabinet?status=success',
      url_callback: 'https://theatis.int/api/v2/payments/webhook/cryptomus',
      is_payment_multiple: false,
      lifetime: 3600
    };

    const signature = this.generateSign(payload);

    if (this.isDemo) {
      console.warn('[Cryptomus] Running in DEMO mode — no real payment initiated (set CRYPTOMUS_MERCHANT_ID / CRYPTOMUS_API_KEY).');
      return {
        orderId: params.orderId,
        success: false,
        demoMode: true,
        paymentId: `crypto_demo_${Date.now()}`,
        paymentUrl: params.returnUrl || 'https://theatis.int/cabinet?status=demo',
        status: 'FAILED',
        error: 'Крипто-шлюз Cryptomus не настроен (демо-режим). Оплата не проведена.',
        rawResponse: { demo: true }
      };
    }

    try {
      const response = await proxyManager.fetchWithFallback(`${this.apiUrl.replace(/\/$/, '')}/payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'merchant': this.merchantId,
          'sign': signature
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (data && data.result) {
        return {
          orderId: params.orderId,
          success: true,
          paymentId: data.result.uuid,
          paymentUrl: data.result.url,
          status: 'PENDING',
          rawResponse: data
        };
      } else {
        return {
          orderId: params.orderId,
          success: false,
          paymentId: `crypto_${Date.now()}`,
          status: 'FAILED',
          error: (data && (data.message || data.errors)) ? JSON.stringify(data.message || data.errors) : 'Cryptomus отклонил создание платежа.',
          rawResponse: data
        };
      }
    } catch (err: any) {
      console.error('[Cryptomus Payment Init Failed]', err?.message || err);
      return {
        orderId: params.orderId,
        success: false,
        paymentId: `crypto_err_${Date.now()}`,
        status: 'FAILED',
        error: 'Не удалось связаться с крипто-шлюзом Cryptomus. Повторите попытку позже.',
        rawResponse: { error: err?.message || String(err) }
      };
    }
  }

  public verifyWebhook(headers: Record<string, any>, body: any): boolean {
    // In demo / unconfigured mode there are no real payments, so any incoming
    // callback is either a mistake or an attempt to forge premium — reject it.
    if (this.isDemo) return false;
    if (!body || !headers['sign']) return false;
    const bodyCopy = { ...body };
    delete bodyCopy.sign;
    const calculatedSign = this.generateSign(bodyCopy);
    return calculatedSign === headers['sign'];
  }
}
