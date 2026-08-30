import crypto from 'crypto';
import { PaymentGatewayStrategy, PaymentInitParams, PaymentResult } from './types';
import { proxyManager } from '../proxyManager';

export class TBankProvider implements PaymentGatewayStrategy {
  public readonly name = 'TBANK';
  private terminalKey: string;
  private secretKey: string;
  private apiUrl: string;
  private isDemo: boolean;

  constructor() {
    // No hardcoded fallback credentials: a known default secret would let anyone
    // forge the webhook Token. Without real env credentials the gateway runs in
    // demo mode and verifyWebhook() rejects every callback.
    this.terminalKey = process.env.TBANK_TERMINAL_KEY || '';
    this.secretKey = process.env.TBANK_SECRET_KEY || '';
    this.apiUrl = process.env.TBANK_API_URL || 'https://securepay.tinkoff.ru/v2/';
    // Demo mode when real credentials are not configured.
    this.isDemo = !process.env.TBANK_TERMINAL_KEY || !process.env.TBANK_SECRET_KEY;
  }

  // Generates HMAC-SHA256 token according to T-Bank Acquiring documentation
  private generateToken(params: Record<string, any>): string {
    const payload: Record<string, any> = { ...params, Password: this.secretKey };
    delete payload.Token;
    delete payload.DATA;
    delete payload.Receipt;

    const sortedKeys = Object.keys(payload).sort();
    const concatenatedValues = sortedKeys.map(key => payload[key]).join('');

    return crypto.createHash('sha256').update(concatenatedValues).digest('hex');
  }

  public async initPayment(params: PaymentInitParams): Promise<PaymentResult> {
    const amountInKopecks = Math.round(params.amount * 100);
    const requestBody: Record<string, any> = {
      TerminalKey: this.terminalKey,
      Amount: amountInKopecks,
      OrderId: params.orderId,
      Description: params.description,
      CustomerKey: params.userEmail,
    };

    if (params.returnUrl) {
      requestBody.SuccessURL = params.returnUrl;
      requestBody.FailURL = params.returnUrl;
    }

    requestBody.Token = this.generateToken(requestBody);

    // Without real credentials we cannot process a real payment. Return an explicit demo result
    // (never a fake "success" that would let a real deployment bypass billing).
    if (this.isDemo) {
      console.warn('[TBank] Running in DEMO mode — no real payment initiated (set TBANK_TERMINAL_KEY / TBANK_SECRET_KEY).');
      return {
        orderId: params.orderId,
        success: false,
        demoMode: true,
        paymentId: `tb_demo_${Date.now()}`,
        paymentUrl: params.returnUrl || 'https://theatis.int/cabinet?status=demo',
        status: 'FAILED',
        error: 'Платёжный шлюз T-Bank не настроен (демо-режим). Оплата не проведена.',
        rawResponse: { demo: true }
      };
    }

    try {
      const response = await proxyManager.fetchWithFallback(`${this.apiUrl.replace(/\/$/, '')}/Init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      const data = await response.json();

      if (data && data.Success) {
        return {
          orderId: params.orderId,
          success: true,
          paymentId: data.PaymentId,
          paymentUrl: data.PaymentURL,
          status: 'PENDING',
          rawResponse: data
        };
      } else {
        console.warn('[TBank Init Error]', data);
        return {
          orderId: params.orderId,
          success: false,
          paymentId: `tb_${Date.now()}`,
          status: 'FAILED',
          error: (data && (data.Message || data.Details)) || 'T-Bank отклонил инициализацию платежа.',
          rawResponse: data
        };
      }
    } catch (err: any) {
      console.error('[TBank Payment Init Failed]', err?.message || err);
      return {
        orderId: params.orderId,
        success: false,
        paymentId: `tb_err_${Date.now()}`,
        status: 'FAILED',
        error: 'Не удалось связаться с платёжным шлюзом T-Bank. Повторите попытку позже.',
        rawResponse: { error: err?.message || String(err) }
      };
    }
  }

  public verifyWebhook(headers: Record<string, any>, body: any): boolean {
    // In demo / unconfigured mode there are no real payments, so any incoming
    // callback is either a mistake or an attempt to forge premium — reject it.
    if (this.isDemo) return false;
    if (!body || !body.Token) return false;
    const expectedToken = this.generateToken(body);
    return expectedToken === body.Token;
  }
}
