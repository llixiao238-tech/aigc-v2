import { randomUUID } from 'node:crypto';

/**
 * 统一错误：把后端错误信封（code/message/retryable/hint）转成可编程判断的对象。
 */
export class AigcError extends Error {
  constructor({ code, message, retryable, hint, status, detail }) {
    super(message || code || 'unknown error');
    this.name = 'AigcError';
    this.code = code || 'UNKNOWN';
    this.retryable = Boolean(retryable);
    this.hint = hint || null;
    this.status = status || 0;
    this.detail = detail || null;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Client {
  constructor({ host, token, timeoutMs = 180000, retries = 3 }) {
    this.host = host.replace(/\/+$/, '');
    this.token = token;
    this.timeoutMs = timeoutMs;
    this.retries = retries;
  }

  get(path, query) {
    return this.request('GET', path, { query });
  }

  post(path, body, extra) {
    return this.request('POST', path, { body, ...(extra || {}) });
  }

  put(path, body, extra) {
    return this.request('PUT', path, { body, ...(extra || {}) });
  }

  del(path, extra) {
    return this.request('DELETE', path, { ...(extra || {}) });
  }

  /**
   * 发起请求。
   * - 写请求默认自动生成 Idempotency-Key，重试时复用同一个 key，服务端不会重复执行；
   * - 仅在「可重试」时退避重试（网络错误 / 429 / 503 / 504 / retryable=true）。
   */
  async request(method, path, { body, query, idempotent = true } = {}) {
    const url = new URL(this.host + path);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== '') {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const write = method !== 'GET' && method !== 'HEAD';
    // 一次逻辑调用只生成一个 key：重试复用，才能真正幂等
    const idemKey = write && idempotent ? randomUUID() : null;
    let lastError = null;

    for (let attempt = 1; attempt <= this.retries; attempt += 1) {
      let response;
      try {
        const headers = { Accept: 'application/json' };
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        if (this.token) headers.Authorization = `Bearer ${this.token}`;
        if (idemKey) headers['Idempotency-Key'] = idemKey;

        response = await fetch(url, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (networkError) {
        lastError = new AigcError({
          code: 'NETWORK_ERROR',
          message: `无法连接 ${this.host}：${networkError.message}`,
          retryable: true,
          hint: '确认后端已启动，或用 --host 指定地址',
        });
        if (attempt < this.retries) {
          await sleep(600 * attempt);
          continue;
        }
        throw lastError;
      }

      const raw = await response.text();
      let json = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {
        json = null;
      }

      if (response.ok) {
        return {
          status: response.status,
          // 空响应体（如返回 null 的查询）按 null 处理，交给命令层判定是否算「未找到」
          data: json !== null ? json : (raw.trim() === '' ? null : raw),
          replayed: response.headers.get('idempotency-replayed') === 'true',
        };
      }

      const payload = json && json.code ? json : {
        code: `HTTP_${response.status}`,
        message: (raw || response.statusText || '').slice(0, 400),
      };
      const retryable = payload.retryable === true
        || response.status === 429
        || response.status === 503
        || response.status === 504
        || response.status >= 500;

      lastError = new AigcError({
        code: payload.code,
        message: payload.message,
        retryable,
        hint: payload.hint || (response.status === 401
          ? '登录已失效，重新执行 aigc auth login --username <u> --password <p>'
          : null),
        status: response.status,
        detail: payload.detail,
      });

      if (retryable && attempt < this.retries) {
        await sleep(800 * attempt);
        continue;
      }
      throw lastError;
    }

    throw lastError;
  }
}
