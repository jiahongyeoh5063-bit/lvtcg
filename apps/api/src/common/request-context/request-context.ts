import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextData {
  requestId: string;
  ip: string | undefined;
  userAgent: string | undefined;
}

const storage = new AsyncLocalStorage<RequestContextData>();

/**
 * 请求上下文：一个请求范围内的任何代码（包括深层的 service），都能拿到 requestId、IP、User-Agent，
 * 不需要一层层往下传参数。第三阶段的审计日志就靠它记录 IP 和 requestId。
 */
export const RequestContext = {
  run<T>(data: RequestContextData, fn: () => T): T {
    return storage.run(data, fn);
  },
  get(): RequestContextData | undefined {
    return storage.getStore();
  },
};
