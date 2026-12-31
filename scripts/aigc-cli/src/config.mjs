import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CliError, stripBom } from './utils.mjs';

export function getConfigPath() {
  if (process.env.AIGC_CONFIG && process.env.AIGC_CONFIG.trim()) {
    return path.resolve(process.env.AIGC_CONFIG.trim());
  }
  return path.join(os.homedir(), '.aigc', 'config.json');
}

export function defaultConfig() {
  return {
    activeProfile: 'local',
    profiles: {
      local: {
        url: 'http://localhost:8080',
        token: '',
        username: '',
        expiresAt: '',
        defaultProjectId: null,
      },
    },
  };
}

export function loadConfig() {
  const file = getConfigPath();
  if (!fs.existsSync(file)) {
    return defaultConfig();
  }
  try {
    const raw = stripBom(fs.readFileSync(file, 'utf8'));
    const parsed = JSON.parse(raw);
    const cfg = {
      activeProfile: parsed.activeProfile || 'local',
      profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
    };
    if (!cfg.profiles[cfg.activeProfile]) {
      cfg.profiles[cfg.activeProfile] = {
        url: 'http://localhost:8080',
        token: '',
        username: '',
        expiresAt: '',
        defaultProjectId: null,
      };
    }
    return cfg;
  } catch (err) {
    throw new CliError(`配置文件损坏 (${file}): ${err.message}`, {
      exitCode: 1,
      code: 'CONFIG_CORRUPT',
    });
  }
}

export function saveConfig(cfg) {
  const file = getConfigPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`, 'utf8');
  return file;
}

export function normalizeBaseUrl(url) {
  return String(url || 'http://localhost:8080').trim().replace(/\/+$/, '');
}

/**
 * Resolve effective runtime context from flags > env > config profile.
 * @param {{ profile?: string, project?: string, url?: string }} [overrides]
 */
export function resolveContext(overrides = {}) {
  const cfg = loadConfig();
  const profileName =
    overrides.profile ||
    process.env.AIGC_PROFILE ||
    cfg.activeProfile ||
    'local';
  const profile = cfg.profiles[profileName] || {
    url: 'http://localhost:8080',
    token: '',
    username: '',
    expiresAt: '',
    defaultProjectId: null,
  };

  const url = normalizeBaseUrl(overrides.url || process.env.AIGC_URL || profile.url || 'http://localhost:8080');
  const token = process.env.AIGC_TOKEN || profile.token || '';
  const projectRaw = overrides.project ?? process.env.AIGC_PROJECT ?? profile.defaultProjectId;
  const projectId = projectRaw !== undefined && projectRaw !== null && String(projectRaw).trim() !== ''
    ? String(projectRaw).trim()
    : null;

  return {
    config: cfg,
    configPath: getConfigPath(),
    profileName,
    profile,
    url,
    token,
    projectId,
  };
}

export function requireAuthContext(overrides = {}) {
  const ctx = resolveContext(overrides);
  if (!ctx.token) {
    throw new CliError(
      `当前环境 (${ctx.profileName}) 尚未登录，请先运行: aigc auth login --url ${ctx.url} --user <用户名> --password <密码>`,
      { exitCode: 3, code: 'UNAUTHORIZED' }
    );
  }
  return ctx;
}

export function requireProjectContext(overrides = {}) {
  const ctx = requireAuthContext(overrides);
  if (!ctx.projectId) {
    throw new CliError(
      `尚未绑定默认项目，请先运行 aigc project use <projectId> 或传入 --project <projectId>`,
      { exitCode: 2, code: 'PROJECT_NOT_SELECTED' }
    );
  }
  return ctx;
}
