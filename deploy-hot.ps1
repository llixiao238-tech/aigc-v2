# AIGC Platform 生产零停机热更新部署脚本（阿里云 ECS 蓝绿双槽 + 原子软链切换）
# 用法示例：
#   .\deploy-hot.ps1                         # 全量零停机热更新（后端 + 前端 + 落地页）
#   .\deploy-hot.ps1 -SyncMedia              # 首次或更新公共媒体库后全量部署
#   .\deploy-hot.ps1 -OnlyBackend            # 仅热更新后端（蓝绿无感切流，~5.5MB 薄包）
#   .\deploy-hot.ps1 -OnlyFrontend           # 仅热更新前端 SPA（原子软链，~3.8MB）
#   .\deploy-hot.ps1 -OnlyLanding            # 仅热更新落地页（原子软链，增量同步素材）
#   .\deploy-hot.ps1 -SyncSecrets            # 同步本地 config\secrets.properties（保留线上 AES 密钥）
#   .\deploy-hot.ps1 -RollbackBackend        # 一键回滚后端到上一版本
#   .\deploy-hot.ps1 -RollbackFrontend       # 一键回滚前端到上一版本
#   .\deploy-hot.ps1 -RollbackLanding        # 一键回滚落地页到上一版本
#   .\deploy-hot.ps1 -Status                 # 查看线上槽位、版本、内存与健康状态

param(
    [string]$Server = "8.148.241.252",
    [string]$SshUser = "root",
    [string]$KeyPath = "$env:USERPROFILE\.ssh\aigc_key.pem",
    [string]$Version = "",
    [string]$CdnBase = "",
    [switch]$OnlyBackend,
    [switch]$OnlyFrontend,
    [switch]$OnlyLanding,
    [switch]$SyncMedia,
    [switch]$SyncSecrets,
    [switch]$RollbackBackend,
    [switch]$RollbackFrontend,
    [switch]$RollbackLanding,
    [switch]$Status
)

$ErrorActionPreference = "Stop"

$ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ROOT

$JAVA_HOME = Join-Path $ROOT "jdk\jdk-17.0.9+9"
$MAVEN = Join-Path $ROOT "maven\apache-maven-3.9.6\bin\mvn.cmd"
$NODE_DIR = Join-Path $ROOT "node\node-v20.18.0-win-x64"
$NODE_EXE = Join-Path $NODE_DIR "node.exe"

if (-not (Test-Path $KeyPath)) {
    throw "未找到 SSH 私钥: $KeyPath"
}

$SSH_OPTS = @(
    "-i", $KeyPath,
    "-o", "StrictHostKeyChecking=accept-new",
    "-o", "BatchMode=yes",
    "-o", "ServerAliveInterval=15"
)

function Invoke-Ssh([string]$Cmd) {
    $lfCmd = $Cmd -replace "`r`n", "`n"
    $lfCmd | & python "scripts\sync-remote.py" --host $Server --user $SshUser --key $KeyPath --exec-stdin
    if ($LASTEXITCODE -ne 0) {
        throw "远程命令失败 (exit=$LASTEXITCODE): $Cmd"
    }
}

function Invoke-ScpUpload([string]$LocalFile, [string]$RemotePath) {
    & python "scripts\sync-remote.py" --host $Server --user $SshUser --key $KeyPath --local $LocalFile --remote $RemotePath --file
    if ($LASTEXITCODE -ne 0) {
        throw "文件上传失败 (exit=$LASTEXITCODE): $LocalFile -> $RemotePath"
    }
}

function Assert-LastExit([string]$Label) {
    if ($LASTEXITCODE -ne 0) {
        throw "$Label 失败 (exit=$LASTEXITCODE)"
    }
}

