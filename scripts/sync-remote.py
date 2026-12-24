#!/usr/bin/env python3
"""
增量同步工具（基于 SSH/Paramiko + 单条 tar 字节流传输）：
- 一次远程扫描获取文件清单（relpath, size），仅传输新增或大小变化的文件
- 支持同步单个文件或整个目录
- 可选 --delete 清理远程多余文件
"""

from __future__ import annotations

import argparse
import io
import json
import os
import posixpath
import sys
import tarfile
import time
from pathlib import Path

import paramiko


def fmt_mb(n: int) -> str:
    return f"{n / 1048576:.2f} MB"


def connect_ssh(host: str, user: str, key_path: str, retries: int = 5) -> paramiko.SSHClient:
    pkey = paramiko.RSAKey.from_private_key_file(key_path)
    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        try:
            client.connect(host, username=user, pkey=pkey, timeout=25, banner_timeout=30, auth_timeout=30)
            transport = client.get_transport()
            if transport:
                transport.set_keepalive(15)
            return client
        except Exception as e:
            last_err = e
            try:
                client.close()
            except Exception:
                pass
            if attempt < retries:
                wait = attempt * 2
                print(f"[ssh] 连接重试 {attempt}/{retries} ({e}), {wait}s 后重试...", file=sys.stderr)
                time.sleep(wait)
    raise RuntimeError(f"SSH connection failed after {retries} attempts: {last_err}")


def exec_checked(client: paramiko.SSHClient, cmd: str) -> tuple[str, str]:
    stdin, stdout, stderr = client.exec_command(cmd)
    out = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace")
    code = stdout.channel.recv_exit_status()
    if code != 0:
        raise RuntimeError(f"Remote command failed (exit {code}): {cmd}\n{err}")
    return out, err


def get_remote_manifest(client: paramiko.SSHClient, remote_dir: str) -> dict[str, int]:
    script = f"""
import json, os
root = {remote_dir!r}
out = {{}}
if os.path.isdir(root):
    for dp, _, fns in os.walk(root):
        for fn in fns:
            p = os.path.join(dp, fn)
            rel = os.path.relpath(p, root).replace(os.sep, '/')
            try:
                out[rel] = os.path.getsize(p)
            except OSError:
                pass
print(json.dumps(out))
"""
    cmd = f"mkdir -p {remote_dir} && python3 -"
    stdin, stdout, stderr = client.exec_command(cmd)
    stdin.write(script)
    stdin.channel.shutdown_write()
    out = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace")
    code = stdout.channel.recv_exit_status()
    if code != 0:
        raise RuntimeError(f"Failed to read remote manifest (exit {code}): {err}")
    return json.loads(out) if out.strip() else {}


def sync_directory(
    client: paramiko.SSHClient,
    local_dir: Path,
    remote_dir: str,
    delete_extra: bool = False,
) -> None:
    if not local_dir.is_dir():
        raise FileNotFoundError(f"Local directory does not exist: {local_dir}")

    t0 = time.time()
    remote_manifest = get_remote_manifest(client, remote_dir)

    local_files: dict[str, tuple[Path, int]] = {}
    for p in sorted(local_dir.rglob("*")):
        if p.is_file():
            rel = p.relative_to(local_dir).as_posix()
            local_files[rel] = (p, p.stat().st_size)

    to_upload: list[tuple[str, Path, int]] = []
    for rel, (p, sz) in local_files.items():
        if remote_manifest.get(rel) != sz:
            to_upload.append((rel, p, sz))

    to_delete: list[str] = []
    if delete_extra:
        to_delete = sorted(set(remote_manifest.keys()) - set(local_files.keys()))

    total_upload_bytes = sum(sz for _, _, sz in to_upload)
    print(
        f"[sync] {local_dir} -> {remote_dir}: "
        f"总计 {len(local_files)} 个文件, 需上传 {len(to_upload)} 个 ({fmt_mb(total_upload_bytes)}), 需删除 {len(to_delete)} 个"
    )

    if to_upload:
        # 分批 tar 流传输（每批不超过 40MB），便于输出进度并避免单条长连接中断
        batches: list[list[tuple[str, Path, int]]] = []
        cur_batch: list[tuple[str, Path, int]] = []
        cur_size = 0
        max_batch = 40 * 1024 * 1024
        for item in to_upload:
            if cur_batch and cur_size + item[2] > max_batch:
                batches.append(cur_batch)
                cur_batch = []
                cur_size = 0
            cur_batch.append(item)
            cur_size += item[2]
        if cur_batch:
            batches.append(cur_batch)

        uploaded_bytes = 0
        for idx, batch in enumerate(batches, 1):
            batch_bytes = sum(x[2] for x in batch)
            stdin, stdout, stderr = client.exec_command(f"tar -xf - -C {remote_dir}")
            try:
                with tarfile.open(fileobj=stdin, mode="w|") as tf:
                    for rel, p, sz in batch:
                        ti = tf.gettarinfo(str(p), arcname=rel)
                        ti.mode = 0o644
                        with open(p, "rb") as f:
                            tf.addfile(ti, f)
                stdin.channel.shutdown_write()
            except Exception:
                stdin.close()
                raise
            err = stderr.read().decode("utf-8", "replace")
            code = stdout.channel.recv_exit_status()
            if code != 0:
                raise RuntimeError(f"Remote tar extract failed (exit {code}): {err}")
            uploaded_bytes += batch_bytes
            elapsed = max(time.time() - t0, 0.001)
            print(
                f"  批次 {idx}/{len(batches)} 完成: {fmt_mb(uploaded_bytes)} / {fmt_mb(total_upload_bytes)} "
                f"({elapsed:.1f}s)"
            )

    if to_delete:
        del_script = f"""
import os
root = {remote_dir!r}
for rel in {to_delete!r}:
    p = os.path.join(root, rel)
    if os.path.isfile(p) or os.path.islink(p):
        os.unlink(p)
"""
        stdin, stdout, stderr = client.exec_command("python3 -")
        stdin.write(del_script)
        stdin.channel.shutdown_write()
        err = stderr.read().decode("utf-8", "replace")
        code = stdout.channel.recv_exit_status()
        if code != 0:
            raise RuntimeError(f"Remote delete failed (exit {code}): {err}")

    if to_upload:
        exec_checked(client, f"find {remote_dir} -type d -exec chmod 755 {{}} +")

    print(f"[sync] 完成 ({time.time() - t0:.1f}s)")


