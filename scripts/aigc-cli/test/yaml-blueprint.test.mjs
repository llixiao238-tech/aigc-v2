import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseYaml } from '../src/yaml.mjs';
import {
  compileBlueprintToOps,
  loadAndCompileBlueprint,
  parseBlueprintText,
  parseEdgeSpec,
  validateSlot,
  validateToolSubTool,
} from '../src/blueprint.mjs';

describe('YAML subset parser (Blueprint)', () => {
  it('parses full Blueprint YAML with BOM, Chinese colons, #2 shortIds, 16:9 ratio, and Markdown tables', () => {
    const yaml = `\uFEFF# 顶层注释
snapshotLabel: "铺设赛博茶馆第1集分镜" # 行尾注释
focus: true
groups:
  - key: g_ep1
    label: "第1集：雨夜茶馆"
    layout: grid
nodes:
  - key: doc_script
    group: g_ep1
    toolId: text.note
    docKind: doc
    title: "第1集剧本"
    content: |
      # 第一场 雨夜茶馆·内·夜
      旁白: 霓虹雨滴敲打旧木窗格...
  - key: tbl_shots
    group: g_ep1
    toolId: text.note
    docKind: table
    title: "分镜表"
    content: |-
      | 镜号 | 景别 | 画面内容 |
      |---|---|---|
      | S01 | 全景 | 霓虹雨夜老茶馆 |
  - key: s01_img
    group: g_ep1
    toolId: image.generate
    title: "S01 首帧"
    ratio: 16:9
    resolution: 2K
    durationSec: 5
    audioOn: false
    prompt: "镜头: 缓推，赛博雨夜茶馆，主色 #3a82f6"
    inputs:
      - source: "#2"
        slot: refImage
      - source: #3
        slot: refStyle
deletes: ["#9", "#10"]
`;
    const parsed = parseYaml(yaml);
    assert.equal(parsed.snapshotLabel, '铺设赛博茶馆第1集分镜');
    assert.equal(parsed.focus, true);
    assert.equal(parsed.groups.length, 1);
    assert.equal(parsed.groups[0].label, '第1集：雨夜茶馆');
    assert.equal(parsed.nodes.length, 3);
    assert.match(parsed.nodes[0].content, /^# 第一场 雨夜茶馆·内·夜\n旁白: 霓虹雨滴/);
    assert.equal(parsed.nodes[1].content.endsWith('\n'), false);
    assert.equal(parsed.nodes[2].ratio, '16:9');
    assert.equal(parsed.nodes[2].durationSec, 5);
    assert.equal(parsed.nodes[2].audioOn, false);
    assert.equal(parsed.nodes[2].inputs[0].source, '#2');
    assert.equal(parsed.nodes[2].inputs[1].source, '#3');
    assert.deepEqual(parsed.deletes, ['#9', '#10']);
  });

  it('supports folded block scalar (>) and 0-indent sequences under mapping keys', () => {
    const yaml = `
nodes:
- key: a
  prompt: >-
    第一句画面描述
    第二句继续接上

    另起一段
`;
    const parsed = parseYaml(yaml);
    assert.equal(parsed.nodes.length, 1);
    assert.equal(parsed.nodes[0].prompt, '第一句画面描述 第二句继续接上\n\n另起一段');
  });

  it('fails fast with exact line numbers on tabs, anchors, and unclosed quotes', () => {
    assert.throws(
      () => parseYaml('a: 1\n\tb: 2\n'),
      (err) => err.code === 'YAML_PARSE_ERROR' && err.detail?.line === 2 && /Tab/.test(err.message)
    );
    assert.throws(
      () => parseYaml('a: 1\nb: &anchor foo\n'),
      (err) => err.code === 'YAML_PARSE_ERROR' && err.detail?.line === 2
    );
    assert.throws(
      () => parseYaml('a: 1\nb: "unclosed\n'),
      (err) => err.code === 'YAML_PARSE_ERROR' && err.detail?.line === 2
    );
  });
});

describe('Blueprint compiler & validation', () => {
  it('validates canonical 8 slots and hints refAudio when audio is used', () => {
    assert.equal(validateSlot('refAudio'), 'refAudio');
    assert.equal(validateSlot('startFrame'), 'startFrame');
    assert.throws(
      () => validateSlot('audio'),
      (err) => err.code === 'INVALID_SLOT' && err.message.includes('refAudio')
    );
    assert.throws(
      () => parseEdgeSpec('#1:badSlot'),
      (err) => err.code === 'INVALID_SLOT'
    );
  });

  it('blocks forbidden video.process subTools and allows edit/enhance', () => {
    assert.doesNotThrow(() => validateToolSubTool('video.process', 'edit'));
    assert.doesNotThrow(() => validateToolSubTool('video.process', 'enhance'));
    for (const bad of ['lipsync', 'character_drive', 'crop']) {
      assert.throws(
        () => validateToolSubTool('video.process', bad),
        (err) => err.code === 'INVALID_SUBTOOL'
      );
    }
  });

  it('expands relative contentFile & promptFile (with BOM) and compiles to /ops payload', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aigc-bp-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'script.md'), '\uFEFF# 第一场\n雨夜茶馆正文', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 's01.prompt.txt'), '\uFEFF赛博雨夜茶馆正面镜头', 'utf8');
      const bpPath = path.join(tmpDir, 'board.json');
      fs.writeFileSync(
        bpPath,
        JSON.stringify(
          {
            snapshotLabel: '测试铺板',
            groups: [{ key: 'g1', label: '第1集', layout: 'grid' }],
            nodes: [
              {
                key: 'doc1',
                group: 'g1',
                toolId: 'text.note',
                docKind: 'doc',
                title: '剧本',
                contentFile: './script.md',
              },
              {
                key: 'img1',
                group: 'g1',
                toolId: 'image.generate',
                title: '首帧',
                promptFile: './s01.prompt.txt',
                inputs: ['#2:refImage', { source: 'doc1', slot: 'refStyle' }],
              },
            ],
            deletes: ['#99'],
          },
          null,
          2
        ),
        'utf8'
      );

      const compiled = loadAndCompileBlueprint(bpPath, undefined, { focusOverride: false });
      assert.equal(compiled.focus, false);
      assert.equal(compiled.snapshotLabel, '测试铺板');
      assert.equal(compiled.ops.length, 5);
      assert.deepEqual(compiled.ops[0], { op: 'upsert_group', key: 'g1', label: '第1集', layout: 'grid' });
      assert.equal(compiled.ops[1].content, '# 第一场\n雨夜茶馆正文');
      assert.equal(compiled.ops[2].prompt, '赛博雨夜茶馆正面镜头');
      assert.deepEqual(compiled.ops[3], {
        op: 'set_edges',
        target: 'img1',
        mode: 'replace',
        inputs: [
          { source: '#2', slot: 'refImage' },
          { source: 'doc1', slot: 'refStyle' },
        ],
      });
      assert.deepEqual(compiled.ops[4], { op: 'delete_nodes', targets: ['#99'] });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('validates raw ops passthrough and normalizes skills / skillIds to op.skills', () => {
    const bad = parseBlueprintText(
      JSON.stringify({
        ops: [{ op: 'upsert_node', key: 'v1', toolId: 'video.process', subTool: 'lipsync' }],
      })
    );
    assert.throws(() => compileBlueprintToOps(bad), (err) => err.code === 'INVALID_SUBTOOL');

    const mode1 = compileBlueprintToOps({
      ops: [{ op: 'upsert_node', key: 'i1', toolId: 'image.generate', skillIds: ['sk_noir'] }],
    });
    assert.deepEqual(mode1.ops[0].skills, ['sk_noir']);
    assert.equal(mode1.ops[0].skillIds, undefined);

    const mode2 = compileBlueprintToOps({
      nodes: [
        { key: 'i1', toolId: 'image.generate', skills: ['sk_a'] },
        { key: 'i2', toolId: 'image.generate', skillIds: ['sk_b'] },
      ],
    });
    assert.deepEqual(mode2.ops[0].skills, ['sk_a']);
    assert.deepEqual(mode2.ops[1].skills, ['sk_b']);
    assert.equal(mode2.ops[1].skillIds, undefined);
  });
});