# 状态查询
if ($Status) {
    Write-Host "=== 线上服务状态 ($Server) ===" -ForegroundColor Cyan
    $statusCmd = @'
echo "--- Upstream ---"
cat /etc/nginx/conf.d/aigc-upstream.inc 2>/dev/null || echo "missing"
echo "--- Services ---"
for s in nginx aigc-backend@blue aigc-backend@green; do
  printf "%-24s %s\n" "$s" "$(systemctl is-active $s 2>/dev/null || true)"
done
echo "--- Symlinks ---"
for p in /opt/aigc/backend/current /opt/aigc/backend/previous /opt/aigc/frontend/current /opt/aigc/frontend/previous /opt/aigc/landing/current /opt/aigc/landing/previous; do
  printf "%-30s -> %s\n" "$p" "$(readlink -f $p 2>/dev/null || echo none)"
done
echo "--- Health ---"
curl -sS -w "\nHTTP %{http_code}\n" http://127.0.0.1/api/health || true
echo "--- Memory & Disk ---"
free -h
df -h /
'@
    Invoke-Ssh ($statusCmd -replace "`r`n", "`n")
    exit 0
}

# 一键回滚模式
if ($RollbackBackend -or $RollbackFrontend -or $RollbackLanding) {
    if ($RollbackBackend) {
        Write-Host "[回滚] 后端蓝绿切换至上一版本..." -ForegroundColor Yellow
        Invoke-Ssh "/opt/aigc/bin/hot-switch-backend.sh --rollback"
    }
    if ($RollbackFrontend) {
        Write-Host "[回滚] 前端原子切换至上一版本..." -ForegroundColor Yellow
        Invoke-Ssh "/opt/aigc/bin/hot-switch-frontend.sh --rollback"
    }
    if ($RollbackLanding) {
        Write-Host "[回滚] 落地页原子切换至上一版本..." -ForegroundColor Yellow
        Invoke-Ssh "/opt/aigc/bin/hot-switch-landing.sh --rollback"
    }
    Write-Host "回滚完成!" -ForegroundColor Green
    exit 0
}

# 同步密钥（保留线上生成的 APP_SECURITY_API_KEY_AES_SECRET）
if ($SyncSecrets) {
    Write-Host "[密钥] 同步 config\secrets.properties 至服务器（保留线上 AES 密钥）..." -ForegroundColor Cyan
    if (-not (Test-Path "config\secrets.properties")) {
        throw "未找到本地 config\secrets.properties"
    }
    Invoke-ScpUpload "config\secrets.properties" "/opt/aigc/config/secrets.properties.new"
    $mergeCmd = @'
set -e
TARGET=/opt/aigc/config/secrets.properties
NEW=/opt/aigc/config/secrets.properties.new
AES_LINE=""
if [ -f "$TARGET" ]; then
  AES_LINE="$(grep '^APP_SECURITY_API_KEY_AES_SECRET=' "$TARGET" | tail -n 1 || true)"
fi
if [ -z "$AES_LINE" ] && ! grep -q '^APP_SECURITY_API_KEY_AES_SECRET=' "$NEW"; then
  AES_LINE="APP_SECURITY_API_KEY_AES_SECRET=$(openssl rand -hex 16 2>/dev/null || python3 -c 'import secrets; print(secrets.token_hex(16))')"
fi
tr -d '\r' < "$NEW" > "${TARGET}.tmp"
if [ -n "$AES_LINE" ] && ! grep -q '^APP_SECURITY_API_KEY_AES_SECRET=' "${TARGET}.tmp"; then
  printf '\n%s\n' "$AES_LINE" >> "${TARGET}.tmp"
fi
chmod 600 "${TARGET}.tmp"
mv -f "${TARGET}.tmp" "$TARGET"
rm -f "$NEW"
echo "secrets.properties synced (chmod 600)"
'@
    Invoke-Ssh ($mergeCmd -replace "`r`n", "`n")
    if (-not ($OnlyBackend -or $OnlyFrontend -or $OnlyLanding -or $SyncMedia)) {
        exit 0
    }
}

# 计算版本号
if (-not $Version) {
    $gitSha = "nogit"
    try {
        $g = & git rev-parse --short HEAD 2>$null
        if ($LASTEXITCODE -eq 0 -and $g) { $gitSha = $g.Trim() }
    } catch {}
    $Version = (Get-Date -Format "yyyyMMdd-HHmmss") + "-" + $gitSha
}

