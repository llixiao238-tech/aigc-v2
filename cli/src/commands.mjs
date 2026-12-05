import fs from 'node:fs';
import path from 'node:path';
import { requireOpt, intOpt } from './args.mjs';
import { saveConfig, configPath } from './config.mjs';
import { AigcError } from './http.mjs';

const TERMINAL = new Set(['SUCCEEDED', 'FAILED', 'CANCELLED']);

/** 文本参数：--xxx 或 --xxx-file 从文件读（Agent 传长文本更方便） */
function text(options, name) {
  const fileKey = `${name}-file`;
  if (options[fileKey]) {
    const file = path.resolve(String(options[fileKey]));
    return fs.readFileSync(file, 'utf8');
  }
  if (options[name] !== undefined && options[name] !== true) {
    return String(options[name]);
  }
  return undefined;
}

function json(options, name) {
  const raw = text(options, name);
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`--${name} 不是合法 JSON：${error.message}`);
  }
}

async function waitJob(client, jobId, { timeoutSec = 600, onTick } = {}) {
  const deadline = Date.now() + timeoutSec * 1000;
  let job = null;
  while (Date.now() < deadline) {
    job = (await client.get(`/api/workshop/jobs/${jobId}`)).data;
    if (!job) {
      throw new AigcError({ code: 'NOT_FOUND', message: `任务 ${jobId} 不存在` });
    }
    if (onTick) onTick(job);
    if (TERMINAL.has(job.status)) {
      if (job.status === 'SUCCEEDED') return job;
      throw new AigcError({
        code: job.status === 'CANCELLED' ? 'JOB_CANCELLED' : 'JOB_FAILED',
        message: job.error || `任务 ${jobId} 结束于 ${job.status}`,
        retryable: job.status !== 'CANCELLED',
        hint: `可用 aigc job retry ${jobId} 重试（不重复扣费）`,
        detail: job,
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new AigcError({
    code: 'JOB_TIMEOUT',
    message: `等待任务 ${jobId} 超过 ${timeoutSec}s，任务仍在执行`,
    retryable: true,
    hint: `稍后用 aigc job get ${jobId} 再查`,
    detail: job,
  });
}

function jobSummary(job) {
  return {
    jobId: job && job.id,
    status: job && job.status,
    type: job && job.type,
    targetId: job && job.targetId,
    next: `aigc job wait ${job && job.id} --json`,
  };
}

export const commands = [
  // ---------------- 账号 ----------------
  {
    path: ['auth', 'login'],
    usage: 'aigc auth login --username <u> --password <p>',
    options: ['username', 'password', 'host'],
    async run({ client, options }) {
      const body = { username: requireOpt(options, 'username'), password: requireOpt(options, 'password') };
      const res = await client.post('/api/login', body, { idempotent: false });
      saveConfig({ host: client.host, token: res.data.token, username: res.data.username });
      return { username: res.data.username, role: res.data.role, tokenBalance: res.data.tokenBalance, savedTo: configPath() };
    },
  },
  {
    path: ['auth', 'whoami'],
    usage: 'aigc auth whoami',
    options: [],
    async run({ client }) {
      return (await client.get('/api/account/token/overview')).data;
    },
  },
  {
    path: ['auth', 'logout'],
    usage: 'aigc auth logout',
    options: [],
    async run({ client }) {
      try {
        await client.post('/api/logout', undefined, { idempotent: false });
      } catch {
        // 本地清理即可，服务端失败不阻塞
      }
      saveConfig({ token: null });
      return { loggedOut: true };
    },
  },

  // ---------------- 项目 ----------------
  {
    path: ['project', 'list'],
    usage: 'aigc project list [--name <kw>]',
    options: ['name'],
    async run({ client, options }) {
      return (await client.get('/api/workshop/projects', { name: options.name })).data;
    },
  },
  {
    path: ['project', 'create'],
    usage: 'aigc project create --name <n> [--aspect-ratio RATIO_16_9] [--show-type ANIMATION]',
    options: ['name', 'aspect-ratio', 'show-type'],
    async run({ client, options }) {
      const body = {
        name: requireOpt(options, 'name'),
        aspectRatio: options['aspect-ratio'] || 'RATIO_16_9',
        showType: options['show-type'] || 'ANIMATION',
      };
      return (await client.post('/api/workshop/projects', body)).data;
    },
  },
  {
    path: ['project', 'show'],
    usage: 'aigc project show <projectId>',
    options: [],
    async run({ client, args }) {
      return (await client.get(`/api/workshop/projects/${requireArg(args, 0, 'projectId')}`)).data;
    },
  },
  {
    path: ['project', 'context'],
    usage: 'aigc project context <projectId>',
    options: [],
    async run({ client, args }) {
      return (await client.get(`/api/workshop/projects/${requireArg(args, 0, 'projectId')}/context`)).data;
    },
  },
  {
    path: ['project', 'delete'],
    usage: 'aigc project delete <projectId>   # 移入回收站',
    options: [],
    async run({ client, args }) {
      await client.del(`/api/workshop/projects/${requireArg(args, 0, 'projectId')}`);
      return { movedToTrash: true };
    },
  },
  {
    path: ['project', 'restore'],
    usage: 'aigc project restore <projectId>',
    options: [],
    async run({ client, args }) {
      return (await client.post(`/api/workshop/projects/${requireArg(args, 0, 'projectId')}/restore`)).data;
    },
  },
  {
    path: ['project', 'purge'],
    usage: 'aigc project purge <projectId>   # 彻底删除，不可恢复',
    options: ['yes'],
    async run({ client, args, options }) {
      const id = requireArg(args, 0, 'projectId');
      if (!options.yes) throw new Error('彻底删除需要显式加 --yes');
      // 服务端要求先入回收站再彻底删除；CLI 把两步合成一步，避免调用方记顺序
      try {
        await client.del(`/api/workshop/projects/${id}`);
      } catch (error) {
        if (!(error instanceof AigcError) || error.code !== 'INVALID_STATUS') throw error;
      }
      await client.del(`/api/workshop/projects/${id}/purge`);
      return { purged: true, projectId: Number(id) };
    },
  },

  // ---------------- 大纲 ----------------
  {
    path: ['outline', 'generate'],
    usage: 'aigc outline generate --project <pid> --idea "..." [--episodes 3]',
    options: ['project', 'idea', 'idea-file', 'episodes'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      const body = {
        idea: text(options, 'idea'),
        episodeCount: intOpt(options, 'episodes', 3),
      };
      return (await client.post(`/api/workshop/projects/${pid}/outline/generate`, body)).data;
    },
  },
  {
    path: ['outline', 'evaluate'],
    usage: 'aigc outline evaluate --project <pid>',
    options: ['project'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      return (await client.post(`/api/workshop/projects/${pid}/outline/evaluate`, {})).data;
    },
  },

  // ---------------- 分集 ----------------
  {
    path: ['episode', 'list'],
    usage: 'aigc episode list --project <pid>',
    options: ['project'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      return (await client.get(`/api/workshop/projects/${pid}/episodes`)).data;
    },
  },
  {
    path: ['episode', 'create'],
    usage: 'aigc episode create --project <pid> --name "第1集" [--script <sid>]',
    options: ['project', 'name', 'script'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      const body = { name: requireOpt(options, 'name') };
      if (options.script) body.scriptId = Number(options.script);
      return (await client.post(`/api/workshop/projects/${pid}/episodes`, body)).data;
    },
  },

  // ---------------- 剧本 ----------------
  {
    path: ['script', 'list'],
    usage: 'aigc script list --project <pid> [--scope PROJECT|EPISODE] [--episode <eid>]',
    options: ['project', 'scope', 'episode'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      return (await client.get(`/api/workshop/projects/${pid}/scripts`, {
        scope: options.scope,
        episodeId: options.episode,
      })).data;
    },
  },
  {
    path: ['script', 'get'],
    usage: 'aigc script get <scriptId>',
    options: [],
    async run({ client, args }) {
      return (await client.get(`/api/workshop/scripts/${requireArg(args, 0, 'scriptId')}`)).data;
    },
  },
  {
    path: ['script', 'save'],
    usage: 'aigc script save <scriptId> --content "..." | --content-file path',
    options: ['content', 'content-file'],
    async run({ client, args, options }) {
      const id = requireArg(args, 0, 'scriptId');
      const content = text(options, 'content');
      if (content === undefined) throw new Error('缺少 --content 或 --content-file');
      return (await client.put(`/api/workshop/scripts/${id}`, { content })).data;
    },
  },
  {
    path: ['script', 'questions'],
    usage: 'aigc script questions --project <pid> --idea "..." [--mode create|continue|adapt]',
    options: ['project', 'idea', 'idea-file', 'mode'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      return (await client.post(`/api/workshop/projects/${pid}/scripts/draft-questions`, {
        idea: text(options, 'idea'),
        mode: options.mode || 'create',
      })).data;
    },
  },
  {
    path: ['script', 'draft'],
    usage: 'aigc script draft --project <pid> --idea "..." [--mode create] [--answers <json>]',
    options: ['project', 'idea', 'idea-file', 'mode', 'answers', 'answers-file'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      return (await client.post(`/api/workshop/projects/${pid}/scripts/generate-draft`, {
        idea: text(options, 'idea'),
        mode: options.mode || 'create',
        answers: json(options, 'answers'),
      })).data;
    },
  },
  {
    path: ['script', 'scriptize'],
    usage: 'aigc script scriptize --project <pid> --source-file <path> [--prompt "..."] [--episodes 1]',
    options: ['project', 'source', 'source-file', 'prompt', 'episodes'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      const body = {
        prompt: text(options, 'prompt'),
        fileContent: text(options, 'source'),
        episodeCount: intOpt(options, 'episodes', 1),
        startEpisodeNo: 1,
        syncEpisodes: true,
      };
      const res = await client.post(`/api/workshop/projects/${pid}/scripts/ai-scriptize`, body);
      return jobSummary(res.data);
    },
  },
  {
    path: ['script', 'continue'],
    usage: 'aigc script continue <scriptId> --prompt "..."',
    options: ['prompt', 'prompt-file'],
    async run({ client, args, options }) {
      const id = requireArg(args, 0, 'scriptId');
      const res = await client.post(`/api/workshop/scripts/${id}/ai-continue`, {
        prompt: text(options, 'prompt') || '',
      });
      return jobSummary(res.data);
    },
  },
  {
    path: ['script', 'extract'],
    usage: 'aigc script extract <scriptId>   # 剧本 → 主体/场景/道具',
    options: [],
    async run({ client, args }) {
      return (await client.post(`/api/workshop/scripts/${requireArg(args, 0, 'scriptId')}/extract-settings`, {})).data;
    },
  },
  {
    path: ['script', 'evaluate'],
    usage: 'aigc script evaluate <scriptId>',
    options: [],
    async run({ client, args }) {
      return (await client.post(`/api/workshop/scripts/${requireArg(args, 0, 'scriptId')}/evaluate`, {})).data;
    },
  },

  // ---------------- 分镜 ----------------
  {
    path: ['shot', 'list'],
    usage: 'aigc shot list --episode <eid>',
    options: ['episode'],
    async run({ client, options }) {
      const eid = requireOpt(options, 'episode');
      return (await client.get(`/api/workshop/episodes/${eid}/shots`)).data;
    },
  },
  {
    path: ['shot', 'plan'],
    usage: 'aigc shot plan --episode <eid> --source-file <path>   # 只读，不落库',
    options: ['episode', 'source', 'source-file'],
    async run({ client, options }) {
      const eid = requireOpt(options, 'episode');
      const sourceText = text(options, 'source');
      if (!sourceText) throw new Error('缺少 --source 或 --source-file');
      return (await client.post(`/api/workshop/episodes/${eid}/shots/generate-plan`, { sourceText })).data;
    },
  },
  {
    path: ['shot', 'split'],
    usage: 'aigc shot split --episode <eid> --source-file <path>   # 落库，返回 jobId',
    options: ['episode', 'source', 'source-file'],
    async run({ client, options }) {
      const eid = requireOpt(options, 'episode');
      const sourceText = text(options, 'source');
      if (!sourceText) throw new Error('缺少 --source 或 --source-file');
      const res = await client.post(`/api/workshop/episodes/${eid}/shots/ai-split`, { sourceText });
      return jobSummary(res.data);
    },
  },
  {
    path: ['shot', 'frame'],
    usage: 'aigc shot frame <shotId> [--prompt "..."]',
    options: ['prompt', 'prompt-file'],
    async run({ client, args, options }) {
      const id = requireArg(args, 0, 'shotId');
      const prompt = text(options, 'prompt');
      const res = await client.post(`/api/workshop/shots/${id}/generate-frame`, prompt ? { prompt } : {});
      return jobSummary(res.data);
    },
  },
  {
    path: ['shot', 'video'],
    usage: 'aigc shot video <shotId> [--prompt "..."]',
    options: ['prompt', 'prompt-file'],
    async run({ client, args, options }) {
      const id = requireArg(args, 0, 'shotId');
      const prompt = text(options, 'prompt');
      const res = await client.post(`/api/workshop/shots/${id}/generate-video`, prompt ? { prompt } : {});
      return jobSummary(res.data);
    },
  },
  {
    path: ['shot', 'outputs'],
    usage: 'aigc shot outputs <shotId>',
    options: [],
    async run({ client, args }) {
      return (await client.get(`/api/workshop/shots/${requireArg(args, 0, 'shotId')}/outputs`)).data;
    },
  },

  // ---------------- 主体 ----------------
  {
    path: ['setting', 'list'],
    usage: 'aigc setting list --project <pid>',
    options: ['project'],
    async run({ client, options }) {
      const pid = requireOpt(options, 'project');
      return (await client.get(`/api/workshop/projects/${pid}/settings`)).data;
    },
  },
  {
    path: ['setting', 'image'],
    usage: 'aigc setting image <settingId> [--prompt "..."]',
    options: ['prompt', 'prompt-file'],
    async run({ client, args, options }) {
      const id = requireArg(args, 0, 'settingId');
      const prompt = text(options, 'prompt');
      const res = await client.post(`/api/workshop/projects/settings/${id}/generate-image`,
        prompt ? { prompt } : {});
      return jobSummary(res.data);
    },
  },

  // ---------------- 任务 ----------------
  {
    path: ['job', 'get'],
    usage: 'aigc job get <jobId>',
    options: [],
    async run({ client, args }) {
      const id = requireArg(args, 0, 'jobId');
      const job = (await client.get(`/api/workshop/jobs/${id}`)).data;
      if (!job) {
        throw new AigcError({
          code: 'NOT_FOUND',
          message: `任务 ${id} 不存在`,
          retryable: false,
          hint: '用 aigc job active 或 aigc job failed 查看任务 id',
          status: 404,
        });
      }
      return job;
    },
  },
  {
    path: ['job', 'wait'],
    usage: 'aigc job wait <jobId> [--timeout 600]',
    options: ['timeout'],
    async run({ client, args, options, log }) {
      const id = requireArg(args, 0, 'jobId');
      const timeoutSec = intOpt(options, 'timeout', 600);
      return waitJob(client, id, {
        timeoutSec,
        onTick: (job) => log(`[job ${id}] ${job.status}${job.error ? ` - ${job.error.slice(0, 120)}` : ''}`),
      });
    },
  },
  {
    path: ['job', 'active'],
    usage: 'aigc job active',
    options: [],
    async run({ client }) {
      return (await client.get('/api/workshop/jobs/mine/active')).data;
    },
  },
  {
    path: ['job', 'failed'],
    usage: 'aigc job failed [--scope mine|all]',
    options: ['scope'],
    async run({ client, options }) {
      return (await client.get('/api/workshop/jobs/failed', { scope: options.scope })).data;
    },
  },
  {
    path: ['job', 'queue'],
    usage: 'aigc job queue',
    options: [],
    async run({ client }) {
      return (await client.get('/api/workshop/jobs/queue-status')).data;
    },
  },
  {
    path: ['job', 'cancel'],
    usage: 'aigc job cancel <jobId>',
    options: [],
    async run({ client, args }) {
      return (await client.post(`/api/workshop/jobs/${requireArg(args, 0, 'jobId')}/cancel`, {})).data;
    },
  },
  {
    path: ['job', 'retry'],
    usage: 'aigc job retry <jobId>   # 复用原任务，不重复扣费',
    options: [],
    async run({ client, args }) {
      return (await client.post(`/api/workshop/jobs/${requireArg(args, 0, 'jobId')}/retry`, {})).data;
    },
  },
];

function requireArg(args, index, name) {
  const value = args[index];
  if (value === undefined || String(value).trim() === '') {
    throw new Error(`缺少参数 <${name}>`);
  }
  return value;
}

export function findCommand(args) {
  let best = null;
  for (const command of commands) {
    const { path: parts } = command;
    if (parts.length > args.length) continue;
    const matches = parts.every((part, index) => part === args[index]);
    if (matches && (!best || parts.length > best.path.length)) {
      best = command;
    }
  }
  return best;
}
