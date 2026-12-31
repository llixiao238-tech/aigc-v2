---
name: aigc-canvas
description: >-
  Orchestrate the local/remote AIGC Platform Flow canvas end-to-end via the zero-dependency `aigc` CLI
  (script -> design -> storyboard -> image/edit -> visual QC -> video -> timeline & MP4/Jianying export).
  Use whenever the user wants to create, inspect, update, run, visually review, or export Flow canvas
  boards in a dual-screen Antigravity + browser workflow.
---

# AIGC Flow Canvas Director (`aigc` CLI)

Drive the platform's Flow canvas directly from Antigravity while the creator watches and intervenes live in the browser (`/workshop/:projectId`).

---

## 1. CLI Invocation & Windows PowerShell 5.1 Rules

- **Launcher**: Always call `scripts\aigc-cli\aigc.cmd` (or `aigc` if on PATH). Zero external dependencies; auto-uses bundled Node 20.
- **Shell Syntax**: In Windows PowerShell 5.1, separate commands with `;` (never `&&` or `||`).
- **Machine Output**: Pass `--json` whenever reading structured state (progress logs go to `stderr`, keeping `stdout` pure JSON).
- **Chinese & Multiline Safety**: Never stuff long Chinese scripts, Markdown tables, or prompts with quotes into inline PowerShell flags. Write UTF-8 files (`write_file`) and pass via `-f blueprint.json|yaml`, `--prompt-file`, `--content-file`, or Blueprint `contentFile`/`promptFile` relative paths.

### High-Frequency Command Cheat Sheet
```powershell
# Auth & Project
scripts\aigc-cli\aigc.cmd auth status --json
scripts\aigc-cli\aigc.cmd project current --json
scripts\aigc-cli\aigc.cmd project use <projectId> --json

# Live Catalog & Canvas Read
scripts\aigc-cli\aigc.cmd catalog models --modality IMAGE --json
scripts\aigc-cli\aigc.cmd canvas digest --json
scripts\aigc-cli\aigc.cmd canvas inspect #1 g1 --json

# Declarative Write & Focus
scripts\aigc-cli\aigc.cmd canvas apply -f board.json --json
scripts\aigc-cli\aigc.cmd canvas focus #4 --summary "请涂抹右手区域" --json
scripts\aigc-cli\aigc.cmd node update #4 --prompt-replace "旧词=>新词" --keep-old --json
scripts\aigc-cli\aigc.cmd node connect #5 --from #2:refImage --mode replace --json

# Cost Gate, Run & Visual QC
scripts\aigc-cli\aigc.cmd run #2 #3 --dry-run --json
scripts\aigc-cli\aigc.cmd run #2 #3 --wait --timeout 600 --json
scripts\aigc-cli\aigc.cmd media pull #2 #3 --json

# Upload, Timeline & Export
scripts\aigc-cli\aigc.cmd asset push ./ref.png --group g1 --connect #5:refImage --json
scripts\aigc-cli\aigc.cmd timeline build "第1集" --from #6 #7 --ratio 16:9 --fps 24 --json
scripts\aigc-cli\aigc.cmd export mp4 <editId> --out ./deliver/film.mp4 --json
scripts\aigc-cli\aigc.cmd export jianying <editId> --out ./deliver/film-jianying.zip --json
```

---

## 2. Dual-Screen Output Contract (Strict)

| Stage | Antigravity Chat (Director Console) | Browser Flow Canvas (Source of Truth) |
| :--- | :--- | :--- |
| **Direction** | Align premise, visual tone, cast count, length, and budget in 3–5 concise bullets. | Do not spam empty shell nodes before alignment (unless asked for parallel direction boards). |
| **Script / Table / Board** | **NEVER paste full scripts or large tables in chat.** Output a 5–8 line receipt only (board name, `#N [key]`, key wiring, next step). | Live-syncs via SSE (`graph_updated`) with gentle framing. |
| **Generation** | Present `--dry-run` cost bill (nodes, model, specs, credits, balance); submit only after confirmation. | Nodes switch to live running state and refresh outputs automatically. |
| **Visual QC** | Pull outputs locally (`media pull`), inspect with native `read_file`, report shot-by-shot pass/fail + fix proposals. | Keeps previous version side-by-side when `--keep-old` (`keepOldCompare`) is used. |
| **Manual Mask Handoff** | Point to `#N`, focus it, ask user to brush mask on canvas, resume `run` once user confirms. | User paints mask / drags / edits text directly; changes persist immediately. |

