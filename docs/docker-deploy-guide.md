# AIGC Platform Docker 远程部署执行文档

> 方案 2：Docker Compose 一键部署。**全程在本机（Windows）操作**，通过 SSH 把构建产物推送到服务器并拉起，无需远程桌面。

---

## 架构

```
本机 Windows  ──ssh/scp──▶  Linux 服务器
   (构建镜像)                   ┌──────────────────────────┐
                               │  docker compose           │
                               │  ┌─────────┐  ┌────────┐  │
                               │  │ nginx:80│─▶│backend │  │
                               │  │ (前端)  │  │ :8080  │  │
                               │  └─────────┘  └────────┘  │
                               │     ↑ /api 反代            │
                               └──────────────────────────┘
```

两个容器：
- **backend**：JRE 17 运行 Spring Boot fat jar，内部 8080
- **nginx**：托管前端静态文件 dist，对外 80 端口，`/api/*` 反代到 backend

---

## 0. 前置条件

| 项 | 要求 |
|---|---|
| 本机 | 已安装 Docker Desktop（`docker --version` 可用） |
| 服务器 | Linux 64 位，已安装 Docker Engine + docker-compose 插件 |
| SSH | 本机能 `ssh user@SERVER` 免密登录服务器 |
| 网络 | 服务器能访问火山引擎 / 腾讯 AI API（出网） |
| 端口 | 服务器 80 端口对外开放 |

**首次配置 SSH 免密（如未配置）**

```powershell
# 本机 PowerShell
ssh-keygen -t ed25519                          # 一路回车
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh user@SERVER "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"
```

**服务器安装 Docker（如未安装）**

```bash
# 在服务器执行一次
curl -fsSL https://get.docker.com | sh
sudo systemctl enable --now docker
sudo usermod -aG docker $USER                   # 免 sudo
```

---

## 1. 本机：修改 API Key（可选）

编辑 [application.yml](../application.yml)，把 `app.model.*.api-key` 改成你生产环境自己的 Key。
也可以不改文件，在第 4 步通过环境变量覆盖（见 docker-compose.yml 中注释掉的 `APP_MODEL_*`）。

---

## 2. 本机：构建镜像

在项目根目录 `c:\E盘迁移文件\aigc-platform` 执行：

```powershell
docker compose build
```

这一步会：
- 用 `Dockerfile.backend` 多阶段构建后端 fat jar
- 用 `Dockerfile.frontend` 多阶段构建前端 dist + nginx 镜像

首次构建约 5-10 分钟（下载依赖），后续有层缓存会快很多。

构建完成后本地会出现两个镜像：
```
aigc-backend:latest
aigc-nginx:latest
```

验证：
```powershell
docker images | findstr aigc
```

---

## 3. 本机：传输镜像到服务器

把两个镜像打包传过去（**不需要服务器装 git/maven/node**）：

```powershell
# 在 PowerShell 中设置服务器地址
$SERVER = "user@your-server-ip"

# 打包两个镜像为 tar 流，直接 pipe 到服务器 docker load
docker save aigc-backend:latest aigc-nginx:latest | ssh $SERVER "docker load"
```

一行命令搞定，无需中间落地文件。传输体积约 400-600MB，取决于网速。

---

## 4. 本机：准备服务器上的 compose 与配置

在项目根目录新建部署目录配置，传到服务器：

```powershell
$SERVER = "user@your-server-ip"
$REMOTE = "/opt/aigc"

# 创建远程目录
ssh $SERVER "sudo mkdir -p $REMOTE/data $REMOTE/logs && sudo chown -R `$USER:`id -gn` $REMOTE"

# 传输 compose 文件 + nginx 配置（镜像已 load，不需要再传源码）
scp docker-compose.yml $SERVER`:$REMOTE/
scp nginx.conf $SERVER`:$REMOTE/
```

> 服务器上不需要 Dockerfile、源码、jdk、maven、node — 镜像里全有。

---

## 5. 服务器：启动容器

```powershell
$SERVER = "user@your-server-ip"
$REMOTE = "/opt/aigc"

ssh $SERVER "cd $REMOTE && docker compose up -d"
```

输出类似：
```
[+] Running 2/2
 ✔ Container aigc-backend  Started
 ✔ Container aigc-nginx    Started
```

---

## 6. 验证

```powershell
$SERVER = "user@your-server-ip"

# 容器状态
ssh $SERVER "docker compose -f $REMOTE/docker-compose.yml ps"

# 健康检查
ssh $SERVER "curl -s -o /dev/null -w '%{http_code}' http://localhost/"
# 期望 200

# 登录测试
ssh $SERVER "curl -s -X POST http://localhost/api/login -H 'Content-Type: application/json' -d '{\"username\":\"admin\",\"password\":\"admin123\"}'"
# 期望返回 JSON 含 token
```

或直接在浏览器打开 `http://服务器IP/`，用 admin / admin123 登录。

