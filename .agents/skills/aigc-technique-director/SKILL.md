---
name: aigc-technique-director
description: >-
  Reverse-engineers high-technique reference video clips (Eyecannndy, Filmsupply, Film Vibes, etc.)
  and directs original, high-dynamism 8-10s 1080p commercial showcases plus 3 orthogonal zero-redundancy
  2K reference cards via Flova CLI. Integrates deterministic video probing (LunarXuan/video-prompt-reverse),
  cinematic dramaturgy & model syntax (smixs/visual-skills), and anti-slideshow directing & QC gates
  (wuwangzhang1216/DirectorSKILL). Use whenever creating homepage showcase videos, transferring camera
  choreography from reference clips, or preventing stiff locked-tripod AI generations.
---

# AIGC Technique Director (`aigc-platform`)

Turn any short, high-technique reference clip (animated WebP or MP4) into a **dynamic, commercial-grade 8s `1080p` showcase + 3 orthogonal zero-redundancy `2K` reference assets**, published straight into `http://127.0.0.1:18900/`.

> **Core Principle**: Homepage showcases exist so creators can **study real camera language & visual craft and remake them** — NOT copy someone else's plot, and NOT watch stiff locked-tripod slideshows (`VideoInterp` on near-identical frames).

---

## Mandatory 5-Stage Pipeline

### Stage 1 — Deterministic Video Reverse-Engineering
*(Adapted from `LunarXuan/video-prompt-reverse`)*

