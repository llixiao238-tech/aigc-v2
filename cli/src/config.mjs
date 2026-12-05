import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CONFIG_DIR = path.join(os.homedir(), '.aigc');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

const DEFAULT_HOST = 'http://localhost:8080';

/**
 * 读取本地配置。优先级：环境变量 AIGC_HOST / AIGC_TOKEN > 配置文件。
 */
export function loadConfig() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    file = {};
  }
  return {
    host: process.env.AIGC_HOST || file.host || DEFAULT_HOST,
    token: process.env.AIGC_TOKEN || file.token || null,
    username: file.username || null,
  };
}

export function saveConfig(patch) {
  const current = (() => {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch {
      return {};
    }
  })();
  const next = { ...current, ...patch };
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  // 0600：token 等同密码，不与其他用户共享
  fs.writeFileSync(CONFIG_FILE, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  return next;
}

export function configPath() {
  return CONFIG_FILE;
}