$anyOnly = $OnlyBackend -or $OnlyFrontend -or $OnlyLanding
$doBackend = if ($anyOnly) { [bool]$OnlyBackend } else { $true }
$doFrontend = if ($anyOnly) { [bool]$OnlyFrontend } else { $true }
$doLanding = if ($anyOnly) { [bool]$OnlyLanding } else { $true }

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " AIGC 零停机热更新部署  版本: $Version" -ForegroundColor Cyan
Write-Host " 目标: $SshUser@$Server" -ForegroundColor Cyan
Write-Host " 模块: Backend=$doBackend  Frontend=$doFrontend  Landing=$doLanding  SyncMedia=$SyncMedia" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# ────────── 1. 落地页热更新 ──────────
if ($doLanding) {
    Write-Host "`n[Landing] 精简打包并分级高清压制落地页（S档高清视频 + 1920px 压图 + LQIP 零加载感）..." -ForegroundColor Cyan
    if ($CdnBase) {
        $landingCdn = $CdnBase.TrimEnd('/') + "/landing"
        & $NODE_EXE "scripts\audit-and-pack-landing.mjs" --compress --compress-images --strip-google-fonts --cdn-base $landingCdn --entry-url /home
    } else {
        & $NODE_EXE "scripts\audit-and-pack-landing.mjs" --compress --compress-images --strip-google-fonts --asset-base /landing --entry-url /home
    }
    Assert-LastExit "落地页打包"

    Write-Host "[Landing] 增量同步落地页静态资源..." -ForegroundColor Cyan
    & python "scripts\sync-remote.py" --host $Server --user $SshUser --key $KeyPath --local "release\landing\assets" --remote "/opt/aigc/media/landing-assets"
    Assert-LastExit "落地页资源增量同步"

    $landingTar = "release\landing-html-$Version.tar.gz"
    if (Test-Path $landingTar) { Remove-Item $landingTar -Force }
    & tar.exe -czf $landingTar -C "release\landing" "index.html" "voice-paradigm-prototype.html" "paradigm-flow-prototype.html"
    Assert-LastExit "落地页 HTML 打包"

    $remoteRelDir = "/opt/aigc/landing/releases/$Version"
    Invoke-Ssh "mkdir -p $remoteRelDir"
    Invoke-ScpUpload $landingTar "/tmp/landing-html-$Version.tar.gz"
    Invoke-Ssh "tar -xzf /tmp/landing-html-$Version.tar.gz -C $remoteRelDir && rm -f /tmp/landing-html-$Version.tar.gz && chmod -R a+rX $remoteRelDir && /opt/aigc/bin/hot-switch-landing.sh $Version"
    Remove-Item $landingTar -Force -ErrorAction SilentlyContinue
    Write-Host "[Landing] 零停机热切换完成!" -ForegroundColor Green
}

# ────────── 2. 平台公共媒体同步（首次自动检测或 -SyncMedia 强制触发） ──────────
$needMediaSync = [bool]$SyncMedia
if (-not $needMediaSync -and $doFrontend) {
    $hasRemoteMedia = "test -d /opt/aigc/media/homepage-assets && ls -A /opt/aigc/media/homepage-assets | head -n 1 || true" | & python "scripts\sync-remote.py" --host $Server --user $SshUser --key $KeyPath --exec-stdin
    if (-not $hasRemoteMedia) {
        Write-Host "`n[Media] 检测到服务器尚无平台媒体目录，自动触发首次媒体同步..." -ForegroundColor Yellow
        $needMediaSync = $true
    }
}

if ($needMediaSync) {
    Write-Host "`n[Media] 压缩暂存 frontend\public 媒体资源..." -ForegroundColor Cyan
    & python "scripts\compress-platform-media.py"
    Assert-LastExit "平台媒体压缩"

    Write-Host "[Media] 增量同步媒体至 /opt/aigc/media/..." -ForegroundColor Cyan
    & python "scripts\sync-remote.py" --host $Server --user $SshUser --key $KeyPath --local "release\media-stage" --remote "/opt/aigc/media"
    Assert-LastExit "平台媒体增量同步"
    Write-Host "[Media] 同步完成!" -ForegroundColor Green
}

