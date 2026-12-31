import path from 'node:path';
import { CliError, readUtf8File, stripBom } from './utils.mjs';
import { parseYaml } from './yaml.mjs';

export const CANONICAL_SLOTS = new Set([
  'startFrame',
  'endFrame',
  'refImage',
  'baseImage',
  'refStyle',
  'srcVideo',
  'refVideo',
  'refAudio',
]);

export const ALLOWED_VIDEO_PROCESS_SUBTOOLS = new Set(['edit', 'enhance']);
export const FORBIDDEN_VIDEO_PROCESS_SUBTOOLS = new Set(['lipsync', 'character_drive', 'crop']);

/**
 * Validate a slot name against the 8 canonical Flow slots.
 * @param {string} slot
 * @param {string} [context]
 */
export function validateSlot(slot, context = '') {
  const s = String(slot ?? '').trim();
  const prefix = context ? `${context}: ` : '';
  if (!s) {
    throw new CliError(`${prefix}连线槽位不能为空，允许值: ${[...CANONICAL_SLOTS].join(', ')}`, {
      exitCode: 2,
      code: 'INVALID_SLOT',
    });
  }
  if (s === 'audio') {
    throw new CliError(`${prefix}不支持槽位 "audio"，请改用规范槽位 "refAudio"`, {
      exitCode: 2,
      code: 'INVALID_SLOT',
    });
  }
  if (!CANONICAL_SLOTS.has(s)) {
    throw new CliError(
      `${prefix}非法槽位 "${s}"，仅允许: ${[...CANONICAL_SLOTS].join(', ')}`,
      { exitCode: 2, code: 'INVALID_SLOT' }
    );
  }
  return s;
}

/**
 * Validate toolId + subTool against platform truthful capability boundaries.
 * @param {string|undefined} toolId
 * @param {string|undefined} subTool
 * @param {string} [context]
 */
export function validateToolSubTool(toolId, subTool, context = '') {
  const prefix = context ? `${context}: ` : '';
  if (toolId === 'video.process') {
    const st = String(subTool ?? '').trim();
    if (!st) {
      throw new CliError(`${prefix}video.process 必须指定 subTool（仅允许 edit 或 enhance）`, {
        exitCode: 2,
        code: 'INVALID_SUBTOOL',
      });
    }
    if (!ALLOWED_VIDEO_PROCESS_SUBTOOLS.has(st)) {
      throw new CliError(
        `${prefix}video.process 不支持 subTool "${st}"（平台仅开放 edit / enhance，严禁建假节点）`,
        { exitCode: 2, code: 'INVALID_SUBTOOL' }
      );
    }
  }
  if (toolId === 'video.crop') {
    throw new CliError(`${prefix}平台不支持 video.crop 节点`, {
      exitCode: 2,
      code: 'INVALID_TOOL',
    });
  }
}

/**
 * Parse shorthand `"src:slot"` edge string.
 * Splits at the LAST colon so keys containing colons still work cleanly.
 */
export function parseEdgeSpec(spec, context = '') {
  const raw = String(spec ?? '').trim();
  const idx = raw.lastIndexOf(':');
  if (idx <= 0 || idx === raw.length - 1) {
    throw new CliError(`${context ? `${context}: ` : ''}连线格式应为 <source>:<slot>（例如 #2:refImage），收到: ${raw}`, {
      exitCode: 2,
      code: 'INVALID_EDGE',
    });
  }
  const source = raw.slice(0, idx).trim();
  const slot = validateSlot(raw.slice(idx + 1).trim(), context);
  return { source, slot };
}

function normalizeInputEntry(entry, context) {
  if (typeof entry === 'string') {
    return parseEdgeSpec(entry, context);
  }
  if (entry && typeof entry === 'object') {
    const source = String(entry.source ?? entry.from ?? '').trim();
    if (!source) {
      throw new CliError(`${context}: input 缺少 source 字段`, { exitCode: 2, code: 'INVALID_BLUEPRINT' });
    }
    const slot = validateSlot(entry.slot, context);
    return { source, slot };
  }
  throw new CliError(`${context}: input 必须为 { source, slot } 对象或 "source:slot" 字符串`, {
    exitCode: 2,
    code: 'INVALID_BLUEPRINT',
  });
}

function resolveExternalFileField(obj, field, fileField, baseDir, context) {
  if (obj[fileField] === undefined || obj[fileField] === null || obj[fileField] === '') {
    return obj[field];
  }
  const relPath = String(obj[fileField]);
  const fullPath = path.isAbsolute(relPath) ? relPath : path.resolve(baseDir, relPath);
  try {
    return readUtf8File(fullPath);
  } catch (err) {
    throw new CliError(`${context}: 无法读取 ${fileField} (${relPath}): ${err.message}`, {
      exitCode: 2,
      code: 'BLUEPRINT_FILE_MISSING',
    });
  }
}

/**
 * Parse raw blueprint text (JSON or strict Blueprint YAML subset).
 * @param {string} rawText
 * @param {{ filePath?: string }} [opts]
 */
