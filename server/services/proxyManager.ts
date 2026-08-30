import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';

export class AxiosProxyManager {
  private static instance: AxiosProxyManager;
  private proxyList: string[] = [];
  private currentProxyIndex = 0;

  private constructor() {
    const rawProxies = process.env.OUTBOUND_PROXIES || process.env.HTTP_PROXY || '';
    if (rawProxies) {
      this.proxyList = rawProxies.split(',').map(p => p.trim()).filter(Boolean);
    }
  }

  public static getInstance(): AxiosProxyManager {
    if (!AxiosProxyManager.instance) {
      AxiosProxyManager.instance = new AxiosProxyManager();
    }
    return AxiosProxyManager.instance;
  }

  public getNextProxy(): string | null {
    if (this.proxyList.length === 0) return null;
    const proxy = this.proxyList[this.currentProxyIndex];
    this.currentProxyIndex = (this.currentProxyIndex + 1) % this.proxyList.length;
    return proxy;
  }

  public createClient(baseConfig: AxiosRequestConfig = {}): AxiosInstance {
    const proxy = this.getNextProxy();
    const config: AxiosRequestConfig = {
      ...baseConfig,
      timeout: baseConfig.timeout || 15000,
      headers: {
        'User-Agent': 'Theatis-OSINT-Engine/2.0 (+https://theatis.int)',
        ...baseConfig.headers,
      }
    };

    if (proxy) {
      const agent = new HttpsProxyAgent(proxy);
      config.httpAgent = agent;
      config.httpsAgent = agent;
    }

    return axios.create(config);
  }

  public async fetchWithFallback(url: string, options: RequestInit = {}): Promise<Response> {
    const proxy = this.getNextProxy();
    const headers: Record<string, string> = {
      'User-Agent': 'Theatis-OSINT-Engine/2.0 (+https://theatis.int)',
      ...(options.headers as Record<string, string> || {}),
    };

    if (proxy) {
      try {
        const agent = new HttpsProxyAgent(proxy);
        // @ts-ignore
        options.agent = agent;
        return await fetch(url, { ...options, headers });
      } catch (err) {
        delete (options as any).agent;
        return await fetch(url, { ...options, headers });
      }
    }

    return await fetch(url, { ...options, headers });
  }
}

export const proxyManager = AxiosProxyManager.getInstance();