# ────────── 3. 前端 SPA 热更新 ──────────
if ($doFrontend) {
    Write-Host "`n[Frontend] 生成 LQIP 占位映射并构建 Vite 前端 dist..." -ForegroundColor Cyan
    & python "scripts\generate-lqip-map.py"
    Assert-LastExit "LQIP 占位映射生成"
    # 计算媒体缓存版本哈希（基于 release\media-stage 清单，媒体变更即自动破除浏览器 30 天强缓存）
    $mediaVersion = ""
    if (Test-Path "release\media-stage") {
        $mediaVersion = & python -c "import hashlib, os; root=r'release\media-stage'; h=hashlib.sha1(); [h.update(f'{os.path.relpath(os.path.join(dp,fn),root)}:{os.path.getsize(os.path.join(dp,fn))}:{int(os.path.getmtime(os.path.join(dp,fn)))}\n'.encode()) for dp,dns,fns in sorted(os.walk(root)) for fn in sorted(fns) if (dns.sort() or True)]; print(h.hexdigest()[:10])"
        Assert-LastExit "计算媒体版本哈希"
        $mediaVersion = "$mediaVersion".Trim()
        Write-Host "  媒体缓存版本: v=$mediaVersion" -ForegroundColor DarkGray
    }

    Push-Location "frontend"
    $oldPath = $env:Path
    $oldCdn = $env:VITE_MEDIA_CDN_BASE
    $oldMediaVer = $env:VITE_MEDIA_VERSION
    $env:Path = "$NODE_DIR;$env:Path"
    $env:VITE_MEDIA_CDN_BASE = $CdnBase
    $env:VITE_MEDIA_VERSION = $mediaVersion
    try {
        & node "node_modules\vite\bin\vite.js" build --emptyOutDir=false
        Assert-LastExit "前端 Vite 构建"
    } finally {
        $env:Path = $oldPath
        $env:VITE_MEDIA_CDN_BASE = $oldCdn
        $env:VITE_MEDIA_VERSION = $oldMediaVer
        Pop-Location
    }

    if (-not (Test-Path "frontend\dist\index.html")) {
        throw "前端构建异常：未生成 frontend\dist\index.html"
    }

    # 仅打包 index.html 和 assets/（重型媒体独立存放在 /opt/aigc/media/）
    $feTar = "release\frontend-app-$Version.tar.gz"
    if (Test-Path $feTar) { Remove-Item $feTar -Force }
    & tar.exe -czf $feTar -C "frontend\dist" "index.html" "assets"
    Assert-LastExit "前端打包"

    $feSizeMB = [math]::Round((Get-Item $feTar).Length / 1MB, 2)
    Write-Host "[Frontend] 上传薄包 ($feSizeMB MB) 并原子热切换..." -ForegroundColor Cyan
    $remoteFeDir = "/opt/aigc/frontend/releases/$Version"
    Invoke-Ssh "mkdir -p $remoteFeDir"
    Invoke-ScpUpload $feTar "/tmp/frontend-app-$Version.tar.gz"
    Invoke-Ssh "tar -xzf /tmp/frontend-app-$Version.tar.gz -C $remoteFeDir && rm -f /tmp/frontend-app-$Version.tar.gz && chmod -R a+rX $remoteFeDir && /opt/aigc/bin/hot-switch-frontend.sh $Version"
    Remove-Item $feTar -Force -ErrorAction SilentlyContinue
    Write-Host "[Frontend] 零停机热切换完成!" -ForegroundColor Green
}