export function parseBlueprintText(rawText, opts = {}) {
  const cleaned = stripBom(rawText);
  const ext = opts.filePath ? path.extname(opts.filePath).toLowerCase() : '';
  const trimmed = cleaned.trim();
  if (!trimmed) {
    throw new CliError('蓝图文件为空', { exitCode: 2, code: 'EMPTY_BLUEPRINT' });
  }

  const shouldUseJson = ext === '.json' || (ext !== '.yaml' && ext !== '.yml' && (trimmed.startsWith('{') || trimmed.startsWith('[')));
  if (shouldUseJson) {
    try {
      const parsed = JSON.parse(cleaned);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('顶层必须为 JSON 对象');
      }
      return parsed;
    } catch (err) {
      throw new CliError(`JSON 蓝图解析失败: ${err.message}`, {
        exitCode: 2,
        code: 'JSON_PARSE_ERROR',
      });
    }
  }

  const parsed = parseYaml(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new CliError('YAML 蓝图顶层必须为对象映射', {
      exitCode: 2,
      code: 'YAML_PARSE_ERROR',
    });
  }
  return parsed;
}

/**
 * Compile a Blueprint object (or raw ops object) into the exact payload for
 * `POST /api/workshop/projects/{projectId}/workspace/workflow/ops`.
 *
 * @param {Record<string, any>} bp
 * @param {{ baseDir?: string, focusOverride?: boolean, createSnapshotOverride?: boolean, snapshotLabelOverride?: string, expectedVersionOverride?: number }} [opts]
 */
