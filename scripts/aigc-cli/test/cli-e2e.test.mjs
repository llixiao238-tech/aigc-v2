import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_BIN = path.resolve(__dirname, '..', 'bin', 'aigc.mjs');

function runCli(args, env = {}, input = undefined) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI_BIN, ...args], {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const outChunks = [];
    const errChunks = [];
    child.stdout.on('data', (c) => outChunks.push(c));
    child.stderr.on('data', (c) => errChunks.push(c));
    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8'),
      });
    });
    if (input !== undefined) {
      child.stdin.write(input, 'utf8');
    }
    child.stdin.end();
  });
}

describe('aigc CLI end-to-end against mock backend', () => {
  let server;
  let baseUrl;
  let tmpDir;
  let configPath;
  let requests = [];
  let jobPolls = 0;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aigc-cli-e2e-'));
    configPath = path.join(tmpDir, 'config.json');

    server = http.createServer(async (req, res) => {
      const urlObj = new URL(req.url, 'http://127.0.0.1');
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const rawBody = Buffer.concat(chunks);
      const ct = req.headers['content-type'] || '';
      const jsonBody = ct.includes('application/json') && rawBody.length ? JSON.parse(rawBody.toString('utf8')) : null;

      requests.push({
        method: req.method,
        path: urlObj.pathname,
        query: Object.fromEntries(urlObj.searchParams.entries()),
        auth: req.headers.authorization || '',
        body: jsonBody,
        rawText: ct.includes('multipart/form-data') ? rawBody.toString('latin1') : undefined,
      });

      const sendJson = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(data));
      };

      // Login
      if (req.method === 'POST' && urlObj.pathname === '/api/login') {
        return sendJson(200, {
          token: 'cli-tok-90d',
          userId: 1,
          username: jsonBody.username,
          role: 'ADMIN',
          tokenBalance: 1200,
          expiresAt: '2027-03-30T00:00:00Z',
          ttlSeconds: 7776000,
        });
      }

      // Require bearer auth for all other endpoints
      if (req.headers.authorization !== 'Bearer cli-tok-90d') {
        return sendJson(401, { code: 'UNAUTHORIZED', message: '未登录' });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/account/token/overview') {
        return sendJson(200, { balance: 1200 });
      }
      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/projects') {
        return sendJson(200, [{ id: 42, name: '赛博雨夜茶馆', aspectRatio: 'RATIO_16_9', updatedAt: '2026-12-30' }]);
      }
      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects') {
        return sendJson(200, { id: 42, name: jsonBody.name, aspectRatio: jsonBody.aspectRatio });
      }
      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/projects/42') {
        return sendJson(200, { id: 42, name: '赛博雨夜茶馆', aspectRatio: 'RATIO_16_9' });
      }
      if (req.method === 'GET' && urlObj.pathname === '/api/models') {
        return sendJson(200, {
          platform: [
            { id: 'doubao-seedream-5-5', label: 'Seedream 5.5', modality: 'IMAGE', resolutions: ['1K', '2K'], default: true },
            { id: 'doubao-seedance-2-6', label: 'Seedance 2.6', modality: 'VIDEO', resolutions: ['720P', '1080P'], durations: [5, 10] },
          ],
          custom: [],
        });
      }
      if (req.method === 'GET' && urlObj.pathname === '/api/skills') {
        return sendJson(200, { items: [{ externalId: 'sk_noir', name: '霓虹雨夜', skillType: 'STYLE', summary: '青橙对比湿滑质感' }] });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/projects/42/workspace/workflow/digest') {
        return sendJson(200, {
          project: { id: 42, name: '赛博雨夜茶馆', version: 7 },
          credits: 1200,
          groups: [{ shortId: 'g1', id: 'grp-1', key: 'g_ep1', label: '第1集', memberShortIds: ['#1', '#2'] }],
          nodes: [
            { shortId: '#1', id: 'n-1', key: 'doc_script', type: 'source', kind: 'DOCUMENT', docKind: 'doc', title: '剧本', status: 'done' },
            { shortId: '#2', id: 'n-2', key: 's01_img', type: 'tool', toolId: 'image.generate', title: 'S01 首帧', status: 'done', outputFileRef: 'proj42/s01.png' },
          ],
          edits: [{ editId: 88, title: '主剪辑', clipCount: 2, totalDurationSec: 10 }],
        });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/projects/42/workspace/workflow/inspect') {
        return sendJson(200, {
          items: [
            {
              shortId: '#2',
              id: 'n-2',
              key: 's01_img',
              title: 'S01 首帧',
              outputFileRef: 'proj42/s01.png',
              jobId: 501,
              prompt: '雨夜茶馆全景',
            },
          ],
        });
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects/42/workspace/workflow/ops') {
        if (jsonBody?.expectedVersion === 999) {
          return sendJson(409, {
            code: 'CONFLICT',
            message: '画布版本冲突',
            detail: { currentVersion: 7, expectedVersion: 999 },
          });
        }
        return sendJson(200, {
          version: 8,
          summary: '更新 2 张卡',
          snapshotId: 101,
          keyMap: { s01_img: { id: 'n-2', shortId: '#2' }, asset_hero: { id: 'n-9', shortId: '#9' } },
        });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/projects/42/workspace/workflow/versions') {
        return sendJson(200, [{ id: 101, label: '反重力铺板', triggerType: 'EXTERNAL_AGENT', createdAt: '2026-12-30' }]);
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects/42/workspace/workflow/versions/101/restore') {
        return sendJson(200, { version: 9, restoredFrom: 101 });
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects/42/workspace/workflow/run-nodes') {
        if (jsonBody?.targets?.includes('#broke')) {
          return sendJson(402, {
            code: 'INSUFFICIENT_CREDITS',
            message: '积分不足',
            detail: { required: 5000, balance: 1200 },
          });
        }
        if (jsonBody?.dryRun) {
          return sendJson(200, {
            dryRun: true,
            totalCredits: 12,
            balance: 1200,
            sufficient: true,
            blockers: [],
            items: [
              { shortId: '#2', nodeId: 'n-2', key: 's01_img', title: 'S01 首帧', model: 'doubao-seedream-5-5', ratio: '16:9', resolution: '2K', refCount: 1, estimatedCredits: 12, ready: true },
            ],
          });
        }
        return sendJson(200, {
          dryRun: false,
          submitted: [{ shortId: '#2', nodeId: 'n-2', key: 's01_img', title: 'S01 首帧', jobId: 501, status: 'PENDING' }],
        });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/jobs/501') {
        jobPolls++;
        return sendJson(200, {
          id: 501,
          status: jobPolls >= 2 ? 'SUCCEEDED' : 'RUNNING',
          result: jobPolls >= 2 ? JSON.stringify({ fileRef: 'proj42/s01.png', url: '/api/files/proj42/s01.png' }) : null,
          error: null,
        });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/jobs/502') {
        return sendJson(200, {
          id: 502,
          status: 'FAILED',
          result: null,
          error: '上游生成超时',
        });
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/jobs/501/cancel') {
        return sendJson(200, { ok: true, status: 'CANCELLED' });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/files/proj42/s01.png') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        return res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects/42/workspace/upload-ephemeral') {
        return sendJson(200, { fileRef: 'ephemeral/hero.png', url: '/api/files/ephemeral/hero.png' });
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects/42/workspace/workflow/build-timeline') {
        return sendJson(200, { editId: 88, title: jsonBody.title, clipCount: jsonBody.targets.length, totalDurationSec: 10 });
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects/42/workspace/edits/88/export-video') {
        res.writeHead(200, { 'Content-Type': 'video/mp4' });
        return res.end(Buffer.from('FAKE_MP4_DATA'));
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/workshop/projects/42/workspace/edits/88/export-jianying') {
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        return res.end(Buffer.from('PK_JIANYING_ZIP'));
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/workshop/projects/42/workspace/export-project') {
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        return res.end(Buffer.from('PK_PROJECT_ZIP'));
      }

      return sendJson(404, { code: 'NOT_FOUND', message: `Unhandled ${req.method} ${urlObj.pathname}` });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('executes full workflow: auth -> project -> catalog -> canvas -> node -> run -> media pull -> asset push -> timeline -> export', async () => {
    const env = { AIGC_CONFIG: configPath };

    // 1. Auth login (non-interactive) & status
    let r = await runCli(['auth', 'login', '--url', baseUrl, '--user', 'director', '--password', 'secret', '--profile', 'dev', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const loginJson = JSON.parse(r.stdout);
    assert.equal(loginJson.profile, 'dev');
    assert.equal(loginJson.tokenBalance, 1200);
    assert.equal(requests.at(-1).body.clientType, 'cli');

    r = await runCli(['auth', 'status', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout).loggedIn, true);

    // 2. Project create --use & current
    r = await runCli(['project', 'create', '赛博雨夜茶馆', '--ratio', '16:9', '--use', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    assert.equal(requests.at(-1).body.aspectRatio, 'RATIO_16_9');
    assert.equal(JSON.parse(r.stdout).canvasUrl, `${baseUrl}/workshop/42`);

    r = await runCli(['project', 'current', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout).projectId, '42');

    // 3. Catalog models & skills
    r = await runCli(['catalog', 'models', '--modality', 'IMAGE', '--json'], env);
    assert.equal(r.code, 0);
    const models = JSON.parse(r.stdout);
    assert.equal(models.length, 1);
    assert.equal(models[0].id, 'doubao-seedream-5-5');

    r = await runCli(['catalog', 'skills', '--type', 'STYLE', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout)[0].id, 'sk_noir');

    // 4. Canvas digest, apply (YAML via stdin), focus, layout, snapshots, rollback
    r = await runCli(['canvas', 'digest', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout).project.version, 7);

    const bpYaml = `snapshotLabel: "测试"\nnodes:\n  - key: s01_img\n    toolId: image.generate\n    title: "S01"\n    inputs:\n      - source: "#1"\n        slot: refImage\n`;
    r = await runCli(['canvas', 'apply', '-f', '-', '--json'], env, bpYaml);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    assert.equal(JSON.parse(r.stdout).version, 8);

    // 409 CONFLICT exit code = 4
    r = await runCli(['canvas', 'apply', '-f', '-', '--expected-version', '999', '--json'], env, bpYaml);
    assert.equal(r.code, 4);
    assert.equal(JSON.parse(r.stdout).code, 'CONFLICT');

    r = await runCli(['canvas', 'focus', '#2', '--summary', '请涂抹右手', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(requests.at(-1).body.ops[0].op, 'focus_hint');
    assert.equal(requests.at(-1).body.createSnapshot, false);

    r = await runCli(['canvas', 'snapshots', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout)[0].id, 101);

    r = await runCli(['canvas', 'rollback', '101', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout).version, 9);

    // 5. Node update (--prompt-replace, --audio-on, --scale), connect, delete
    r = await runCli(['node', 'update', '#2', '--prompt-replace', '雨夜=>晴昼', '--audio-on', 'false', '--scale', '2x', '--keep-old', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const updOp = requests.at(-1).body.ops[0];
    assert.equal(updOp.audioOn, false);
    assert.equal(updOp.scale, '2x');
    assert.equal(updOp.keepOldCompare, true);
    assert.deepEqual(updOp.promptEdits, [{ oldText: '雨夜', newText: '晴昼' }]);

    r = await runCli(['node', 'connect', '#2', '--from', '#1:refImage', '--json'], env);
    assert.equal(r.code, 0);
    r = await runCli(['node', 'delete', '#9', '--json'], env);
    assert.equal(r.code, 0);

    // 6. Run --dry-run, 402 insufficient credits, run --wait
    r = await runCli(['run', '#2', '--dry-run', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout).totalCredits, 12);

    r = await runCli(['run', '#broke', '--json'], env);
    assert.equal(r.code, 5);
    assert.equal(JSON.parse(r.stdout).code, 'INSUFFICIENT_CREDITS');

    r = await runCli(['run', '#2', '--wait', '--timeout', '15', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const waitJson = JSON.parse(r.stdout);
    assert.equal(waitJson.waited, true);
    assert.equal(waitJson.submitted[0].status, 'SUCCEEDED');
    assert.equal(waitJson.submitted[0].outputFileRef, 'proj42/s01.png');

    // 7. Job status (failed GenerationJob with `error` field) & cancel
    r = await runCli(['job', 'status', '502', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const failedJob = JSON.parse(r.stdout)[0];
    assert.equal(failedJob.status, 'FAILED');
    assert.equal(failedJob.errorMsg, '上游生成超时');

    r = await runCli(['job', 'cancel', '501', '--json'], env);
    assert.equal(r.code, 0);

    // 8. Media pull with --thumb
    const reviewDir = path.join(tmpDir, 'review');
    r = await runCli(['media', 'pull', '#2', '--out', reviewDir, '--thumb', '960', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const pullJson = JSON.parse(r.stdout);
    assert.equal(pullJson.files.length, 1);
    assert.equal(pullJson.files[0].ok, true);
    assert.equal(fs.existsSync(pullJson.files[0].path), true);
    assert.match(path.basename(pullJson.files[0].path), /^n2_s01_img_[a-f0-9]{6}_w960\.png$/);

    // 9. Asset push (--ephemeral + --connect) and verify MIME Content-Type
    const sampleImg = path.join(tmpDir, 'hero.png');
    fs.writeFileSync(sampleImg, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    r = await runCli(['asset', 'push', sampleImg, '--ephemeral', '--key', 'asset_hero', '--connect', '#2:refImage', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const uploadReq = requests.find((x) => x.path.endsWith('/upload-ephemeral'));
    assert.ok(uploadReq?.rawText, 'expected multipart rawText');
    assert.match(uploadReq.rawText, /content-type:\s*image\/png/i);
    assert.doesNotMatch(uploadReq.rawText, /content-type:\s*application\/octet-stream/i);
    const pushOps = requests.at(-1).body.ops;
    assert.equal(pushOps[0].op, 'attach_asset');
    assert.equal(pushOps[1].op, 'set_edges');
    assert.equal(pushOps[1].inputs[0].slot, 'refImage');

    // 10. Timeline list & build
    r = await runCli(['timeline', 'list', '--json'], env);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(r.stdout)[0].editId, 88);

    r = await runCli(['timeline', 'build', '第1集成片', '--from', '#2', '#3', '--audio', '#4', '--ratio', '16:9', '--fps', '24', '--json'], env);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    assert.deepEqual(requests.at(-1).body.targets, ['#2', '#3']);
    assert.deepEqual(requests.at(-1).body.audioTargets, ['#4']);

    // 11. Export mp4 / jianying / project
    const mp4Path = path.join(tmpDir, 'deliver', 'film.mp4');
    const jyPath = path.join(tmpDir, 'deliver', 'film.zip');
    const projPath = path.join(tmpDir, 'deliver', 'proj.zip');
    assert.equal((await runCli(['export', 'mp4', '88', '--out', mp4Path, '--json'], env)).code, 0);
    assert.equal((await runCli(['export', 'jianying', '88', '--out', jyPath, '--json'], env)).code, 0);
    assert.equal((await runCli(['export', 'project', '--out', projPath, '--json'], env)).code, 0);
    assert.equal(fs.readFileSync(mp4Path, 'utf8'), 'FAKE_MP4_DATA');
    assert.equal(fs.readFileSync(jyPath, 'utf8'), 'PK_JIANYING_ZIP');
    assert.equal(fs.readFileSync(projPath, 'utf8'), 'PK_PROJECT_ZIP');
  });
});