---

## 3. Mandatory Operating Discipline

1. **Read Before Write**: Run `canvas digest --json` at session start and whenever the user reports manual canvas edits. Query `catalog models --json` before picking models—never guess model IDs or prices.
2. **Auto-Open Built-in Browser on Project Create/Switch**: Whenever creating (`project create --use`) or switching (`project use`) a project (or starting a new canvas session when no canvas tab is open yet), immediately open the Flow canvas in the built-in browser (`http://localhost:5173/workshop/<projectId>` if local Vite dev server is running, otherwise `${baseUrl}/workshop/<projectId>`) via the `browser` subagent so the user sees live SSE updates side-by-side. If the page redirects to login, ask the user to sign in once in the browser pane (never pass credentials/tokens to the browser subagent).
3. **Idempotent Addressing**:
   - In Blueprints (`canvas apply`), always assign stable `key`s (persisted in `agentMeta.externalKey`) for idempotent re-applies and wiring; never rely on volatile `#N` across repeated Blueprint applies.
   - Use `#N` for quick interactive commands (`inspect`, `run`, `media pull`, `focus`, `node update`).
4. **Canonical Slots & Truthful Capabilities**:
   - Allowed edge slots (exact 8): `startFrame`, `endFrame`, `refImage`, `baseImage`, `refStyle`, `srcVideo`, `refVideo`, `refAudio` (**never** `audio`).
   - `video.process` ONLY supports `subTool: "edit"` or `"enhance"` (**never** `lipsync`, `character_drive`, or `crop`).
   - `image.process` `crop` is local-only and cannot be server-run via `run-nodes`.
5. **Cost Gate & Zero Unattended Loops**:
   - Before any credit-spending `run`, ALWAYS run `aigc run ... --dry-run --json` and obtain user confirmation (unless the user explicitly pre-authorized execution in the same message).
   - **Never** run unattended retry loops when QC fails—present concrete findings and a fix plan first.
6. **Anti-White-Bear Prompts**:
   - Never write negative prohibitions (`不要...`, `避免...`, `no ...`) inside image/video generation prompts; convert every constraint into positive observable visual phrasing.

---

## 4. Blueprint Quick Pattern (JSON Primary + YAML Subset)

Prefer `.json` with `contentFile` / `promptFile` for large Chinese scripts and GFM tables (zero escaping ambiguity):

```json
{
  "snapshotLabel": "铺设第1集分镜",
  "focus": true,
  "groups": [{ "key": "g_ep1", "label": "第1集·雨夜茶馆", "layout": "grid" }],
  "nodes": [
    { "key": "doc_script", "group": "g_ep1", "toolId": "text.note", "docKind": "doc", "title": "第1集剧本", "contentFile": "./script.md" },
    { "key": "tbl_shots", "group": "g_ep1", "toolId": "text.note", "docKind": "table", "title": "分镜表", "contentFile": "./shots.md" },
    {
      "key": "s01_img", "group": "g_ep1", "toolId": "image.generate", "title": "S01 首帧",
      "model": "<from catalog models>", "ratio": "16:9", "resolution": "2K",
      "promptFile": "./s01.prompt.txt",
      "inputs": [{ "source": "char_ref", "slot": "refImage" }]
    }
  ]
}
```

---

## 5. Visual QC & Human-in-the-Loop Local Edit SOP

1. **Inspect Outputs with Your Own Eyes**:
   - Run `aigc media pull #2 #3 --json` (downloads to `./.aigc-review/<projectId>/` with collision-free hash names; add `--thumb 960` only for rapid batch contact scans, use full-res for detail QC).
   - Call native `read_file` on each returned absolute `path` (images at high resolution; videos with frames/audio) to check character consistency, hands, text artifacts, and motion continuity.
2. **Pixel-Precise Local Fix Handoff**:
   - Create/wire an `image.process` node (`subTool: "edit"`, `baseImage` connected to the target frame), call `aigc canvas focus <id> --summary "请涂抹需修复区域"`, and ask the user to brush the region on the canvas.
   - Once the user replies "好了", run `aigc run <id> --dry-run` → confirm → `aigc run <id> --wait` (the backend composites the canvas mask 1:1 automatically).
