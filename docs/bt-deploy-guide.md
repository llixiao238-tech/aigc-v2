# AIGC 平台宝塔面板部署执行文档

> 本机 Windows 打包 → scp 上传 → 宝塔面板配置 → 对外服务

---

## 目录

1. [主机要求](#1-主机要求)
2. [本机准备工作](#2-本机准备工作)
3. [安装宝塔面板](#3-安装宝塔面板)
4. [宝塔安装必需软件](#4-宝塔安装必需软件)
5. [上传产物到服务器](#5-上传产物到服务器)
6. [创建 Java 项目](#6-创建-java-项目)
7. [配置 Nginx 网站](#7-配置-nginx-网站)
8. [文件权限与安全](#8-文件权限与安全)
9. [验证](#9-验证)
10. [后续更新流程](#10-后续更新流程)
11. [常见问题排查](#11-常见问题排查)

---

## 1. 主机要求

### 服务器最低配置

| 项 | 要求 |
|---|---|
| 操作系统 | Linux 64 位（Ubuntu 20.04+ / Debian 10+ / CentOS 7.6+ / Rocky Linux 8+） |
| CPU | 2 核及以上 |
| 内存 | 2 GB 及以上（jar 启动 + ffmpeg 转码） |
| 磁盘 | 5 GB 空闲（jar 258MB + 数据素材 244MB + 日志） |
| Root 权限 | 必须（宝塔安装需要） |
| 网络 | 能访问 `ark.cn-beijing.volces.com` 和 `tokenhub.tencentmaas.com`（AI API） |

### 本机要求

- Windows 64 位，能和服务器 SSH 连通
- 项目目录 `c:\E盘迁移文件\aigc-platform` 已有打包产物（见下方第 2 步）

### 端口开放

| 端口 | 用途 | 说明 |
|---|---|---|
| 80 | nginx / 前端访问 | 必须对外放开 |
| 22 | SSH / 上传文件 | 必须 |
| 8888 | 宝塔面板 | 如用宝塔需放开 |

> 云服务器还需在云控制台安全组中放行上述端口。

---

## 2. 本机准备工作

### 2.1 确保已打包产物

在项目根目录 `c:\E盘迁移文件\aigc-platform` 确认以下三个产物已就绪：

| 产物 | 路径 | 大小 |
|---|---|---|
| 后端 fat jar | `target/aigc-platform-0.1.0-SNAPSHOT.jar` | 258.5 MB |
| 前端静态文件 | `frontend/dist/` | ~3 MB |
| 数据库+素材打包 | `data-bundle.tar.gz` | 243.9 MB |

### 2.2 如未打包，在本机执行

```powershell
# 设置 JDK 环境
$env:JAVA_HOME = ".\jdk\jdk-17.0.9+9"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"

# 打包后端
.\maven\apache-maven-3.9.6\bin\mvn.cmd clean package -DskipTests -q

# 打包前端
cd frontend
$env:Path = "..\node\node-v20.18.0-win-x64;$env:Path"
npm run build

# 打包数据（排除无用的备份文件）
cd ..
tar.exe -czf data-bundle.tar.gz -C data --exclude="app.db.corrupt.bak" --exclude="app_copy.db" --exclude="test.db" .
```

### 2.3 确认服务器 SSH 可达

```powershell
# 本机测试
ssh root@服务器IP "echo SSH OK"
```

如果 SSH 需要密码，建议先配置免密登录或使用 `sshpass` 等工具。

---

## 3. 安装宝塔面板

**SSH 到服务器**，以 root 用户执行：

### Ubuntu / Debian

```bash
wget -O install.sh https://download.bt.cn/install/install-ubuntu_6.0.sh && bash install.sh ed8484bec
```

### CentOS / Rocky Linux

```bash
yum install -y wget && wget -O install.sh https://download.bt.cn/install/install_6.0.sh && sh install.sh ed8484bec
```

安装完成后会输出：

```
==================================================================
Bt-Panel: http://服务器IP:8888/xxxxxx
username: xxxxxx
password: xxxxxx
==================================================================
```

**请务必记下面板地址、用户名和密码。**

在浏览器打开面板地址，登录后如果弹窗要求绑定宝塔账号，可以注册一个或跳过（钉钉绑定的取消按钮）。

---

## 4. 宝塔安装必需软件

登录宝塔面板 → 左侧 **软件商店** → 搜索安装：

### 4.1 Nginx

- 搜索 "Nginx" → 选稳定版 1.24 或以上 → **编译安装**
- 安装过程约 1-3 分钟

### 4.2 Java 项目管理器

- 搜索 "Java 项目管理器" 或 "Java环境" → 安装
- 安装后点 **设置** → **安装 JDK** → 选 **JDK 17**（Temurin 或 AdoptOpenJDK）
- 等待下载安装完成

> 不需要安装 MySQL、Redis、PHP 等数据库。本项目使用 SQLite 嵌入式数据库，无需额外数据库服务。

---

## 5. 上传产物到服务器

### 5.1 在服务器创建目录

SSH 到服务器，或使用宝塔左侧 **文件** 功能：

```bash
mkdir -p /opt/aigc/frontend
```

### 5.2 本机上传三个产物

在本机 PowerShell 执行：

```powershell
# 设置服务器地址
$SERVER = "root@服务器IP"

# 1. 上传后端 jar
scp target\aigc-platform-0.1.0-SNAPSHOT.jar $SERVER`:/opt/aigc/app.jar

# 2. 上传前端静态文件
scp -r frontend\dist\* $SERVER`:/opt/aigc/frontend/

# 3. 上传数据库+素材包并解压
scp data-bundle.tar.gz $SERVER`:/opt/aigc/
ssh $SERVER "cd /opt/aigc && tar -xzf data-bundle.tar.gz && rm data-bundle.tar.gz"
```

### 5.3 验证上传结果

SSH 到服务器检查：

```bash
ls -lh /opt/aigc/
```

应该看到：

```
/opt/aigc/
├── app.jar              # 后端（258 MB）
├── frontend/            # 前端静态文件
│   ├── index.html
│   └── assets/...
└── data/                # SQLite 数据库 + 素材
    ├── app.db           # 主库
    ├── app.db-wal       # WAL 日志（数据所在）
    ├── app.db-shm       # 共享内存索引
    ├── generated/...    # 生成的图片/视频
    ├── library/...      # 素材库
    ├── commerce-ref/... # 商品素材
    └── project/...      # 项目输出
```

---

## 6. 创建 Java 项目

宝塔左侧 → **网站** → **Java 项目** → **添加项目**：

| 配置项 | 值 |
|---|---|
| 项目名称 | `aigc-backend` |
| 项目路径 | `/opt/aigc` |
| JAR 路径 | `/opt/aigc/app.jar` |
| JDK 版本 | JDK 17（选择刚才安装的版本） |
| 项目端口 | **8080** |
| 执行命令 | 留空，自动生成 `java -jar app.jar` |
| 内存 | 默认（或根据服务器内存调大，如 512M-1024M） |
| **工作目录** | **`/opt/aigc`**（关键！必须与项目路径一致，否则 SQLite 找不到 data 目录） |

点 **提交**。宝塔会自动：
- 生成 systemd 服务文件
- 启动 Java 进程
- 创建开机自启

### 检查启动状态

在宝塔 Java 项目列表，看到 `aigc-backend` 状态为 **运行中**。

或在宝塔终端：

```bash
systemctl status aigc-backend
```

查看日志：

```bash
tail -f /opt/aigc/logs/app.log
```

正常启动日志应包含：

```
Tomcat started on port 8080 (http)
```

---

## 7. 配置 Nginx 网站

### 7.1 添加站点

宝塔左侧 → **网站** → **添加站点**：

| 配置项 | 值 |
|---|---|
| 域名 | 输入服务器 IP 地址（如有域名则填域名，例如 `aigc.example.com`） |
| 根目录 | `/opt/aigc/frontend` |
| PHP 版本 | **纯静态**（本项目不需要 PHP） |

点 **提交**。

### 7.2 修改 Nginx 配置

进入刚创建的站点 → **设置** → **配置文件**，**完整替换**成以下内容：

```nginx
server {
    listen 80;
    server_name _;                     # 替换为你的域名或 IP
    root /opt/aigc/frontend;
    index index.html;

    # 与后端 application.yml 对齐：允许 100MB 上传
    client_max_body_size 100M;

    # 前端 SPA 路由
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API 反代到后端
    location /api/ {
        proxy_pass http://127.0.0.1:8080/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }

    # SSE 长连接（流式 AI 生成进度推送）
    location /api/sse/ {
        proxy_pass http://127.0.0.1:8080/api/sse/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 86400s;
    }
}
```

点 **保存**。宝塔会自动 reload nginx。

---

## 8. 文件权限与安全

### 8.1 SQLite 数据库权限

宝塔的 Java 项目默认以 `www` 用户运行。数据库目录需要有读写权限：

```bash
# SSH 或宝塔终端执行
chown -R www:www /opt/aigc/data
chmod -R 755 /opt/aigc/data
chmod 644 /opt/aigc/data/app.db /opt/aigc/data/app.db-wal /opt/aigc/data/app.db-shm
```

如果宝塔的 Java 项目以 root 运行，则跳过此步（默认已有权限）。

### 8.2 前端文件权限

```bash
chown -R www:www /opt/aigc/frontend
chmod -R 755 /opt/aigc/frontend
```

### 8.3 API Key 安全（生产环境建议）

[application.yml](file:///c:/E盘迁移文件/aigc-platform/src/main/resources/application.yml#L47-L76) 包含 AI API Key。生产环境建议：

1. 在宝塔 Java 项目设置的 **环境变量** 中覆盖：
   - `APP_MODEL_TEXT_API_KEY` = 你的 key
   - `APP_MODEL_IMAGE_API_KEY` = 你的 key
   - `APP_MODEL_VIDEO_API_KEY` = 你的 key
   - `APP_MODEL_THREED_API_KEY` = 你的 key

2. 或在服务器上创建 `application-prod.yml` 覆盖敏感配置，然后用 `--spring.profiles.active=prod` 启动

### 8.4 防火墙

宝塔左侧 → **安全** → 放行以下端口：

- **80** — nginx / 前端访问（必须）
- **22** — SSH（必须）
- **8080** — 可选，调试时可放行，生产建议只暴露 80

> 云服务器也需在安全组中放行这些端口。

---

## 9. 验证

### 浏览器访问

打开 `http://服务器IP/` 或 `http://你的域名/`：

1. 应该看到 AIGC 平台登录页面 ✅
2. 用默认账号 `admin` / `admin123` 登录 ✅
3. 应能看到之前本机上的项目记录和生成素材 ✅

### 命令行检查

```bash
# 检查 Java 进程
ps aux | grep java

# 检查 nginx 运行
nginx -t
systemctl status nginx

# 测试 API 是否正常
curl -s -X POST http://127.0.0.1:8080/api/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin123"}'
# 期望返回 JSON 含 token

# 测试完整的 nginx 代理链路
curl -s -X POST http://127.0.0.1/api/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin123"}'
# 期望同样返回 JSON
```

---

## 10. 后续更新流程

### 修改代码后重新发布

本机 Windows 一条龙：

```powershell
# 设置服务器变量
$SERVER = "root@服务器IP"

# 1. 重新构建后端
$env:JAVA_HOME = ".\jdk\jdk-17.0.9+9"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
.\maven\apache-maven-3.9.6\bin\mvn.cmd clean package -DskipTests -q

# 2. 上传新 jar
scp target\aigc-platform-0.1.0-SNAPSHOT.jar $SERVER`:/opt/aigc/app.jar

# 3. 重新构建前端
cd frontend
$env:Path = "..\node\node-v20.18.0-win-x64;$env:Path"
npm run build
cd ..

# 4. 上传新前端
scp -r frontend\dist\* $SERVER`:/opt/aigc/frontend/

# 5. 设置权限
ssh $SERVER "chown -R www:www /opt/aigc/frontend /opt/aigc/data"
```

然后进宝塔 → **Java 项目** → 点击 `aigc-backend` 的 **重启**。

### 数据备份

```bash
# 备份数据库（在服务器执行）
cp /opt/aigc/data/app.db /opt/aigc/data/app.db.bak.$(date +%Y%m%d)
cp /opt/aigc/data/app.db-wal /opt/aigc/data/app.db-wal.bak.$(date +%Y%m%d)
```

### 日志查看

```bash
# 后端日志
tail -f /opt/aigc/logs/app.log

# 宝塔后台也可以看：Java 项目 → aigc-backend → 日志
```

---

## 11. 常见问题排查

### 11.1 页面 502 Bad Gateway

**原因**：nginx 无法连接到后端。可能后端未启动或 8080 端口未监听。

**检查**：
```bash
systemctl status aigc-backend
curl http://127.0.0.1:8080/api/login
```

**解决**：宝塔 Java 项目 → 重启 aigc-backend。

### 11.2 页面 404

**原因**：nginx 配置的 root 路径不对，或 SPA fallback 没配。

**检查**：
```bash
ls /opt/aigc/frontend/index.html
```

**解决**：确认 nginx 的 `root` 指向 `/opt/aigc/frontend`，且 `try_files` 配置正确。

### 11.3 登录报 500 或 SQL 错误

**原因**：SQLite 数据库文件损坏或 schema 不匹配（常见于 db 文件单独传输，丢失了 WAL 文件）。

**解决**：确保 `app.db`、`app.db-wal`、`app.db-shm` 三个文件都在 `/opt/aigc/data/` 中。如果仍然报错，删除旧库让 Hibernate 重建：

```bash
rm -f /opt/aigc/data/app.db /opt/aigc/data/app.db-wal /opt/aigc/data/app.db-shm
systemctl restart aigc-backend
```

> 注意：删除会丢失所有数据。如果数据库文件完整，更新下载后重新上传即可。

### 11.4 上传文件报 413 Request Entity Too Large

**原因**：nginx 上传大小限制未设置。

**解决**：确认 nginx 配置中已有 `client_max_body_size 100M;`。

### 11.5 端口 8080 被占用

```bash
# 查看占用
lsof -i :8080

# 或宝塔安全页面查看端口占用
```

### 11.6 启动后 API 调用超时

**原因**：AI 模型调用（火山引擎/腾讯混元）需要出网，服务器可能防火墙拦截了出站。

**检查**：
```bash
curl -s --connect-timeout 5 https://ark.cn-beijing.volces.com/api/v3
```

**解决**：检查服务器防火墙/安全组，确保出站 `443` 端口是开放的。

### 11.7 宝塔面板无法访问

**检查**：
```bash
bt status
```

**重启面板**：
```bash
bt restart
```

---

## 附录：本机产物清单

部署前请确认本机 `c:\E盘迁移文件\aigc-platform` 目录下的文件：

```
target/
  aigc-platform-0.1.0-SNAPSHOT.jar   ← 后端 fat jar（258 MB）

frontend/
  dist/
    index.html                        ← 前端入口
    assets/...                        ← 前端 JS/CSS

data-bundle.tar.gz                    ← 数据库+素材打包（244 MB）
```

部署时需要 scp 上传的**只有这 3 样**：jar、dist 目录、data-bundle.tar.gz。