import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { CliError } from './utils.mjs';

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.md': 'text/markdown',
  '.txt': 'text/plain',
  '.json': 'application/json',
};

export function guessMimeType(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function mapExitCode(status, code) {
  if (status === 401 || status === 403 || code === 'UNAUTHORIZED') return 3;
  if (status === 409 || code === 'CONFLICT' || code === 'VERSION_CONFLICT') return 4;
  if (status === 402 || code === 'INSUFFICIENT_CREDITS') return 5;
  if (status >= 400 && status < 500) return 2;
  return 1;
}

async function parseErrorResponse(res, url) {
  const ct = res.headers.get('content-type') || '';
  let payload = null;
  let text = '';
  try {
    text = await res.text();
    if (ct.includes('application/json') || text.trim().startsWith('{')) {
      payload = JSON.parse(text);
    }
  } catch {
    // ignore parse failure
  }
  const code = payload?.code || payload?.error || `HTTP_${res.status}`;
  const message =
    payload?.message ||
    payload?.msg ||
    (text && text.length < 300 ? text.trim() : '') ||
    `请求失败 (${res.status} ${res.statusText})`;
  const detail = payload?.detail ?? payload?.details ?? (payload && !payload.message ? payload : undefined);

  let hint = '';
  if (res.status === 401) {
    hint = '（登录已失效，请重新执行 aigc auth login）';
  } else if (res.status === 409) {
    const cv = detail?.currentVersion;
    hint = cv !== undefined ? `（当前画布版本已变为 v${cv}，请先重新执行 aigc canvas digest）` : '（画布已被修改，请先同步最新 digest）';
  } else if (res.status === 402 || code === 'INSUFFICIENT_CREDITS') {
    if (detail?.required !== undefined && detail?.balance !== undefined) {
      hint = `（需要 ${detail.required} 积分，当前余额 ${detail.balance}）`;
    }
  }

  throw new CliError(`${message}${hint}`, {
    exitCode: mapExitCode(res.status, code),
    code: String(code),
    status: res.status,
    detail: detail ?? { url, status: res.status },
  });
}

export class ApiClient {
  /**
   * @param {{ url: string, token?: string }} ctx
   */
  constructor(ctx) {
    this.baseUrl = String(ctx.url || 'http://localhost:8080').replace(/\/+$/, '');
    this.token = ctx.token || '';
  }

  buildUrl(apiPath, query) {
    const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
    const u = new URL(`${this.baseUrl}${cleanPath}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          u.searchParams.set(k, String(v));
        }
      }
    }
    return u.toString();
  }

  authHeaders(extra = {}) {
    const headers = { ...extra };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }
    return headers;
  }

  async requestJson(method, apiPath, opts = {}) {
    const url = this.buildUrl(apiPath, opts.query);
    const headers = this.authHeaders({
      Accept: 'application/json',
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
    });
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    } catch (err) {
      throw new CliError(`无法连接到平台服务 ${this.baseUrl}: ${err.message}`, {
        exitCode: 1,
        code: 'NETWORK_ERROR',
        detail: { url },
      });
    }

    if (!res.ok) {
      await parseErrorResponse(res, url);
    }

    const text = await res.text();
    if (!text.trim()) return {};
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  }

  async uploadFile(apiPath, filePath, fields = {}) {
    const abs = path.resolve(filePath);
    if (!fs.existsSync(abs)) {
      throw new CliError(`待上传文件不存在: ${abs}`, { exitCode: 2, code: 'FILE_NOT_FOUND' });
    }
    const buf = fs.readFileSync(abs);
    const filename = path.basename(abs);
    const mimeType = guessMimeType(abs);
    const form = new FormData();
    form.append('file', new Blob([buf], { type: mimeType }), filename);
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined && v !== null && v !== '') {
        form.append(k, String(v));
      }
    }
    const url = this.buildUrl(apiPath);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: this.authHeaders({ Accept: 'application/json' }),
        body: form,
      });
    } catch (err) {
      throw new CliError(`上传失败 (${this.baseUrl}): ${err.message}`, {
        exitCode: 1,
        code: 'NETWORK_ERROR',
      });
    }
    if (!res.ok) {
      await parseErrorResponse(res, url);
    }
    const text = await res.text();
    return text.trim() ? JSON.parse(text) : {};
  }

  async downloadToFile(method, apiPath, outPath, opts = {}) {
    const url = this.buildUrl(apiPath, opts.query);
    const headers = this.authHeaders(
      opts.body !== undefined ? { 'Content-Type': 'application/json; charset=utf-8' } : {}
    );
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    } catch (err) {
      throw new CliError(`下载失败 (${url}): ${err.message}`, {
        exitCode: 1,
        code: 'NETWORK_ERROR',
      });
    }
    if (!res.ok) {
      await parseErrorResponse(res, url);
    }
    const abs = path.resolve(outPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (res.body) {
      const nodeStream = Readable.fromWeb(res.body);
      await pipeline(nodeStream, fs.createWriteStream(abs));
    } else {
      const arr = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(abs, arr);
    }
    const stat = fs.statSync(abs);
    return {
      path: abs,
      bytes: stat.size,
      contentType: res.headers.get('content-type') || '',
    };
  }
}
