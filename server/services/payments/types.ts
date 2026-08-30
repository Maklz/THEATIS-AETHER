export interface PaymentInitParams {
  orderId: string;
  amount: number; // in minor units or fiat currency
  currency: 'RUB' | 'USD' | 'USDT' | 'TON';
  description: string;
  userEmail: string;
  returnUrl?: string;
}

export interface PaymentResult {
  success: boolean;
  /** The orderId this payment was initiated with — echoed back so the caller can track
      which pending order a later webhook confirmation belongs to. */
  orderId: string;
  paymentId: string;
  paymentUrl?: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
  /** True when running without real gateway credentials (preview/dev). Never trust for real billing. */
  demoMode?: boolean;
  /** Human-readable error message when success === false. */
  error?: string;
  rawResponse?: any;
}

export interface PaymentGatewayStrategy {
  readonly name: string;
  initPayment(params: PaymentInitParams): Promise<PaymentResult>;
  verifyWebhook(headers: Record<string, any>, body: any): boolean;
}
