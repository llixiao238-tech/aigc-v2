import path from 'node:path';
import {
  CliError,
  guessExtFromRef,
  logStderr,
  parseBoolFlag,
  parseCommandArgs,
  parseIntFlag,
  printJson,
  readStdinUtf8,
  readUtf8File,
  sanitizeFilename,
  shortHash,
  sleep,
} from './utils.mjs';
import {
  loadConfig,
  normalizeBaseUrl,
  requireAuthContext,
  requireProjectContext,
  resolveContext,
  saveConfig,
} from './config.mjs';
import { ApiClient } from './http.mjs';
import {
  loadAndCompileBlueprint,
  parseEdgeSpec,
  validateToolSubTool,
} from './blueprint.mjs';

const TERMINAL_JOB_STATUSES = new Set(['SUCCEEDED', 'SUCCESS', 'DONE', 'COMPLETED', 'FAILED', 'CANCELLED', 'CANCELED', 'ERROR']);

export const ROOT_HELP = `aigc - AIGC Flow 画布 CLI（零依赖版）

用法:
  aigc <command> [subcommand] [options]

全局选项:
  --json                 输出纯净 JSON 到 stdout（进度日志走 stderr）
  --profile <name>       临时指定环境 Profile（覆盖 activeProfile）
  --project <id>         临时指定项目 ID（覆盖默认绑定项目）
  --url <baseUrl>        临时指定服务端地址
  -h, --help             查看帮助
  -v, --version          查看版本

命令总览:
  auth     login | switch | status | logout
  project  list | create | use | current
  catalog  models | skills
  canvas   digest | inspect | apply | focus | layout | snapshots | rollback
  node     update | connect | delete
  run      [ids...] [--group gN] [--dry-run] [--wait] [--timeout 600]
  job      status | wait | cancel
  media    pull <ids...> [--out ./.aigc-review/<projectId>] [--thumb <w>]
  asset    push <localFile> [--title ...] [--ephemeral] [--group ...] [--connect <target:slot>]
  timeline list | build <title> --from <ids...> [--group gN] [--audio <ids...>]
  export   mp4 <editId> --out <file> | jianying <editId> --out <file> | project --out <file>

提示: 运行 "aigc <command> --help" 查看子命令详细用法。
`;

const GROUP_HELP = {
  auth: `aigc auth - 登录与多环境 Profile 管理

子命令:
  aigc auth login [--url http://localhost:8080] --user <u> [--password <p> | --password-stdin] [--profile local]
  aigc auth switch <profile>
  aigc auth status
  aigc auth logout
`,
  project: `aigc project - 项目与默认画布绑定

子命令:
  aigc project list [--name <keyword>]
  aigc project create <name> [--ratio 16:9|9:16] [--show-type <type>] [--use]
  aigc project use <projectId>
  aigc project current
`,
  catalog: `aigc catalog - 平台实时启用模型与技能目录

子命令:
  aigc catalog models [--modality IMAGE|VIDEO|AUDIO] [--raw]
  aigc catalog skills [--type STYLE|WORKFLOW|...] [--q <keyword>] [--raw]
`,
  canvas: `aigc canvas - 画布感知、蓝图落板与版本管理

子命令:
  aigc canvas digest
  aigc canvas inspect <ids...>
  aigc canvas apply -f <blueprint.json|yaml|-> [--no-focus] [--no-snapshot] [--snapshot-label <text>] [--expected-version <v>]
  aigc canvas focus <ids...> [--summary <text>]
  aigc canvas layout [--group <gN|key|id>]
  aigc canvas snapshots
  aigc canvas rollback <versionId>
`,
  node: `aigc node - 单步节点更新、连线与删除（均走 /workspace/workflow/ops）

子命令:
  aigc node update <id> [--title ...] [--prompt ...] [--prompt-file <f>] [--prompt-replace "old=>new"]
                        [--content ...] [--content-file <f>] [--doc-kind doc|table]
                        [--model ...] [--ratio ...] [--resolution ...] [--duration <sec>]
                        [--audio-on true|false] [--scale 2x|4x] [--sub-tool <st>] [--keep-old] [--no-focus]
  aigc node connect <target> --from <src:slot> [--from ...] [--mode replace|add|remove|clear_all]
  aigc node delete <ids...>
`,
  run: `aigc run - 节点积分试算与批量提交执行

用法:
  aigc run [ids...] [--group <gN|key|id>] [--dry-run] [--wait] [--timeout <sec>] [--skip-default-skills]
`,
  job: `aigc job - 异步生成任务查询、等待与取消

子命令:
  aigc job status <jobIds...>
  aigc job wait <jobIds...> [--timeout <sec>]
  aigc job cancel <jobIds...>
`,
  media: `aigc media - 拉取节点成品到本地供多模态审片

子命令:
  aigc media pull <ids...> [--out ./.aigc-review/<projectId>] [--thumb <width>]
`,
  asset: `aigc asset - 上传本地素材并挂入画布

子命令:
  aigc asset push <localFile> [--title ...] [--ephemeral] [--group <gN|key|id>] [--connect <target:slot>] [--key <key>] [--no-focus]
`,
  timeline: `aigc timeline - 剪辑台工程查看与一键组装

子命令:
  aigc timeline list
  aigc timeline build <title> [--from <ids...>] [--group <gN|key|id>] [--audio <ids...>] [--ratio 16:9] [--fps 24] [--render-to-canvas]
`,
  export: `aigc export - 成片、剪映草稿与项目包导出

子命令:
  aigc export mp4 <editId> --out <file.mp4>
  aigc export jianying <editId> --out <file.zip>
  aigc export project --out <project-bundle.zip>
`,
};

function mapAspectRatioEnum(raw) {
  if (!raw) return undefined;
  const s = String(raw).trim().toUpperCase();
  if (s === '16:9' || s === 'RATIO_16_9') return 'RATIO_16_9';
  if (s === '9:16' || s === 'RATIO_9_16') return 'RATIO_9_16';
  return raw;
}

function wfPath(projectId, suffix) {
  return `/api/workshop/projects/${encodeURIComponent(projectId)}/workspace/workflow${suffix}`;
}

function wsPath(projectId, suffix) {
  return `/api/workshop/projects/${encodeURIComponent(projectId)}/workspace${suffix}`;
}

function output(global, data, formatHuman) {
  if (global.json) {
    printJson(data);
  } else {
    const text = formatHuman(data);
    if (text !== undefined && text !== null) {
      process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
    }
  }
}