def sync_single_file(client: paramiko.SSHClient, local_file: Path, remote_file: str) -> None:
    if not local_file.is_file():
        raise FileNotFoundError(f"Local file does not exist: {local_file}")
    local_size = local_file.stat().st_size
    remote_dir = posixpath.dirname(remote_file)
    check_cmd = f"stat -c '%s' {remote_file} 2>/dev/null || echo -1"
    out, _ = exec_checked(client, check_cmd)
    if out.strip() == str(local_size):
        # 比较 sha256 确保内容一致
        import hashlib

        h = hashlib.sha256(local_file.read_bytes()).hexdigest()
        r_out, _ = exec_checked(client, f"sha256sum {remote_file} | awk '{{print $1}}'")
        if r_out.strip() == h:
            print(f"[sync] {local_file.name} 未变化，跳过上传")
            return

    exec_checked(client, f"mkdir -p {remote_dir}")
    sftp = client.open_sftp()
    try:
        tmp_remote = f"{remote_file}.upload-tmp"
        print(f"[sync] 上传 {local_file.name} ({fmt_mb(local_size)}) -> {remote_file}")
        sftp.put(str(local_file), tmp_remote)
        sftp.chmod(tmp_remote, 0o644)
    finally:
        sftp.close()
    exec_checked(client, f"mv -f {remote_file}.upload-tmp {remote_file}")
    print("[sync] 单文件同步完成")


def main() -> None:
    parser = argparse.ArgumentParser(description="Incremental tar-over-SSH sync tool")
    parser.add_argument("--host", required=True)
    parser.add_argument("--user", default="root")
    parser.add_argument("--key", required=True)
    parser.add_argument("--local")
    parser.add_argument("--remote")
    parser.add_argument("--delete", action="store_true")
    parser.add_argument("--file", action="store_true", help="Sync single file instead of directory")
    parser.add_argument("--exec", dest="exec_cmd", help="Execute a remote command over SSH")
    parser.add_argument("--exec-stdin", action="store_true", help="Read remote command verbatim from stdin")
    args = parser.parse_args()

    client = connect_ssh(args.host, args.user, args.key)
    try:
        if args.exec_cmd or args.exec_stdin:
            cmd = sys.stdin.read() if args.exec_stdin else args.exec_cmd
            stdin, stdout, stderr = client.exec_command(cmd)
            out = stdout.read().decode("utf-8", "replace")
            err = stderr.read().decode("utf-8", "replace")
            code = stdout.channel.recv_exit_status()
            if out:
                sys.stdout.write(out)
            if err:
                sys.stderr.write(err)
            raise SystemExit(code)
        if not args.local or not args.remote:
            parser.error("--local and --remote are required unless --exec is specified")
        if args.file:
            sync_single_file(client, Path(args.local), args.remote)
        else:
            sync_directory(client, Path(args.local), args.remote, delete_extra=args.delete)
    finally:
        client.close()


if __name__ == "__main__":
    main()