1. Normalize the source clip (animated WebP or MP4) into a clean `1280×720` H.264 MP4 (`>= 3.2s`) and extract timestamped evidence frames + contact sheet:
   ```powershell
   python .agents/skills/aigc-technique-director/scripts/prepare_source_clip.py `
     "<source.webp|mp4>" `
     --out-mp4 "<outputs>/<slug>/source_<slug>_720p.mp4" `
     --probe-dir "<outputs>/<slug>/probe"
   ```
2. Visually inspect the contact sheet via `read_file`. Map exact timestamped **beats** and separate:
   - **Camera motion** (whip-in, Dutch roll, lateral arc, crash zoom, low-angle rise, speed ramp)
   - **Subject motion** (crouch, rise, pivot, hair/fabric whip, hand-to-prop lock)
   - **Lighting / optical energy** (dusk rim, halation, specular flash, hard shadow slice)
3. Set `intent.task_mode = "transfer"`: keep the **camera choreography, speed-ramp rhythm, shot-size jumps, and optical energy**; strip ALL original actors, faces, hairstyles, clothing, cars, locations, brands, and logos.

### Stage 2 — Technique-First Dramaturgy & Transfer Design
*(Adapted from `smixs/visual-skills` + `wuwangzhang1216/DirectorSKILL`)*

Before spending a single credit, lock `director_spec.json` passing these **5 hard director rules**:

1. **Banned Adjective Soup**: Never write `cinematic`, `stunning`, `epic`, `masterpiece`, `high quality`, `dynamic camera`. Replace every vague adjective with observable physical facts (focal feel, angle, distance, speed ramp, light vector, fabric inertia).
2. **Three-Detail Rule per Beat**: Every beat specifies:
   - **Environmental pressure** (e.g., wet concrete reflecting orange-gold horizon vs deep blue-hour sky)
   - **Physical micro-action** (e.g., right fingertips pressing titanium earcup, glossy ponytail snapping horizontally)
   - **Visual/optical motif anchor** (e.g., anodized orange-red metallic ring catching dusk rim light)
3. **Every Action Has an End State**: Never write "she moves" or "camera pushes". Write *"camera plunges low and whips upward, speed-ramping into a poised freeze-hold against the orange horizon"*.
4. **Rhythm Ladder (Setup → Technique Peak → Hero Landing)**:
   - Avoid cramming complex story plots into 8s. Structure 3–4 tight beats matching the probed reference clip (`long → whip/accelerate → pause → hero landing`).
   - Prefer **`MultiModalToVideo` (video motion-feature transfer)** over locked-tripod `VideoInterp` whenever the reference relies on explosive camera moves, shot-size jumps, or speed ramps!
5. **Zero-Redundancy Orthogonal 2K Reference Kit (Pure `TextToImage` when transferring)**:
   - **Asset 1 (`空镜`, 16:9, 2K)**: Empty stage/location matching light direction & negative space for camera arcs.
   - **Asset 2 (`人物三视图`, 16:9, 2K)**: Standard neutral light-gray studio full-body 3-view turnaround (front / pure 90° side / back, empty hands, aligned head & soles, zero dividers/text/logos).
   - **Asset 3 (`交互物体`, 1:1 or 16:9, 2K)**: Sculptural hero commercial product/prop on clean studio gray, zero brand text/logos.
   - *Never* also generate a redundant fabric card for clothing already shown on the 3-view turnaround.

### Stage 3 — Reference Kit Generation & Visual QA
- Model: **`Nano Banana 3` (`2K`)** via Flova CLI (`outputs/flova_runner.py`).
- Keep stdout (`*_result.json`) and stderr (`*_stderr.log`) strictly separate; never pass raw IDs or signed URLs in prompts; never print signed URLs.
- Visually inspect all 3 downloaded full-res PNGs (`read_file`) before video spend. Verify: zero text/logos, genuine 3-view turnaround, clean hands/edges, matching color palette. Max 1 retry per defective image.

### Stage 4 — Video Motion-Feature Transfer Generation
- Primary route: **`Kling 4.0 Reference` (`video_kling_4_reference`, `MultiModalToVideo`, `1080p`, `16:9`, `6–8s`)**:
  - Upload normalized `source_<slug>_720p.mp4` via `flova upload` as **motion/camera `feature` reference ONLY**.
  - Bind all 3 approved original `2K` images as the sole visual identity/environment/prop sources.
  - Explicitly prohibit copying ANY actor, face, hairstyle, car, location, or text from the source video.
- Fallback route (only if `video_kling_4_reference` fails or is unavailable): **`Seedance 2.6` (`video_seedance_2_6`, `MultiModalToVideo`, `1080p`, `6s`)**.
- **Verified Flova Pricing Note**: `Kling 4.0 Reference` with a reference video bills `>= 2×` output seconds (`1080p` ≈ `84cr/s`: `8s=672cr`, `6s=504cr`; `720p` ≈ `60cr/s`: `6s≈359cr`). Recommended budget default: run motion-transfer pilots at **`720p · 6s` (~359cr)** first, then upscale keepers to `1080p/2K` via `SuperResolution` only after passing 6-frame Motion QA.
- **No explicit `feature` flag needed**: If Flova warns that its API binds the video as a generic reference without exposing a `feature` parameter, accept the binding and constrain the prompt strictly to camera/motion choreography only (and always pass `from_type == "generated"` when polling project videos so the uploaded reference MP4 is never mistaken for the output).
- Budget guard: approve only within explicit user/run credit caps; revise once to `6s` if `8s` exceeds the cap.

### Stage 5 — 6-Frame Motion QA & Workbench Publishing
1. Poll Flova asynchronously (`flova project resources <pid> --types video`) until `url` is populated and `processing` is falsy.
2. Run `ffprobe` and extract **6 evenly-spaced QA frames** across the full clip duration.
3. Visually inspect ALL 6 frames via `read_file` against the **Motion & Transfer Scorecard**:
   - Real **shot-size jumps** & **camera displacement** (did it escape the locked-tripod look?)
   - **Zero source leakage** (no face/car/location/braid bleed from reference clip)
   - **Identity & prop lock** (3-view face/outfit + hero prop color/shape consistent across frames)
   - **Hands, hair & geometry** (no melted limbs, duplicate objects, or garbled text)
4. Publish atomically into `_ref_library/batch_01/generation_plan.json` (including source clip MP4, 3 original 2K refs, and final `1080p` MP4) and verify HTTP `200` / `206 Partial Content` on `http://127.0.0.1:18900/`.

---

## Bundled Local References
- `_external/director_skills/visual-skills/` — Dramaturgy, Rule of Six, Three-Detail Rule, Kling & Seedance adapters
- `_external/director_skills/LunarXuan` (`video-prompt-reverse/`) — `scripts/probe_video.py`, shot analysis contract, model compilers
- `_external/director_skills/DirectorSKILL/` — Blocking, anti-slideshow rules, coded QC failure-diagnosis manual