# ────────── 4. 后端蓝绿零停机热更新 ──────────
if ($doBackend) {
    Write-Host "`n[Backend] Maven 构建后端 JAR..." -ForegroundColor Cyan
    $oldJava = $env:JAVA_HOME
    $oldPath = $env:Path
    $env:JAVA_HOME = $JAVA_HOME
    $env:Path = "$JAVA_HOME\bin;$env:Path"
    try {
        & $MAVEN -B -DskipTests resources:resources compiler:compile
        Assert-LastExit "后端 Maven 编译"
        $stageDir = "release\backend-stage"
        if (Test-Path $stageDir) { Remove-Item $stageDir -Recurse -Force }
        New-Item -ItemType Directory -Path (Join-Path $stageDir "lib") -Force | Out-Null
        & $MAVEN -B -q dependency:copy-dependencies "-DincludeScope=runtime" "-DoutputDirectory=$stageDir\lib"
        Assert-LastExit "后端依赖导出"
    } finally {
        $env:JAVA_HOME = $oldJava
        $env:Path = $oldPath
    }

    Write-Host "[Backend] 组装薄应用包与 Linux x64 共享依赖（直接打包 target\classes，隔离本地运行中进程）..." -ForegroundColor Cyan
    $linuxLibDir = Join-Path $stageDir "lib-linux"
    New-Item -ItemType Directory -Path $linuxLibDir -Force | Out-Null
    $excludePattern = '^jave-nativebin-(win32|win64|osx64|osxm1|linux32|linux-arm32|linux-arm64)-'
    Get-ChildItem (Join-Path $stageDir "lib") -Filter "*.jar" | Where-Object { $_.Name -notmatch $excludePattern } | Copy-Item -Destination $linuxLibDir

    $appJar = Join-Path $stageDir "app.jar"
    $mfFile = Join-Path $stageDir "manifest.txt"
    $absMf = [System.IO.Path]::GetFullPath($mfFile)
    [System.IO.File]::WriteAllText($absMf, "Manifest-Version: 1.0`r`nCreated-By: AIGC Hot Deploy`r`nMain-Class: com.aigc.platform.AigcPlatformApplication`r`n`r`n", [System.Text.UTF8Encoding]::new($false))
    & (Join-Path $JAVA_HOME "bin\jar.exe") cfm $appJar $mfFile -C "target\classes" .
    Assert-LastExit "使用 JDK jar.exe 生成薄包 app.jar"
    Remove-Item $mfFile -Force -ErrorAction SilentlyContinue
    $appSizeMB = [math]::Round((Get-Item $appJar).Length / 1MB, 2)
    Write-Host "  薄应用包: app.jar ($appSizeMB MB)" -ForegroundColor DarkGray

    Write-Host "[Backend] 增量同步 shared-lib（依赖未变时 0 传输）..." -ForegroundColor Cyan
    & python "scripts\sync-remote.py" --host $Server --user $SshUser --key $KeyPath --local $linuxLibDir --remote "/opt/aigc/backend/shared-lib" --delete
    Assert-LastExit "shared-lib 同步"

    if (Test-Path "src\main\resources\skills\skills-catalog.json") {
        & python "scripts\sync-remote.py" --host $Server --user $SshUser --key $KeyPath --local "src\main\resources\skills\skills-catalog.json" --remote "/opt/aigc/skills/skills-catalog.json" --file
        Assert-LastExit "skills-catalog.json 同步"
    }

    $remoteRelDir = "/opt/aigc/backend/releases/$Version"
    Write-Host "[Backend] 上传薄包 app.jar ($appSizeMB MB)..." -ForegroundColor Cyan
    Invoke-Ssh "mkdir -p $remoteRelDir && ln -sfn /opt/aigc/backend/shared-lib $remoteRelDir/lib"
    Invoke-ScpUpload $appJar "$remoteRelDir/app.jar"
    Invoke-Ssh "/opt/aigc/bin/hot-switch-backend.sh $Version"
    Write-Host "[Backend] 蓝绿零停机热切换完成!" -ForegroundColor Green
}

Write-Host "`n========================================" -ForegroundColor Green
Write-Host " 部署完成! 版本: $Version" -ForegroundColor Green
Write-Host " 落地页:   http://$Server/" -ForegroundColor Green
Write-Host " 产品入口: http://$Server/home" -ForegroundColor Green
Write-Host " 健康检查: http://$Server/api/health" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
