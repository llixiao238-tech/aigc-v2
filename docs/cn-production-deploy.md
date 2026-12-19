# 国内正式版部署与备案切换指南

> 面向中国大陆用户访问的推荐生产方案：**境内 2核4G 轻量应用服务器（Docker Compose） + 对象存储/CDN（动静分离）**。
> 配套配置均已就位：[Dockerfile.backend](../Dockerfile.backend)、[Dockerfile.frontend](../Dockerfile.frontend)、[docker-compose.yml](../docker-compose.yml)、[nginx.conf](../nginx.conf)、[.env.example](../.env.example)、[audit-and-pack-landing.mjs](../scripts/audit-and-pack-landing.mjs)。

---

## 1. 落地页 & 首页媒体资产实测审计

执行 `node scripts/audit-and-pack-landing.mjs --dry-run` 可随时复核当前资产体量：

| 目录 / 分类 | 文件数 | 当前体积 | 优化建议 |
| --- | ---: | ---: | --- |
| `docs/prototypes/assets/`（全量） | 122 | 348.20 MB | 含大量未引用草稿，**不要直接全量上线** |
| └─ **实际被落地页引用**（含 `P2_DIR` / `P3_DIR` / `pika-raw`） | 80 | 273.33 MB | 用打包脚本自动剔除 42 个未引用草稿（**立省 74.87 MB**） |
| &emsp; ├─ 引用视频（`.mp4`） | 21 | 137.76 MB | `ffmpeg` 转码 720p H.264 `yuv420p` + `faststart`（CRF 26），可压至约 **30–40 MB** |
| &emsp; └─ 引用大图（`> 1MB` PNG） | 34 | 130.47 MB | 转为 WebP（q=82）或 JPG（q=85），预计可压至 **8–15 MB** |
| `frontend/public/home-showcase/`（首页） | 33 | 39.73 MB | 27 张 JPG 已优化（~3.5MB）；6 段 MP4 共 **36.22 MB**，建议同步转码 + 放 CDN |

> [!TIP]
> **为什么必须走对象存储 + CDN（COS / OSS / TOS）**：
> 国内 3–5Mbps 轻量服务器如果直接吐出 10MB 级的演示视频，2–3 个访客同时打开就会卡顿甚至拖慢 API。把视频与大图放到对象存储 + CDN，按实际流量计费（内测期通常每月几元），即可支持 Range 分片秒开与拖动。

---

## 2. 落地页精简打包与压缩

```powershell
# 1) 仅审计，不写入磁盘
node scripts/audit-and-pack-landing.mjs --dry-run

# 2) 生成精简发布包 -> release/landing/（自动剔除未引用草稿，不动原文件）
node scripts/audit-and-pack-landing.mjs

# 3) 本机或服务器安装 ffmpeg 后，一键压缩全部 21 段 MP4 并打包
node scripts/audit-and-pack-landing.mjs --compress

# 4) 如已将 assets/ 上传至对象存储 CDN，直接生成带 CDN 前缀的发布包
node scripts/audit-and-pack-landing.mjs --cdn-base https://cdn.yourdomain.cn/landing
```

**可选：无 `ffmpeg` 时也可用本机图片批量转 WebP/JPG**，把 34 张 4–6MB 的未压缩 `.png` 原图压到几百 KB，单这一步就能把落地页首屏总流量砍掉 **~120MB**。

---

## 3. 国内访问必查项：Google Fonts

当前两处 HTML 仍带有 `https://fonts.googleapis.com` 与 `fonts.gstatic.com` 的外链引用：
- `frontend/index.html`
- `docs/prototypes/voice-paradigm-prototype.html`

国内直连 Google Fonts 容易超时或拖慢首屏加载。**上线前建议二选一**：
1. **最省心**：删除 Google Fonts `<link>`，直接回落到系统高质量无衬线字体（中文 `PingFang SC` / `HarmonyOS Sans SC` / `Microsoft YaHei`），英文标题字体如 `Outfit` / `Syne` 下载 `.woff2` 放到自己服务器/CDN 本地加载。
2. **用 npm 包内嵌**：前端安装 `@fontsource/outfit`、`@fontsource/syne` 随 Vite 打包。

---

## 4. 备案期 → 正式域名平滑切换

[nginx.conf](../nginx.conf) 已内置两种阶段结构，无需推倒重来：

| 阶段 | 访问方式 | 需要调整的位置 |
| --- | --- | --- |
| **备案准备期（现在）** | 先用 `http://服务器IP/`（主站）与 `http://服务器IP/landing/`（落地页），或先用香港/新加坡节点免备案测试 | 保持 `server_name _;` 即可直接跑通 |
| **备案完成后（正式版）** | `https://app.yourdomain.cn`（主站）<br>`https://www.yourdomain.cn`（独立落地页）<br>`https://cdn.yourdomain.cn`（视频与大图） | 1. 将 SSL 证书挂载到 `./ssl/`<br>2. 取消 `nginx.conf` 底部 443 `server` 块注释<br>3. 在 `/landing/assets/` 与 `/home-showcase/` 启用 CDN `302` 或重新打包 `--cdn-base` |

---

## 5. 服务器 Docker Compose 一键部署

1. 准备环境变量（切勿把 `.env` 提交到 Git）：
   ```bash
   cp .env.example .env
   # 编辑 .env，填入随机 APP_SECURITY_API_KEY_AES_SECRET 与模型网关 Key
   ```
2. 本地或服务器生成精简落地页（若暂时不部署落地页，保留空目录即可）：
   ```bash
   node scripts/audit-and-pack-landing.mjs
   ```
3. 构建并启动（已内置阿里云 Maven + npmmirror 国内镜像加速）：
   ```bash
   docker compose up -d --build
   ```
4. 常用运维与数据备份：
   ```bash
   docker compose ps                     # 查看状态
   docker compose logs -f backend        # 查看后端日志
   docker compose up -d --force-recreate # 更新后重建

   # 备份 SQLite 数据库（WAL 模式下建议先停写或用 sqlite3 .backup）
   sqlite3 ./data/app.db ".backup './data/app-backup-$(date +%F).db'"
   ```