function extractJobFileRef(job) {
  if (!job || typeof job !== 'object') return null;
  if (job.outputFileRef) return String(job.outputFileRef);
  if (job.resultFileRef) return String(job.resultFileRef);
  if (job.result !== undefined && job.result !== null) {
    if (typeof job.result === 'object') {
      const ref = job.result.fileRef || job.result.outputFileRef || job.result.resultFileRef;
      if (ref) return String(ref);
    } else if (typeof job.result === 'string' && job.result.trim()) {
      try {
        const parsed = JSON.parse(job.result);
        const ref = parsed?.fileRef || parsed?.outputFileRef || parsed?.resultFileRef;
        if (ref) return String(ref);
      } catch {
        // non-JSON result string
      }
    }
  }
  return null;
}

function extractJobError(job) {
  if (!job || typeof job !== 'object') return null;
  const err = job.error || job.errorMsg || job.errorMessage;
  return err ? String(err) : null;
}

async function pollJobs(client, jobIds, timeoutSec, jsonMode) {
  const deadline = Date.now() + timeoutSec * 1000;
  const results = new Map();
  let delayMs = 2000;
  const pending = new Set(jobIds.map(String));

  while (pending.size > 0) {
    for (const id of [...pending]) {
      const job = await client.requestJson('GET', `/api/workshop/jobs/${encodeURIComponent(id)}`);
      const status = String(job?.status || 'UNKNOWN').toUpperCase();
      results.set(id, job);
      if (TERMINAL_JOB_STATUSES.has(status)) {
        pending.delete(id);
        const errMsg = extractJobError(job);
        logStderr(`[job ${id}] ${status}${errMsg ? `: ${errMsg}` : ''}`);
      }
    }
    if (pending.size === 0) break;
    if (Date.now() >= deadline) {
      throw new CliError(`等待任务超时 (${timeoutSec}s)，未完成任务: ${[...pending].join(', ')}`, {
        exitCode: 1,
        code: 'JOB_TIMEOUT',
        detail: { pending: [...pending], jobs: [...results.values()] },
      });
    }
    if (!jsonMode) {
      logStderr(`等待任务完成 (${jobIds.length - pending.size}/${jobIds.length}): ${[...pending].join(', ')} ...`);
    }
    await sleep(delayMs);
    delayMs = Math.min(4000, delayMs + 500);
  }

  return jobIds.map((id) => results.get(String(id)));
}

function normalizeInspectItems(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.items)) return res.items;
  const out = [];
  if (Array.isArray(res?.nodes)) out.push(...res.nodes);
  if (Array.isArray(res?.groups)) out.push(...res.groups);
  if (Array.isArray(res?.vault)) out.push(...res.vault);
  return out;
}

function extractFileRefFromUpload(res) {
  if (res?.fileRef) return String(res.fileRef);
  if (res?.outputFileRef) return String(res.outputFileRef);
  if (res?.takesJson) {
    try {
      const takes = typeof res.takesJson === 'string' ? JSON.parse(res.takesJson) : res.takesJson;
      if (Array.isArray(takes) && takes[0]?.fileRef) {
        return String(takes[0].fileRef);
      }
    } catch {
      // ignore
    }
  }
  return '';
}

function guessMediaKindFromFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (['.mp4', '.mov', '.webm', '.mkv'].includes(ext)) return 'VIDEO';
  if (['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'].includes(ext)) return 'AUDIO';
  return 'IMAGE';
}

// ---------------- Command Handlers ----------------