---

## 7. 后续运维

| 操作 | 命令（在服务器 `/opt/aigc` 目录） |
|---|---|
| 查看日志 | `docker compose logs -f backend` |
| 重启后端 | `docker compose restart backend` |
| 停止全部 | `docker compose down` |
| 启动全部 | `docker compose up -d` |
| 查看状态 | `docker compose ps` |

---

## 8. 更新版本（本机改完代码后重新发布）

在本机执行一条龙：

```powershell
$SERVER = "user@your-server-ip"
$REMOTE = "/opt/aigc"

# 1. 重新构建镜像
docker compose build

# 2. 传到服务器
docker save aigc-backend:latest aigc-nginx:latest | ssh $SERVER "docker load"

# 3. 远程滚动更新（不停 nginx，只重启 backend）
ssh $SERVER "cd $REMOTE && docker compose up -d --no-deps --force-recreate backend"
```

前端有改动时同理重启 nginx：`--force-recreate nginx`。

> 注意：`docker compose up -d` 默认会自动重建发生变化的容器。如果不改 compose 文件只换镜像，上面的 `--force-recreate` 是必须的。

---

## 9. 数据持久化说明

- **SQLite 数据库**：在服务器 `/opt/aigc/data/app.db`，由 compose volumes 挂载。**不要**把本机的 `data/app.db` 传过去（避免再次出现 schema 不匹配），让它在新容器首次启动时自动创建。
- **日志**：在服务器 `/opt/aigc/logs/`。
- **备份**：定期 `scp user@SERVER:/opt/aigc/data/app.db ./backup/` 即可。

---

## 10. 防火墙（按需）

服务器侧开放 80 端口：

```bash
# Ubuntu ufw
sudo ufw allow 80/tcp

# 或 firewalld
sudo firewall-cmd --permanent --add-port=80/tcp && sudo firewall-cmd --reload
```

如需 HTTPS，在 nginx 容器前再加一层 caddy/traefik 或直接在服务器装 nginx 反代 + certbot，不在本文档范围。

---

## 11. 常见问题排查

### 容器起不来
```bash
ssh $SERVER "cd $REMOTE && docker compose logs backend --tail 50"
```

### 80 端口被占用
改 [docker-compose.yml](../docker-compose.yml) 里 nginx 的端口映射，例如 `"8081:80"`，然后 `docker compose up -d --force-recreate nginx`。

### 前端 404
确认 nginx 容器里 `/usr/share/nginx/html` 有内容：
```bash
ssh $SERVER "docker exec aigc-nginx ls /usr/share/nginx/html"
```
没有说明前端构建失败，回到本机 `docker compose build nginx` 看日志。

### 后端 500 / role 列缺失
说明挂载的旧 `data/app.db` schema 过期。删除后重启让它重建：
```bash
ssh $SERVER "rm $REMOTE/data/app.db && cd $REMOTE && docker compose restart backend"
```

---

## 附：一键部署脚本（本机 PowerShell）

把上面分散步骤合并，保存为 `deploy.ps1` 后执行：

```powershell
$SERVER = "user@your-server-ip"   # ←改成你的
$REMOTE = "/opt/aigc"

Write-Host "[1/5] 构建镜像..." -ForegroundColor Cyan
docker compose build

Write-Host "[2/5] 传输镜像..." -ForegroundColor Cyan
docker save aigc-backend:latest aigc-nginx:latest | ssh $SERVER "docker load"

Write-Host "[3/5] 准备远程目录..." -ForegroundColor Cyan
ssh $SERVER "mkdir -p $REMOTE/data $REMOTE/logs"

Write-Host "[4/5] 传输 compose 配置..." -ForegroundColor Cyan
scp docker-compose.yml $SERVER`:$REMOTE/
scp nginx.conf $SERVER`:$REMOTE/

Write-Host "[5/5] 远程启动..." -ForegroundColor Cyan
ssh $SERVER "cd $REMOTE && docker compose up -d"

Write-Host "完成 → http://$($SERVER.Split('@')[1])/" -ForegroundColor Green
```

---

**部署文件清单**（已创建）

| 文件 | 作用 |
|---|---|
| [Dockerfile.backend](../Dockerfile.backend) | 后端多阶段构建（Maven → JRE） |
| [Dockerfile.frontend](../Dockerfile.frontend) | 前端多阶段构建（Node → nginx） |
| [nginx.conf](../nginx.conf) | nginx 托管 dist + 反代 /api |
| [docker-compose.yml](../docker-compose.yml) | 编排两个容器 |
| [.dockerignore](../.dockerignore) | 构建上下文瘦身 |