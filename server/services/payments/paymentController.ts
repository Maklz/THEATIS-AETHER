import { TBankProvider } from './tbank';
import { CryptomusProvider } from './cryptomus';
import { PaymentInitParams, PaymentResult } from './types';

const tbank = new TBankProvider();
const cryptomus = new CryptomusProvider();

export const paymentController = {
  async createSubscriptionPayment(params: {
    userId: string;
    userEmail: string;
    planTier: 'ANALYST_PRO' | 'ENTERPRISE' | 'AGENT_PASS';
    gateway: 'TBANK' | 'CRYPTOMUS';
    amount: number;
    currency: 'RUB' | 'USD' | 'USDT' | 'TON';
    returnUrl?: string;
  }): Promise<PaymentResult> {
    const orderId = `sub_${params.planTier.toLowerCase()}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const initParams: PaymentInitParams = {
      orderId,
      amount: params.amount,
      currency: params.currency,
      description: `THEATIS Subscription Pass: ${params.planTier}`,
      userEmail: params.userEmail,
      returnUrl: params.returnUrl
    };

    if (params.gateway === 'TBANK') {
      return await tbank.initPayment(initParams);
    } else {
      return await cryptomus.initPayment(initParams);
    }
  },

  handleWebhook(gateway: 'TBANK' | 'CRYPTOMUS', headers: Record<string, any>, body: any) {
    let isValid = false;
    if (gateway === 'TBANK') {
      isValid = tbank.verifyWebhook(headers, body);
    } else {
      isValid = cryptomus.verifyWebhook(headers, body);
    }

    if (!isValid) {
      console.warn(`[Payment Controller] Invalid signature received from ${gateway} webhook.`);
    }

    return {
      verified: isValid,
      gateway,
      status: 'CONFIRMED',
      timestamp: new Date().toISOString()
    };
  }
};