export function compileBlueprintToOps(bp, opts = {}) {
  const baseDir = opts.baseDir || process.cwd();
  const payload = {};

  if (opts.expectedVersionOverride !== undefined) {
    payload.expectedVersion = opts.expectedVersionOverride;
  } else if (bp.expectedVersion !== undefined) {
    payload.expectedVersion = Number(bp.expectedVersion);
  }

  if (opts.snapshotLabelOverride !== undefined) {
    payload.snapshotLabel = opts.snapshotLabelOverride;
  } else if (bp.snapshotLabel !== undefined) {
    payload.snapshotLabel = String(bp.snapshotLabel);
  }

  if (opts.focusOverride !== undefined) {
    payload.focus = opts.focusOverride;
  } else if (bp.focus !== undefined) {
    payload.focus = Boolean(bp.focus);
  } else {
    payload.focus = true;
  }

  if (opts.createSnapshotOverride !== undefined) {
    payload.createSnapshot = opts.createSnapshotOverride;
  } else if (bp.createSnapshot !== undefined) {
    payload.createSnapshot = Boolean(bp.createSnapshot);
  }

  // Mode 1: Raw ops passthrough (still validated & expands contentFile/promptFile)
  if (Array.isArray(bp.ops)) {
    const ops = bp.ops.map((rawOp, idx) => {
      if (!rawOp || typeof rawOp !== 'object' || !rawOp.op) {
        throw new CliError(`ops[${idx}] 缺少 op 字段`, { exitCode: 2, code: 'INVALID_BLUEPRINT' });
      }
      const ctx = `ops[${idx}](${rawOp.op})`;
      const op = { ...rawOp };
      if (op.op === 'upsert_node') {
        validateToolSubTool(op.toolId, op.subTool, ctx);
        if (op.contentFile !== undefined) {
          op.content = resolveExternalFileField(op, 'content', 'contentFile', baseDir, ctx);
          delete op.contentFile;
        }
        if (op.promptFile !== undefined) {
          op.prompt = resolveExternalFileField(op, 'prompt', 'promptFile', baseDir, ctx);
          delete op.promptFile;
        }
        const rawSkills = op.skills ?? op.skillIds;
        if (rawSkills !== undefined) {
          op.skills = Array.isArray(rawSkills) ? rawSkills.map(String) : [String(rawSkills)];
          delete op.skillIds;
        }
      } else if (op.op === 'set_edges' && Array.isArray(op.inputs)) {
        op.inputs = op.inputs.map((inp) => normalizeInputEntry(inp, ctx));
      }
      return op;
    });
    if (ops.length === 0) {
      throw new CliError('蓝图 ops 数组不能为空', { exitCode: 2, code: 'EMPTY_BLUEPRINT' });
    }
    payload.ops = ops;
    return payload;
  }

  // Mode 2: Declarative Blueprint (`groups`, `nodes`, `deletes`)
  const ops = [];
  const edgeOps = [];

  if (bp.groups !== undefined) {
    if (!Array.isArray(bp.groups)) {
      throw new CliError('蓝图 groups 必须为数组', { exitCode: 2, code: 'INVALID_BLUEPRINT' });
    }
    bp.groups.forEach((g, idx) => {
      const ctx = `groups[${idx}]`;
      if (!g || typeof g !== 'object') {
        throw new CliError(`${ctx} 必须为对象`, { exitCode: 2, code: 'INVALID_BLUEPRINT' });
      }
      if (!g.key && !g.id && !g.label) {
        throw new CliError(`${ctx} 至少需要提供 key / id / label 之一`, { exitCode: 2, code: 'INVALID_BLUEPRINT' });
      }
      const op = { op: 'upsert_group' };
      if (g.key !== undefined) op.key = String(g.key);
      if (g.id !== undefined) op.id = String(g.id);
      if (g.label !== undefined) op.label = String(g.label);
      if (g.layout !== undefined) op.layout = String(g.layout);
      if (g.surface !== undefined) op.surface = String(g.surface);
      if (g.collapsed !== undefined) op.collapsed = Boolean(g.collapsed);
      ops.push(op);
    });
  }

  if (bp.nodes !== undefined) {
    if (!Array.isArray(bp.nodes)) {
      throw new CliError('蓝图 nodes 必须为数组', { exitCode: 2, code: 'INVALID_BLUEPRINT' });
    }
    bp.nodes.forEach((n, idx) => {
      const ctx = `nodes[${idx}](${n?.key || n?.id || n?.title || idx})`;
      if (!n || typeof n !== 'object') {
        throw new CliError(`${ctx} 必须为对象`, { exitCode: 2, code: 'INVALID_BLUEPRINT' });
      }
      validateToolSubTool(n.toolId, n.subTool, ctx);

      const content = resolveExternalFileField(n, 'content', 'contentFile', baseDir, ctx);
      const prompt = resolveExternalFileField(n, 'prompt', 'promptFile', baseDir, ctx);

      const op = { op: 'upsert_node' };
      if (n.key !== undefined) op.key = String(n.key);
      if (n.id !== undefined) op.id = String(n.id);
      if (n.groupKey !== undefined || n.group !== undefined) {
        op.groupKey = String(n.groupKey ?? n.group);
      }
      if (n.groupId !== undefined) op.groupId = String(n.groupId);
      if (n.toolId !== undefined) op.toolId = String(n.toolId);
      if (n.subTool !== undefined) op.subTool = String(n.subTool);
      if (n.docKind !== undefined) op.docKind = String(n.docKind);
      if (n.title !== undefined) op.title = String(n.title);
      if (content !== undefined) op.content = String(content);
      if (prompt !== undefined) op.prompt = String(prompt);
      if (n.model !== undefined) op.model = String(n.model);
      if (n.ratio !== undefined) op.ratio = String(n.ratio);
      if (n.resolution !== undefined) op.resolution = String(n.resolution);
      if (n.durationSec !== undefined) op.durationSec = Number(n.durationSec);
      if (n.audioOn !== undefined) op.audioOn = Boolean(n.audioOn);
      if (n.scale !== undefined) op.scale = String(n.scale);
      const rawSkills = n.skills ?? n.skillIds;
      if (rawSkills !== undefined) {
        op.skills = Array.isArray(rawSkills) ? rawSkills.map(String) : [String(rawSkills)];
      }
      if (n.promptEdits !== undefined) {
        op.promptEdits = Array.isArray(n.promptEdits)
          ? n.promptEdits.map((e) =>
              e && typeof e === 'object'
                ? {
                    oldText: e.oldText ?? e.old ?? e.from ?? e.find ?? '',
                    newText: e.newText ?? e.new ?? e.to ?? e.replace ?? '',
                  }
                : e
            )
          : n.promptEdits;
      }
      if (n.keepOldCompare !== undefined) op.keepOldCompare = Boolean(n.keepOldCompare);
      if (n.extra !== undefined && typeof n.extra === 'object') op.extra = n.extra;
      ops.push(op);

      if (Array.isArray(n.inputs)) {
        const target = n.key ?? n.id;
        if (!target) {
          throw new CliError(`${ctx}: 声明了 inputs 的节点必须提供 key 或 id`, {
            exitCode: 2,
            code: 'INVALID_BLUEPRINT',
          });
        }
        edgeOps.push({
          op: 'set_edges',
          target: String(target),
          mode: String(n.inputsMode || 'replace'),
          inputs: n.inputs.map((inp) => normalizeInputEntry(inp, ctx)),
        });
      }
    });
  }

  ops.push(...edgeOps);

  if (Array.isArray(bp.deletes) && bp.deletes.length > 0) {
    ops.push({
      op: 'delete_nodes',
      targets: bp.deletes.map(String),
    });
  }

  if (ops.length === 0) {
    throw new CliError('蓝图中未包含任何 groups / nodes / deletes / ops', {
      exitCode: 2,
      code: 'EMPTY_BLUEPRINT',
    });
  }

  payload.ops = ops;
  return payload;
}

export function loadAndCompileBlueprint(filePath, rawFromStdin, opts = {}) {
  const isStdin = filePath === '-';
  const rawText = isStdin ? rawFromStdin : readUtf8File(filePath);
  const baseDir = isStdin ? process.cwd() : path.dirname(path.resolve(filePath));
  const parsed = parseBlueprintText(rawText, { filePath: isStdin ? undefined : filePath });
  return compileBlueprintToOps(parsed, { ...opts, baseDir });
}
