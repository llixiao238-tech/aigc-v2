import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class CliError extends Error {
  /**
   * @param {string} message
   * @param {{ exitCode?: number, code?: string, status?: number, detail?: unknown }} [opts]
   */
  constructor(message, opts = {}) {
    super(message);
    this.name = 'CliError';
    this.exitCode = opts.exitCode ?? 1;
    this.code = opts.code ?? 'CLI_ERROR';
    this.status = opts.status;
    this.detail = opts.detail;
  }
}

export function stripBom(text) {
  if (typeof text !== 'string') return '';
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function readUtf8File(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new CliError(`文件不存在: ${abs}`, { exitCode: 2, code: 'FILE_NOT_FOUND' });
  }
  return stripBom(fs.readFileSync(abs, 'utf8'));
}

export async function readStdinUtf8() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
  }
  return stripBom(Buffer.concat(chunks).toString('utf8'));
}

export function sanitizeFilename(name, fallback = 'item') {
  const cleaned = String(name ?? '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  if (!cleaned) return fallback;
  return cleaned.slice(0, 48);
}

export function shortHash(input) {
  return crypto.createHash('sha1').update(String(input ?? '')).digest('hex').slice(0, 6);
}

export function guessExtFromRef(fileRef, contentType = '') {
  const refStr = String(fileRef ?? '').split('?')[0];
  const ext = path.extname(refStr).toLowerCase();
  if (ext && /^\.[a-z0-9]{2,5}$/.test(ext)) return ext;
  const ct = String(contentType ?? '').toLowerCase();
  if (ct.includes('image/png')) return '.png';
  if (ct.includes('image/jpeg') || ct.includes('image/jpg')) return '.jpg';
  if (ct.includes('image/webp')) return '.webp';
  if (ct.includes('video/mp4')) return '.mp4';
  if (ct.includes('video/webm')) return '.webm';
  if (ct.includes('audio/mpeg') || ct.includes('audio/mp3')) return '.mp3';
  if (ct.includes('audio/wav')) return '.wav';
  if (ct.includes('application/zip')) return '.zip';
  return '.bin';
}

export function parseBoolFlag(val, flagName) {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(s)) return true;
  if (['false', '0', 'no', 'off'].includes(s)) return false;
  throw new CliError(`参数 ${flagName} 必须为 true 或 false，收到: ${val}`, {
    exitCode: 2,
    code: 'INVALID_ARG',
  });
}

export function parseIntFlag(val, flagName) {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 0) {
    throw new CliError(`参数 ${flagName} 必须为非负整数，收到: ${val}`, {
      exitCode: 2,
      code: 'INVALID_ARG',
    });
  }
  return n;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function printJson(data) {
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

export function logStderr(msg) {
  process.stderr.write(`${msg}\n`);
}

/**
 * Simple deterministic argument parser that supports flags anywhere
 * (before or after positional arguments), repeated flags, and `--flag=value`.
 * @param {string[]} argv
 * @param {{ booleans?: string[], strings?: string[], multi?: string[], aliases?: Record<string, string> }} spec
 */
export function parseCommandArgs(argv, spec = {}) {
  const booleans = new Set(spec.booleans ?? []);
  const strings = new Set(spec.strings ?? []);
  const multi = new Set(spec.multi ?? []);
  const aliases = spec.aliases ?? {};

  /** @type {Record<string, any>} */
  const flags = {};
  for (const m of multi) flags[m] = [];
  /** @type {string[]} */
  const positionals = [];

  let i = 0;
  let stopFlags = false;
  while (i < argv.length) {
    const arg = argv[i];
    if (stopFlags) {
      positionals.push(arg);
      i++;
      continue;
    }
    if (arg === '--') {
      stopFlags = true;
      i++;
      continue;
    }
    if (arg.startsWith('--') && arg.length > 2) {
      const eq = arg.indexOf('=');
      const rawName = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      const name = aliases[rawName] ?? rawName;
      const inlineVal = eq >= 0 ? arg.slice(eq + 1) : undefined;

      if (booleans.has(name)) {
        flags[name] = inlineVal !== undefined ? parseBoolFlag(inlineVal, `--${name}`) : true;
        i++;
        continue;
      }
      if (strings.has(name) || multi.has(name)) {
        let val = inlineVal;
        if (val === undefined) {
          if (i + 1 >= argv.length) {
            throw new CliError(`参数 --${name} 缺少取值`, { exitCode: 2, code: 'MISSING_ARG' });
          }
          val = argv[++i];
        }
        if (multi.has(name)) {
          flags[name].push(val);
        } else {
          flags[name] = val;
        }
        i++;
        continue;
      }
      throw new CliError(`未知选项: --${rawName}`, { exitCode: 2, code: 'UNKNOWN_FLAG' });
    }
    if (arg.startsWith('-') && arg.length === 2 && arg !== '-') {
      const short = arg.slice(1);
      const name = aliases[short];
      if (!name) {
        throw new CliError(`未知短选项: -${short}`, { exitCode: 2, code: 'UNKNOWN_FLAG' });
      }
      if (booleans.has(name)) {
        flags[name] = true;
        i++;
        continue;
      }
      if (strings.has(name) || multi.has(name)) {
        if (i + 1 >= argv.length) {
          throw new CliError(`参数 -${short} (--${name}) 缺少取值`, { exitCode: 2, code: 'MISSING_ARG' });
        }
        const val = argv[++i];
        if (multi.has(name)) flags[name].push(val);
        else flags[name] = val;
        i++;
        continue;
      }
    }
    positionals.push(arg);
    i++;
  }

  return { flags, positionals };
}

/**
 * Strip global flags (--json, --profile, --project, --url, --help) before subcommand routing.
 * @param {string[]} argv
 */
export function extractGlobalFlags(argv) {
  const global = {
    json: false,
    help: false,
    version: false,
    profile: undefined,
    project: undefined,
    url: undefined,
  };
  const rest = [];
  let i = 0;
  while (i < argv.length) {
    const arg = argv[i];
    if (arg === '--json') {
      global.json = true;
      i++;
    } else if (arg === '--help' || arg === '-h') {
      global.help = true;
      i++;
    } else if (arg === '--version' || arg === '-v') {
      global.version = true;
      i++;
    } else if (arg === '--profile' && i + 1 < argv.length) {
      global.profile = argv[i + 1];
      i += 2;
    } else if (arg.startsWith('--profile=')) {
      global.profile = arg.slice('--profile='.length);
      i++;
    } else if (arg === '--project' && i + 1 < argv.length) {
      global.project = argv[i + 1];
      i += 2;
    } else if (arg.startsWith('--project=')) {
      global.project = arg.slice('--project='.length);
      i++;
    } else if (arg === '--url' && i + 1 < argv.length) {
      global.url = argv[i + 1];
      i += 2;
    } else if (arg.startsWith('--url=')) {
      global.url = arg.slice('--url='.length);
      i++;
    } else {
      rest.push(arg);
      i++;
    }
  }
  return { global, rest };
}
