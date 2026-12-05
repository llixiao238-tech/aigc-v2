#!/usr/bin/env node
import { parseArgs } from '../src/args.mjs';
import { loadConfig } from '../src/config.mjs';
import { Client, AigcError } from '../src/http.mjs';
import { commands, findCommand } from '../src/commands.mjs';

const EXIT_OK = 0;
const EXIT_UNKNOWN = 1;
const EXIT_BUSINESS = 2;
const EXIT_RETRYABLE = 3;
const EXIT_AUTH = 4;

function printHelp() {
  const groups = new Map();
  for (const command of commands) {
    const group = command.path[0];
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(command.usage);
  }
  const lines = ['AIGC 智慧创作平台 CLI', '', '用法：aigc <命令组> <命令> [参数]', ''];
  for (const [group, usages] of groups) {
    lines.push(`# ${group}`);
    for (const usage of usages) lines.push(`  ${usage}`);
    lines.push('');
  }
  lines.push('全局参数：');
  lines.push('  --json            输出机器可读信封（非 TTY 时自动开启）');
  lines.push('  --host <url>      覆盖服务地址（默认 http://localhost:8080）');
  lines.push('  --no-idempotency  关闭自动幂等键（仅调试用）');
  lines.push('  --timeout <sec>   单次请求超时（默认 180）');
  lines.push('');
  lines.push('退出码：0 成功 / 2 业务失败 / 3 可重试 / 4 认证失效');
  lines.push('Agent 发现：aigc schema --json');
  process.stdout.write(`${lines.join('\n')}\n`);
}

function printSchema() {
  const schema = commands.map((command) => ({
    name: command.path.join(' '),
    usage: command.usage,
    options: command.options,
  }));
  process.stdout.write(`${JSON.stringify({ ok: true, commands: schema }, null, 2)}\n`);
}

function renderHuman(data) {
  if (Array.isArray(data)) {
    if (data.length === 0) return '(空)';
    return data.map((item) => {
      if (item === null || typeof item !== 'object') return `- ${item}`;
      const label = item.name || item.title || item.username || item.id;
      const extra = [item.status, item.type].filter(Boolean).join(' ');
      return `- #${item.id ?? '?'} ${label ?? ''}${extra ? `  [${extra}]` : ''}`;
    }).join('\n');
  }
  if (data === null || typeof data !== 'object') return String(data);
  return JSON.stringify(data, null, 2);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    printHelp();
    return EXIT_OK;
  }
  if (argv[0] === 'schema') {
    printSchema();
    return EXIT_OK;
  }

  const { positionals, options } = parseArgs(argv);
  const command = findCommand(positionals);
  if (!command) {
    process.stderr.write(`未知命令：${positionals.join(' ')}\n运行 aigc --help 查看可用命令\n`);
    return EXIT_UNKNOWN;
  }

  const jsonOut = options.json === true || (options['no-json'] ? false : !process.stdout.isTTY);
  const config = loadConfig();
  const client = new Client({
    host: String(options.host || config.host),
    token: config.token,
    timeoutMs: Number(options.timeout || 180) * 1000,
    retries: options['no-retry'] ? 1 : 3,
  });

  if (!config.token && command.path[0] !== 'auth') {
    const error = new AigcError({
      code: 'UNAUTHORIZED',
      message: '尚未登录',
      retryable: false,
      hint: '先运行 aigc auth login --username <u> --password <p>',
      status: 401,
    });
    emitError(error, jsonOut);
    return EXIT_AUTH;
  }

  const startedAt = Date.now();
  const log = (line) => {
    if (!jsonOut) process.stderr.write(`${line}\n`);
  };

  try {
    const data = await command.run({
      client,
      options,
      args: positionals.slice(command.path.length),
      log,
    });
    const meta = {
      host: client.host,
      durationMs: Date.now() - startedAt,
    };
    if (jsonOut) {
      process.stdout.write(`${JSON.stringify({ ok: true, data, meta }, null, 2)}\n`);
    } else {
      process.stdout.write(`${renderHuman(data)}\n`);
    }
    return EXIT_OK;
  } catch (error) {
    const aigcError = error instanceof AigcError ? error : new AigcError({
      code: 'CLI_USAGE_ERROR',
      message: error.message,
      retryable: false,
    });
    emitError(aigcError, jsonOut);
    if (aigcError.status === 401) return EXIT_AUTH;
    if (aigcError.retryable) return EXIT_RETRYABLE;
    return EXIT_BUSINESS;
  }
}

function emitError(error, jsonOut) {
  if (jsonOut) {
    process.stdout.write(`${JSON.stringify({
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        retryable: error.retryable,
        hint: error.hint,
        status: error.status,
      },
    }, null, 2)}\n`);
    return;
  }
  process.stderr.write(`✗ [${error.code}] ${error.message}\n`);
  if (error.hint) process.stderr.write(`  建议：${error.hint}\n`);
}

// 用 exitCode 而不是 process.exit()：Windows 上强制退出会在 stdout 未刷完时触发 libuv 断言
main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    process.stderr.write(`内部错误：${error.stack || error.message}\n`);
    process.exitCode = EXIT_UNKNOWN;
  });