async function handleAuth(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.auth);
    return;
  }

  if (sub === 'login') {
    const { flags } = parseCommandArgs(argv, {
      strings: ['user', 'username', 'password'],
      booleans: ['password-stdin'],
      aliases: { u: 'user', p: 'password' },
    });
    const cfg = loadConfig();
    const profileName = global.profile || process.env.AIGC_PROFILE || cfg.activeProfile || 'local';
    const existing = cfg.profiles[profileName] || {};
    const url = normalizeBaseUrl(global.url || process.env.AIGC_URL || existing.url || 'http://localhost:8080');
    const username = flags.user || flags.username || process.env.AIGC_USER || existing.username;
    let password = flags.password ?? process.env.AIGC_PASSWORD;
    if (flags['password-stdin']) {
      password = (await readStdinUtf8()).replace(/\r?\n$/, '');
    }
    if (!username) {
      throw new CliError('登录缺少用户名，请传入 --user <用户名>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    if (!password) {
      throw new CliError('登录缺少密码，请传入 --password <密码>、--password-stdin 或设置环境变量 AIGC_PASSWORD', {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }

    const client = new ApiClient({ url });
    const res = await client.requestJson('POST', '/api/login', {
      body: { username, password, clientType: 'cli' },
    });
    if (!res?.token) {
      throw new CliError('服务端未返回有效 token', { exitCode: 1, code: 'LOGIN_FAILED' });
    }

    cfg.activeProfile = profileName;
    cfg.profiles[profileName] = {
      url,
      token: res.token,
      username: res.username || username,
      expiresAt: res.expiresAt || '',
      defaultProjectId: existing.defaultProjectId ?? null,
    };
    const configPath = saveConfig(cfg);
    const out = {
      profile: profileName,
      url,
      username: res.username || username,
      role: res.role,
      tokenBalance: res.tokenBalance,
      expiresAt: res.expiresAt || null,
      ttlSeconds: res.ttlSeconds || null,
      configPath,
    };
    output(global, out, (d) =>
      `已登录 [${d.profile}] ${d.username} @ ${d.url}\n积分余额: ${d.tokenBalance ?? '-'}${d.expiresAt ? `\nToken 有效期至: ${d.expiresAt}` : ''}`
    );
    return;
  }

  if (sub === 'switch') {
    const { positionals } = parseCommandArgs(argv);
    const name = positionals[0];
    if (!name) {
      throw new CliError('请指定要切换的 profile 名称: aigc auth switch <profile>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const cfg = loadConfig();
    if (!cfg.profiles[name]) {
      throw new CliError(`Profile "${name}" 不存在，可用: ${Object.keys(cfg.profiles).join(', ') || '(无)'}`, {
        exitCode: 2,
        code: 'PROFILE_NOT_FOUND',
      });
    }
    cfg.activeProfile = name;
    saveConfig(cfg);
    const p = cfg.profiles[name];
    output(global, { activeProfile: name, url: p.url, username: p.username, defaultProjectId: p.defaultProjectId }, (d) =>
      `已切换至 Profile [${d.activeProfile}] (${d.url}, 用户: ${d.username || '未登录'})`
    );
    return;
  }

  if (sub === 'logout') {
    const ctx = resolveContext(global);
    if (ctx.token) {
      try {
        const client = new ApiClient(ctx);
        await client.requestJson('POST', '/api/logout');
      } catch {
        // best-effort logout
      }
    }
    const cfg = loadConfig();
    if (cfg.profiles[ctx.profileName]) {
      cfg.profiles[ctx.profileName].token = '';
      cfg.profiles[ctx.profileName].expiresAt = '';
      saveConfig(cfg);
    }
    output(global, { ok: true, profile: ctx.profileName }, (d) => `已清除 [${d.profile}] 的本地登录态`);
    return;
  }

  if (sub === 'status') {
    const ctx = resolveContext(global);
    let balance = null;
    let online = false;
    let authError = null;
    if (ctx.token) {
      try {
        const client = new ApiClient(ctx);
        const overview = await client.requestJson('GET', '/api/account/token/overview');
        balance = overview?.balance ?? overview?.tokenBalance ?? overview?.remaining ?? null;
        online = true;
      } catch (err) {
        authError = err.message;
      }
    }
    const out = {
      profile: ctx.profileName,
      url: ctx.url,
      loggedIn: Boolean(ctx.token) && online,
      hasToken: Boolean(ctx.token),
      username: ctx.profile.username || null,
      expiresAt: ctx.profile.expiresAt || null,
      tokenBalance: balance,
      defaultProjectId: ctx.projectId,
      availableProfiles: Object.keys(ctx.config.profiles),
      ...(authError ? { error: authError } : {}),
    };
    output(global, out, (d) => {
      const lines = [
        `Profile: ${d.profile} (可用: ${d.availableProfiles.join(', ')})`,
        `URL:     ${d.url}`,
        `状态:    ${d.loggedIn ? `已登录 (${d.username || '未知用户'})` : d.hasToken ? `Token 无效或服务不可达 (${d.error})` : '未登录'}`,
        `积分:    ${d.tokenBalance ?? '-'}`,
        `默认项目: ${d.defaultProjectId ? `#${d.defaultProjectId} (${d.url}/workshop/${d.defaultProjectId})` : '(未绑定)'}`,
      ];
      if (d.expiresAt) lines.push(`有效期:  ${d.expiresAt}`);
      return lines.join('\n');
    });
    return;
  }

  throw new CliError(`未知 auth 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

async function handleProject(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.project);
    return;
  }

  if (sub === 'list') {
    const { flags } = parseCommandArgs(argv, { strings: ['name'] });
    const ctx = requireAuthContext(global);
    const client = new ApiClient(ctx);
    const list = await client.requestJson('GET', '/api/workshop/projects', { query: { name: flags.name } });
    const items = Array.isArray(list) ? list : [];
    const compact = items.map((p) => ({
      id: p.id,
      name: p.name,
      aspectRatio: p.aspectRatio,
      updatedAt: p.updatedAt,
      active: String(p.id) === String(ctx.projectId),
    }));
    output(global, compact, (rows) => {
      if (rows.length === 0) return '暂无项目';
      return rows
        .map((r) => `${r.active ? '*' : ' '} [${r.id}] ${r.name} (${r.aspectRatio || '-'})`)
        .join('\n');
    });
    return;
  }

  if (sub === 'create') {
    const { flags, positionals } = parseCommandArgs(argv, {
      strings: ['ratio', 'show-type'],
      booleans: ['use'],
    });
    const name = positionals.join(' ').trim();
    if (!name) {
      throw new CliError('请提供项目名称: aigc project create <name> [--ratio 16:9] [--use]', {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }
    const ctx = requireAuthContext(global);
    const client = new ApiClient(ctx);
    const body = {
      name,
      aspectRatio: mapAspectRatioEnum(flags.ratio || '16:9'),
      showType: flags['show-type'] ? String(flags['show-type']).trim().toUpperCase() : 'LIVE_ACTION',
    };
    const created = await client.requestJson('POST', '/api/workshop/projects', { body });
    const projectId = String(created.id);
    if (flags.use) {
      const cfg = loadConfig();
      if (!cfg.profiles[ctx.profileName]) {
        cfg.profiles[ctx.profileName] = { url: ctx.url, token: ctx.token, username: ctx.profile.username || '', expiresAt: ctx.profile.expiresAt || '', defaultProjectId: projectId };
      } else {
        cfg.profiles[ctx.profileName].defaultProjectId = projectId;
      }
      saveConfig(cfg);
    }
    const out = {
      id: created.id,
      name: created.name,
      aspectRatio: created.aspectRatio,
      bound: Boolean(flags.use),
      canvasUrl: `${ctx.url}/workshop/${projectId}`,
    };
    output(global, out, (d) =>
      `已创建项目 [${d.id}] ${d.name}${d.bound ? '（已设为默认）' : ''}\n画布链接: ${d.canvasUrl}`
    );
    return;
  }

  if (sub === 'use') {
    const { positionals } = parseCommandArgs(argv);
    const projectId = positionals[0];
    if (!projectId) {
      throw new CliError('请指定项目 ID: aigc project use <projectId>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const ctx = requireAuthContext(global);
    const client = new ApiClient(ctx);
    const proj = await client.requestJson('GET', `/api/workshop/projects/${encodeURIComponent(projectId)}`);
    const cfg = loadConfig();
    if (!cfg.profiles[ctx.profileName]) {
      cfg.profiles[ctx.profileName] = { url: ctx.url, token: ctx.token, username: '', expiresAt: '', defaultProjectId: String(projectId) };
    } else {
      cfg.profiles[ctx.profileName].defaultProjectId = String(projectId);
    }
    saveConfig(cfg);
    const out = {
      projectId: proj.id ?? projectId,
      name: proj.name || '',
      profile: ctx.profileName,
      canvasUrl: `${ctx.url}/workshop/${projectId}`,
    };
    output(global, out, (d) => `已绑定默认项目 [${d.projectId}] ${d.name}\n画布链接: ${d.canvasUrl}`);
    return;
  }

  if (sub === 'current') {
    const ctx = requireProjectContext(global);
    let name = '';
    try {
      const client = new ApiClient(ctx);
      const proj = await client.requestJson('GET', `/api/workshop/projects/${encodeURIComponent(ctx.projectId)}`);
      name = proj?.name || '';
    } catch {
      // show local binding even if offline
    }
    const out = {
      profile: ctx.profileName,
      projectId: ctx.projectId,
      name,
      canvasUrl: `${ctx.url}/workshop/${ctx.projectId}`,
    };
    output(global, out, (d) => `当前项目: [${d.projectId}] ${d.name}\n画布链接: ${d.canvasUrl}`);
    return;
  }

  throw new CliError(`未知 project 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

async function handleCatalog(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.catalog);
    return;
  }

  if (sub === 'models') {
    const { flags } = parseCommandArgs(argv, {
      strings: ['modality'],
      booleans: ['raw'],
    });
    const ctx = requireAuthContext(global);
    const client = new ApiClient(ctx);
    const dir = await client.requestJson('GET', '/api/models');
    if (flags.raw) {
      output(global, dir, (d) => JSON.stringify(d, null, 2));
      return;
    }
    const modFilter = flags.modality ? String(flags.modality).trim().toUpperCase() : '';
    const platform = Array.isArray(dir?.platform) ? dir.platform : Array.isArray(dir) ? dir : [];
    const custom = Array.isArray(dir?.custom) ? dir.custom : [];
    const all = [...platform, ...custom].filter((m) => {
      if (m.enabled === false) return false;
      if (!modFilter) return true;
      const mod = String(m.modality || m.category || m.type || '').toUpperCase();
      return mod === modFilter || mod.includes(modFilter);
    });
    const compact = all.map((m) => ({
      id: m.id || m.modelId || m.code,
      label: m.label || m.name || m.displayName || m.id,
      modality: m.modality || m.category || m.type || '',
      ratios: m.ratios || m.aspectRatios || m.supportedAspectRatios || undefined,
      resolutions: m.resolutions || m.supportedResolutions || undefined,
      durations: m.durations || m.supportedDurations || undefined,
      default: Boolean(m.isDefault || m.default),
    }));
    output(global, compact, (rows) => {
      if (rows.length === 0) return '无匹配模型';
      return rows
        .map((m) => {
          const specs = [];
          if (m.resolutions?.length) specs.push(`分辨率:${m.resolutions.join('/')}`);
          if (m.durations?.length) specs.push(`时长:${m.durations.join('/')}s`);
          return `[${m.modality || '-'}] ${m.id} (${m.label})${m.default ? ' *默认' : ''}${specs.length ? ` | ${specs.join(' ')}` : ''}`;
        })
        .join('\n');
    });
    return;
  }

  if (sub === 'skills') {
    const { flags } = parseCommandArgs(argv, {
      strings: ['type', 'q', 'scope', 'size'],
      booleans: ['raw'],
    });
    const ctx = requireAuthContext(global);
    const client = new ApiClient(ctx);
    const res = await client.requestJson('GET', '/api/skills', {
      query: {
        scope: flags.scope || 'all',
        type: flags.type,
        q: flags.q,
        size: flags.size || 50,
      },
    });
    if (flags.raw) {
      output(global, res, (d) => JSON.stringify(d, null, 2));
      return;
    }
    const items = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : Array.isArray(res?.content) ? res.content : [];
    const compact = items.map((s) => ({
      id: s.externalId || s.id,
      name: s.name || s.title || '',
      type: s.skillType || s.type || '',
      summary: s.summary || s.description || '',
    }));
    output(global, compact, (rows) => {
      if (rows.length === 0) return '无匹配技能';
      return rows.map((s) => `[${s.type || '-'}] ${s.id} | ${s.name}${s.summary ? ` - ${s.summary.slice(0, 60)}` : ''}`).join('\n');
    });
    return;
  }

  throw new CliError(`未知 catalog 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

async function handleCanvas(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.canvas);
    return;
  }

  const ctx = requireProjectContext(global);
  const client = new ApiClient(ctx);

  if (sub === 'digest') {
    const data = await client.requestJson('GET', wfPath(ctx.projectId, '/digest'));
    output(global, data, (d) => {
      const lines = [];
      const p = d.project || {};
      lines.push(`项目 [${p.id ?? ctx.projectId}] ${p.name || ''} | v${p.version ?? '-'} | 积分: ${d.credits ?? d.tokenBalance ?? '-'}`);
      if (Array.isArray(d.groups) && d.groups.length > 0) {
        lines.push('展板:');
        for (const g of d.groups) {
          const keyTag = g.key ? ` [${g.key}]` : '';
          const members = Array.isArray(g.memberShortIds) ? g.memberShortIds.join(',') : '';
          lines.push(`  ${g.shortId}${keyTag} 「${g.label}」 (${members})${g.collapsed ? ' [已折叠]' : ''}`);
        }
      }
      if (Array.isArray(d.nodes) && d.nodes.length > 0) {
        lines.push('节点:');
        for (const n of d.nodes) {
          const keyTag = n.key ? ` [${n.key}]` : '';
          const tool = n.toolId ? (n.subTool ? `${n.toolId}:${n.subTool}` : n.toolId) : (n.docKind ? `doc:${n.docKind}` : n.kind || n.type);
          const edges = Array.isArray(n.inputs) && n.inputs.length > 0
            ? ` <- ${n.inputs.map((e) => `${e.fromShortId || e.fromId}:${e.slot}`).join(', ')}`
            : '';
          const extra = [
            n.status,
            n.model || '',
            n.hasAnnotations ? (n.annotationSummary || '含标注') : '',
            n.errorMsg ? `报错:${n.errorMsg}` : '',
          ].filter(Boolean).join(' | ');
          lines.push(`  ${n.shortId}${keyTag} (${tool}) 「${n.title || ''}」 [${extra}]${edges}`);
        }
      } else {
        lines.push('节点: (空画布)');
      }
      if (Array.isArray(d.edits) && d.edits.length > 0) {
        lines.push(`剪辑工程: ${d.edits.map((e) => `[${e.editId}] ${e.title} (${e.clipCount}片段/${e.totalDurationSec ?? 0}s)`).join('; ')}`);
      }
      return lines.join('\n');
    });
    return;
  }

  if (sub === 'inspect') {
    const { positionals } = parseCommandArgs(argv);
    if (positionals.length === 0) {
      throw new CliError('请指定要精读的节点/分组/素材 ID: aigc canvas inspect #1 g1 m1', {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }
    const data = await client.requestJson('GET', wfPath(ctx.projectId, '/inspect'), {
      query: { ids: positionals.join(',') },
    });
    output(global, data, (d) => JSON.stringify(d, null, 2));
    return;
  }

  if (sub === 'apply') {
    const { flags } = parseCommandArgs(argv, {
      strings: ['file', 'snapshot-label', 'expected-version'],
      booleans: ['no-focus', 'no-snapshot'],
      aliases: { f: 'file' },
    });
    if (!flags.file) {
      throw new CliError('请指定蓝图文件或标准输入: aigc canvas apply -f <blueprint.json|yaml|->', {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }
    const stdinText = flags.file === '-' ? await readStdinUtf8() : undefined;
    const payload = loadAndCompileBlueprint(flags.file, stdinText, {
      focusOverride: flags['no-focus'] ? false : undefined,
      createSnapshotOverride: flags['no-snapshot'] ? false : undefined,
      snapshotLabelOverride: flags['snapshot-label'],
      expectedVersionOverride:
        flags['expected-version'] !== undefined ? parseIntFlag(flags['expected-version'], '--expected-version') : undefined,
    });
    const res = await client.requestJson('POST', wfPath(ctx.projectId, '/ops'), { body: payload });
    output(global, res, (d) => {
      const lines = [`画布已更新至 v${d.version ?? '-'}${d.summary ? `：${d.summary}` : ''}`];
      if (d.keyMap && typeof d.keyMap === 'object') {
        const entries = Object.entries(d.keyMap).map(([k, v]) => `${k} -> ${v?.shortId || v?.id || v}`);
        if (entries.length) lines.push(`映射: ${entries.join(', ')}`);
      }
      if (d.snapshotId) lines.push(`自动快照: #${d.snapshotId}`);
      return lines.join('\n');
    });
    return;
  }

  if (sub === 'focus') {
    const { flags, positionals } = parseCommandArgs(argv, { strings: ['summary'] });
    if (positionals.length === 0) {
      throw new CliError('请指定要聚焦的节点或展板: aigc canvas focus #4', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const op = { op: 'focus_hint', targets: positionals };
    if (flags.summary) op.summary = flags.summary;
    const res = await client.requestJson('POST', wfPath(ctx.projectId, '/ops'), {
      body: { focus: true, createSnapshot: false, ops: [op] },
    });
    output(global, res, () => `已向画布发送聚焦指令: ${positionals.join(', ')}`);
    return;
  }

  if (sub === 'layout') {
    const { flags } = parseCommandArgs(argv, { strings: ['group'] });
    const op = { op: 'auto_layout' };
    if (flags.group) op.groupId = flags.group;
    const res = await client.requestJson('POST', wfPath(ctx.projectId, '/ops'), {
      body: { focus: true, ops: [op] },
    });
    output(global, res, (d) => `排版已完成 (v${d.version ?? '-'})`);
    return;
  }

  if (sub === 'snapshots') {
    const list = await client.requestJson('GET', wfPath(ctx.projectId, '/versions'));
    const items = Array.isArray(list) ? list : [];
    output(global, items, (rows) => {
      if (rows.length === 0) return '暂无历史快照';
      return rows
        .map((v) => `[${v.id}] ${v.label || v.triggerType || '快照'} (${v.createdAt || ''})`)
        .join('\n');
    });
    return;
  }

  if (sub === 'rollback') {
    const { positionals } = parseCommandArgs(argv);
    const versionId = positionals[0];
    if (!versionId) {
      throw new CliError('请指定快照 ID: aigc canvas rollback <versionId>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const res = await client.requestJson('POST', wfPath(ctx.projectId, `/versions/${encodeURIComponent(versionId)}/restore`));
    output(global, res, (d) => `已回滚至快照 #${versionId} (当前图版本 v${d.version ?? '-'})`);
    return;
  }

  throw new CliError(`未知 canvas 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

async function handleNode(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.node);
    return;
  }

  const ctx = requireProjectContext(global);
  const client = new ApiClient(ctx);

  if (sub === 'update') {
    const { flags, positionals } = parseCommandArgs(argv, {
      strings: [
        'title',
        'prompt',
        'prompt-file',
        'content',
        'content-file',
        'doc-kind',
        'model',
        'ratio',
        'resolution',
        'duration',
        'audio-on',
        'scale',
        'sub-tool',
        'tool-id',
        'expected-version',
      ],
      multi: ['prompt-replace'],
      booleans: ['keep-old', 'no-focus'],
    });
    const target = positionals[0];
    if (!target) {
      throw new CliError('请指定节点标识: aigc node update <#N|key|id> [options]', { exitCode: 2, code: 'MISSING_ARG' });
    }
    if (flags['tool-id'] || flags['sub-tool']) {
      validateToolSubTool(flags['tool-id'], flags['sub-tool'], 'node update');
    }

    const op = { op: 'upsert_node', id: target };
    if (flags.title !== undefined) op.title = flags.title;
    if (flags['prompt-file']) op.prompt = readUtf8File(flags['prompt-file']);
    else if (flags.prompt !== undefined) op.prompt = flags.prompt;
    if (flags['content-file']) op.content = readUtf8File(flags['content-file']);
    else if (flags.content !== undefined) op.content = flags.content;
    if (flags['doc-kind']) op.docKind = flags['doc-kind'];
    if (flags.model !== undefined) op.model = flags.model;
    if (flags.ratio !== undefined) op.ratio = flags.ratio;
    if (flags.resolution !== undefined) op.resolution = flags.resolution;
    if (flags.duration !== undefined) op.durationSec = parseIntFlag(flags.duration, '--duration');
    if (flags['audio-on'] !== undefined) op.audioOn = parseBoolFlag(flags['audio-on'], '--audio-on');
    if (flags.scale !== undefined) op.scale = flags.scale;
    if (flags['sub-tool'] !== undefined) op.subTool = flags['sub-tool'];
    if (flags['tool-id'] !== undefined) op.toolId = flags['tool-id'];
    if (flags['keep-old']) op.keepOldCompare = true;

    if (flags['prompt-replace'].length > 0) {
      op.promptEdits = flags['prompt-replace'].map((expr) => {
        const sep = expr.indexOf('=>');
        if (sep <= 0) {
          throw new CliError(`--prompt-replace 格式应为 "旧文本=>新文本"，收到: ${expr}`, {
            exitCode: 2,
            code: 'INVALID_ARG',
          });
        }
        return { oldText: expr.slice(0, sep), newText: expr.slice(sep + 2) };
      });
    }

    const body = { focus: !flags['no-focus'], ops: [op] };
    if (flags['expected-version'] !== undefined) {
      body.expectedVersion = parseIntFlag(flags['expected-version'], '--expected-version');
    }
    const res = await client.requestJson('POST', wfPath(ctx.projectId, '/ops'), { body });
    output(global, res, (d) => `已更新节点 ${target} (v${d.version ?? '-'})`);
    return;
  }

  if (sub === 'connect') {
    const { flags, positionals } = parseCommandArgs(argv, {
      strings: ['mode'],
      multi: ['from'],
    });
    const target = positionals[0];
    if (!target) {
      throw new CliError('请指定目标节点: aigc node connect <target> --from <src:slot>', {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }
    const mode = flags.mode || 'replace';
    if (!['replace', 'add', 'remove', 'clear_all'].includes(mode)) {
      throw new CliError(`--mode 仅支持 replace|add|remove|clear_all，收到: ${mode}`, {
        exitCode: 2,
        code: 'INVALID_ARG',
      });
    }
    const rawEdges = [...flags.from, ...positionals.slice(1)];
    const inputs = rawEdges.map((spec) => parseEdgeSpec(spec, 'node connect'));
    if (mode !== 'clear_all' && inputs.length === 0) {
      throw new CliError('请至少传入一个 --from <source>:<slot>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const res = await client.requestJson('POST', wfPath(ctx.projectId, '/ops'), {
      body: { focus: true, ops: [{ op: 'set_edges', target, mode, inputs }] },
    });
    output(global, res, (d) => `已更新 ${target} 连线 (mode=${mode}, v${d.version ?? '-'})`);
    return;
  }

  if (sub === 'delete') {
    const { positionals } = parseCommandArgs(argv);
    if (positionals.length === 0) {
      throw new CliError('请指定要删除的节点/展板: aigc node delete <#N|gN|key...>', {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }
    const res = await client.requestJson('POST', wfPath(ctx.projectId, '/ops'), {
      body: { focus: false, ops: [{ op: 'delete_nodes', targets: positionals }] },
    });
    output(global, res, (d) => `已删除 ${positionals.join(', ')} (v${d.version ?? '-'})`);
    return;
  }

  throw new CliError(`未知 node 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

async function handleRun(argv, global) {
  if (global.help) {
    process.stdout.write(GROUP_HELP.run);
    return;
  }
  const { flags, positionals } = parseCommandArgs(argv, {
    strings: ['group', 'timeout'],
    booleans: ['dry-run', 'wait', 'skip-default-skills'],
  });
  if (positionals.length === 0 && !flags.group) {
    throw new CliError('请指定至少一个节点或 --group <gN>: aigc run #2 --dry-run', {
      exitCode: 2,
      code: 'MISSING_ARG',
    });
  }
  const ctx = requireProjectContext(global);
  const client = new ApiClient(ctx);
  const body = {
    targets: positionals,
    dryRun: Boolean(flags['dry-run']),
  };
  if (flags.group) body.groupId = flags.group;
  if (flags['skip-default-skills']) body.skipDefaultSkills = true;

  const res = await client.requestJson('POST', wfPath(ctx.projectId, '/run-nodes'), { body });

  if (flags['dry-run']) {
    output(global, res, (d) => {
      const lines = [
        `积分试算: 合计 ${d.totalCredits ?? 0} 积分 | 当前余额 ${d.balance ?? '-'} | ${d.sufficient ? '余额充足' : '余额不足'}`,
      ];
      for (const item of d.items || []) {
        const spec = [item.model, item.ratio, item.resolution, item.durationSec ? `${item.durationSec}s` : ''].filter(Boolean).join(' ');
        const state = item.ready === false ? `❌ ${item.blockingReason || '未就绪'}` : `✅ ${item.estimatedCredits ?? 0} 积分`;
        lines.push(`  ${item.shortId || item.nodeId} 「${item.title || ''}」 (${spec}) -> ${state}`);
      }
      if (Array.isArray(d.blockers) && d.blockers.length > 0) {
        lines.push(`阻断项: ${d.blockers.map((b) => (typeof b === 'string' ? b : JSON.stringify(b))).join('; ')}`);
      }
      return lines.join('\n');
    });
    return;
  }

  const submitted = Array.isArray(res?.submitted) ? res.submitted : [];
  if (flags.wait && submitted.length > 0) {
    const timeoutSec = flags.timeout !== undefined ? parseIntFlag(flags.timeout, '--timeout') : 600;
    const jobIds = submitted.map((s) => s.jobId).filter((id) => id !== undefined && id !== null);
    const jobs = await pollJobs(client, jobIds, timeoutSec, global.json);
    const jobMap = new Map(jobs.map((j) => [String(j?.id), j]));
    const merged = {
      dryRun: false,
      waited: true,
      submitted: submitted.map((s) => {
        const j = jobMap.get(String(s.jobId));
        return {
          ...s,
          status: j?.status || s.status,
          outputFileRef: extractJobFileRef(j) || s.outputFileRef || null,
          errorMsg: extractJobError(j),
        };
      }),
    };
    output(global, merged, (d) =>
      d.submitted
        .map((s) => `${s.shortId || s.nodeId} [job ${s.jobId}] ${s.status}${s.outputFileRef ? ` -> ${s.outputFileRef}` : ''}${s.errorMsg ? ` (${s.errorMsg})` : ''}`)
        .join('\n')
    );
    return;
  }

  output(global, res, (d) => {
    if (!d.submitted?.length) return '未提交任何任务';
    return d.submitted
      .map((s) => `已提交 ${s.shortId || s.nodeId} 「${s.title || ''}」 -> job #${s.jobId} (${s.status})`)
      .join('\n');
  });
}

async function handleJob(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.job);
    return;
  }
  const ctx = requireAuthContext(global);
  const client = new ApiClient(ctx);

  if (sub === 'status') {
    const { positionals } = parseCommandArgs(argv);
    if (positionals.length === 0) {
      throw new CliError('请指定至少一个 jobId: aigc job status <jobIds...>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const jobs = [];
    for (const id of positionals) {
      const j = await client.requestJson('GET', `/api/workshop/jobs/${encodeURIComponent(id)}`);
      jobs.push({
        ...j,
        outputFileRef: extractJobFileRef(j),
        errorMsg: extractJobError(j),
      });
    }
    output(global, jobs, (rows) =>
      rows
        .map((j) => `[job ${j?.id}] ${j?.status || 'UNKNOWN'}${j?.outputFileRef ? ` -> ${j.outputFileRef}` : ''}${j?.errorMsg ? ` | ${j.errorMsg}` : ''}`)
        .join('\n')
    );
    return;
  }

  if (sub === 'wait') {
    const { flags, positionals } = parseCommandArgs(argv, { strings: ['timeout'] });
    if (positionals.length === 0) {
      throw new CliError('请指定至少一个 jobId: aigc job wait <jobIds...>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const timeoutSec = flags.timeout !== undefined ? parseIntFlag(flags.timeout, '--timeout') : 600;
    const rawJobs = await pollJobs(client, positionals, timeoutSec, global.json);
    const jobs = rawJobs.map((j) => ({
      ...j,
      outputFileRef: extractJobFileRef(j),
      errorMsg: extractJobError(j),
    }));
    output(global, jobs, (rows) =>
      rows
        .map((j) => `[job ${j?.id}] ${j?.status || 'UNKNOWN'}${j?.outputFileRef ? ` -> ${j.outputFileRef}` : ''}${j?.errorMsg ? ` | ${j.errorMsg}` : ''}`)
        .join('\n')
    );
    return;
  }

  if (sub === 'cancel') {
    const { positionals } = parseCommandArgs(argv);
    if (positionals.length === 0) {
      throw new CliError('请指定至少一个 jobId: aigc job cancel <jobIds...>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const results = [];
    for (const id of positionals) {
      const r = await client.requestJson('POST', `/api/workshop/jobs/${encodeURIComponent(id)}/cancel`);
      results.push({ jobId: id, ...r });
    }
    output(global, results, (rows) => rows.map((r) => `已取消 job #${r.jobId}`).join('\n'));
    return;
  }

  throw new CliError(`未知 job 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

async function handleMedia(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.media);
    return;
  }
  if (sub !== 'pull') {
    throw new CliError(`未知 media 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
  }
  const { flags, positionals } = parseCommandArgs(argv, {
    strings: ['out', 'thumb'],
    aliases: { o: 'out' },
  });
  if (positionals.length === 0) {
    throw new CliError('请指定要拉取的节点: aigc media pull #2 #5 [--out ./.aigc-review]', {
      exitCode: 2,
      code: 'MISSING_ARG',
    });
  }

  const ctx = requireProjectContext(global);
  const client = new ApiClient(ctx);
  const inspected = await client.requestJson('GET', wfPath(ctx.projectId, '/inspect'), {
    query: { ids: positionals.join(',') },
  });
  const items = normalizeInspectItems(inspected);
  if (items.length === 0) {
    throw new CliError(`未找到匹配节点: ${positionals.join(', ')}`, { exitCode: 2, code: 'NOT_FOUND' });
  }

  const outDir = path.resolve(flags.out || path.join('.aigc-review', String(ctx.projectId)));
  const thumbWidth = flags.thumb ? parseIntFlag(flags.thumb, '--thumb') : undefined;
  const downloaded = [];

  for (const item of items) {
    const fileRef = item.outputFileRef || item.fileRef;
    if (!fileRef) {
      downloaded.push({
        shortId: item.shortId || null,
        nodeId: item.id || item.nodeId || null,
        key: item.key || null,
        title: item.title || '',
        ok: false,
        error: '该节点尚无已生成媒体输出',
      });
      continue;
    }
    const shortTag = sanitizeFilename(String(item.shortId || item.id || 'node').replace(/^#/, 'n'), 'node');
    const nameTag = sanitizeFilename(item.key || item.title || 'media', 'media');
    const hash = shortHash(`${fileRef}:${item.jobId || ''}:${thumbWidth || ''}`);
    const thumbTag = thumbWidth ? `_w${thumbWidth}` : '';
    const ext = guessExtFromRef(fileRef);
    const filename = `${shortTag}_${nameTag}_${hash}${thumbTag}${ext}`;
    const targetPath = path.join(outDir, filename);

    const apiPath = `/api/files/${String(fileRef).replace(/^\/+/, '')}`;
    const dl = await client.downloadToFile('GET', apiPath, targetPath, {
      query: thumbWidth ? { w: thumbWidth } : undefined,
    });
    downloaded.push({
      shortId: item.shortId || null,
      nodeId: item.id || item.nodeId || null,
      key: item.key || null,
      title: item.title || '',
      fileRef,
      path: dl.path,
      bytes: dl.bytes,
      contentType: dl.contentType,
      ok: true,
    });
  }

  output(global, { outDir, files: downloaded }, (d) =>
    d.files
      .map((f) =>
        f.ok
          ? `${f.shortId || f.nodeId} 「${f.title}」 -> ${f.path} (${f.bytes} bytes)`
          : `${f.shortId || f.nodeId} 「${f.title}」 -> ❌ ${f.error}`
      )
      .join('\n')
  );
}

async function handleAsset(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.asset);
    return;
  }
  if (sub !== 'push') {
    throw new CliError(`未知 asset 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
  }
  const { flags, positionals } = parseCommandArgs(argv, {
    strings: ['title', 'group', 'connect', 'key'],
    booleans: ['ephemeral', 'no-focus'],
  });
  const localFile = positionals[0];
  if (!localFile) {
    throw new CliError('请指定本地文件路径: aigc asset push <localFile> [--group g1] [--connect #5:refImage]', {
      exitCode: 2,
      code: 'MISSING_ARG',
    });
  }

  const ctx = requireProjectContext(global);
  const client = new ApiClient(ctx);
  const uploadPath = flags.ephemeral ? wsPath(ctx.projectId, '/upload-ephemeral') : wsPath(ctx.projectId, '/upload');
  const uploaded = await client.uploadFile(uploadPath, localFile);
  const fileRef = extractFileRefFromUpload(uploaded);
  if (!fileRef) {
    throw new CliError('上传成功但服务端未返回 fileRef', { exitCode: 1, code: 'UPLOAD_NO_FILEREF', detail: uploaded });
  }

  const title = flags.title || path.basename(localFile);
  const mediaKind = guessMediaKindFromFile(localFile);
  const attachKey = flags.key || `asset_${shortHash(`${fileRef}:${Date.now()}`)}`;
  const attachOp = {
    op: 'attach_asset',
    key: attachKey,
    fileRef,
    title,
    mediaKind,
  };
  if (!flags.ephemeral && uploaded?.id) {
    attachOp.vaultNodeId = uploaded.id;
  }
  if (flags.group) {
    attachOp.groupId = flags.group;
  }

  const ops = [attachOp];
  if (flags.connect) {
    // Format: <target>:<slot>
    const idx = flags.connect.lastIndexOf(':');
    if (idx <= 0 || idx === flags.connect.length - 1) {
      throw new CliError(`--connect 格式应为 <target>:<slot>（如 #5:refImage），收到: ${flags.connect}`, {
        exitCode: 2,
        code: 'INVALID_ARG',
      });
    }
    const target = flags.connect.slice(0, idx).trim();
    const { slot } = parseEdgeSpec(`${attachKey}:${flags.connect.slice(idx + 1).trim()}`, '--connect');
    ops.push({
      op: 'set_edges',
      target,
      mode: 'add',
      inputs: [{ source: attachKey, slot }],
    });
  }

  const opRes = await client.requestJson('POST', wfPath(ctx.projectId, '/ops'), {
    body: { focus: !flags['no-focus'], ops },
  });

  const out = {
    fileRef,
    ephemeral: Boolean(flags.ephemeral),
    vaultNodeId: !flags.ephemeral ? (uploaded?.id ?? null) : null,
    key: attachKey,
    version: opRes.version ?? null,
    node: opRes.keyMap?.[attachKey] ?? null,
  };
  output(global, out, (d) =>
    `已上传并挂入画布: ${title} (${d.node?.shortId || d.key}, fileRef=${d.fileRef}, v${d.version ?? '-'})`
  );
}

async function handleTimeline(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.timeline);
    return;
  }
  const ctx = requireProjectContext(global);
  const client = new ApiClient(ctx);

  if (sub === 'list') {
    const digest = await client.requestJson('GET', wfPath(ctx.projectId, '/digest'));
    const edits = Array.isArray(digest?.edits) ? digest.edits : [];
    output(global, edits, (rows) => {
      if (rows.length === 0) return '暂无剪辑工程';
      return rows
        .map((e) => `[${e.editId}] ${e.title} (${e.clipCount ?? 0} 片段, ${e.totalDurationSec ?? 0}s)`)
        .join('\n');
    });
    return;
  }

  if (sub === 'build') {
    const { flags, positionals } = parseCommandArgs(argv, {
      strings: ['group', 'ratio', 'fps'],
      multi: ['from', 'audio'],
      booleans: ['render-to-canvas'],
    });
    const title = positionals[0];
    if (!title) {
      throw new CliError('请提供剪辑工程标题: aigc timeline build <title> --from #5,#6 [--ratio 16:9]', {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }
    const targets = [...flags.from, ...positionals.slice(1)]
      .flatMap((v) => v.split(',').map((s) => s.trim()).filter(Boolean));
    const audioTargets = flags.audio.flatMap((v) => v.split(',').map((s) => s.trim()).filter(Boolean));
    if (targets.length === 0 && !flags.group) {
      throw new CliError('请指定 --from <ids...> 或 --group <gN>', { exitCode: 2, code: 'MISSING_ARG' });
    }
    const body = {
      title,
      targets,
      aspectRatio: flags.ratio || '16:9',
      fps: flags.fps !== undefined ? parseIntFlag(flags.fps, '--fps') : 24,
    };
    if (flags.group) body.groupId = flags.group;
    if (audioTargets.length > 0) body.audioTargets = audioTargets;

    const res = await client.requestJson('POST', wfPath(ctx.projectId, '/build-timeline'), { body });
    let rendered = null;
    if (flags['render-to-canvas'] && res?.editId) {
      rendered = await client.requestJson('POST', wsPath(ctx.projectId, `/edits/${encodeURIComponent(res.editId)}/render-to-canvas`));
    }
    const out = rendered ? { ...res, rendered } : res;
    output(global, out, (d) =>
      `已创建剪辑工程 [${d.editId}] ${d.title} (${d.clipCount ?? 0} 片段, 总时长 ${d.totalDurationSec ?? 0}s)`
    );
    return;
  }

  throw new CliError(`未知 timeline 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

async function handleExport(sub, argv, global) {
  if (!sub || global.help) {
    process.stdout.write(GROUP_HELP.export);
    return;
  }
  const ctx = requireProjectContext(global);
  const client = new ApiClient(ctx);

  if (sub === 'mp4' || sub === 'jianying') {
    const { flags, positionals } = parseCommandArgs(argv, {
      strings: ['out'],
      aliases: { o: 'out' },
    });
    const editId = positionals[0];
    if (!editId) {
      throw new CliError(`请指定剪辑工程 ID: aigc export ${sub} <editId> --out <文件路径>`, {
        exitCode: 2,
        code: 'MISSING_ARG',
      });
    }
    const defaultName = sub === 'mp4' ? `./deliver/film_${editId}.mp4` : `./deliver/jianying_${editId}.zip`;
    const outFile = flags.out || defaultName;
    const apiPath =
      sub === 'mp4'
        ? wsPath(ctx.projectId, `/edits/${encodeURIComponent(editId)}/export-video`)
        : wsPath(ctx.projectId, `/edits/${encodeURIComponent(editId)}/export-jianying`);
    const dl = await client.downloadToFile('POST', apiPath, outFile);
    output(global, { type: sub, editId, ...dl }, (d) => `导出完成 (${d.type}): ${d.path} (${d.bytes} bytes)`);
    return;
  }

  if (sub === 'project') {
    const { flags } = parseCommandArgs(argv, {
      strings: ['out'],
      aliases: { o: 'out' },
    });
    const outFile = flags.out || `./deliver/project_${ctx.projectId}_bundle.zip`;
    const dl = await client.downloadToFile('GET', wsPath(ctx.projectId, '/export-project'), outFile);
    output(global, { type: 'project', projectId: ctx.projectId, ...dl }, (d) =>
      `项目打包导出完成: ${d.path} (${d.bytes} bytes)`
    );
    return;
  }

  throw new CliError(`未知 export 子命令: ${sub}`, { exitCode: 2, code: 'UNKNOWN_COMMAND' });
}

/**
 * Main CLI command dispatcher.
 * @param {string[]} rest
 * @param {{ json: boolean, help: boolean, version: boolean, profile?: string, project?: string, url?: string }} global
 */
export async function dispatchCommand(rest, global) {
  if (global.version && rest.length === 0) {
    output(global, { name: 'aigc-cli', version: '1.0.0' }, (d) => `${d.name} ${d.version}`);
    return;
  }
  const [cmd, ...args] = rest;
  if (!cmd || (cmd === 'help' && args.length === 0)) {
    process.stdout.write(ROOT_HELP);
    return;
  }
  if (cmd === 'help') {
    const helpText = GROUP_HELP[args[0]] || ROOT_HELP;
    process.stdout.write(helpText);
    return;
  }

  switch (cmd) {
    case 'auth':
      return handleAuth(args[0], args.slice(1), global);
    case 'project':
      return handleProject(args[0], args.slice(1), global);
    case 'catalog':
      return handleCatalog(args[0], args.slice(1), global);
    case 'canvas':
      return handleCanvas(args[0], args.slice(1), global);
    case 'node':
      return handleNode(args[0], args.slice(1), global);
    case 'run':
      return handleRun(args, global);
    case 'job':
      return handleJob(args[0], args.slice(1), global);
    case 'media':
      return handleMedia(args[0], args.slice(1), global);
    case 'asset':
      return handleAsset(args[0], args.slice(1), global);
    case 'timeline':
      return handleTimeline(args[0], args.slice(1), global);
    case 'export':
      return handleExport(args[0], args.slice(1), global);
    default:
      throw new CliError(`未知命令: ${cmd}（运行 aigc --help 查看全部命令）`, {
        exitCode: 2,
        code: 'UNKNOWN_COMMAND',
      });
  }
}
