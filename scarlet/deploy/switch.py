"""Manage only the static frontend block in the supplied Caddy template."""

import argparse
from pathlib import Path
import subprocess, shutil, stat, os, tempfile, datetime, re, sys, hashlib

root = Path(__file__).resolve().parent.parent
base = (root.parent / "cloud" / "radar.caddy").read_text().strip()
if base.count("reverse_proxy 127.0.0.1:8799") != 1:
    sys.exit("基础代理配置已变化，请先核对新版本。")
prefix = "# BEGIN STONE RADAR"
suffix = "# END STONE RADAR"


def config(action, web):
    if action == "rollback":
        return base
    cutover = (
        ""
        if action == "verify"
        else """
    @stoneDefault {
        path / /login
        not query classic=1
    }
    redir @stoneDefault /scarlet/ 302
"""
    )
    part = f"""# SCARLET-6 {action}
    {cutover}
    redir /scarlet /scarlet/ 308
    handle_path /scarlet/* {{
        root * {web}
        header Cache-Control "no-store"
        file_server
    }}
    handle {{
        reverse_proxy 127.0.0.1:8799
    }}"""
    return base.replace("reverse_proxy 127.0.0.1:8799", part)


def validate(path):
    subprocess.run(
        ["caddy", "validate", "--adapter", "caddyfile", "--config", str(path)],
        check=True,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["verify", "activate", "rollback"])
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--config", type=Path, default=Path("/etc/caddy/Caddyfile"))
    a = parser.parse_args()
    if a.config.is_symlink() and a.apply:
        sys.exit("配置为符号链接，请人工合并")
    path = a.config.resolve()
    old = path.read_text()
    if old.count(prefix) != 1 or old.count(suffix) != 1:
        sys.exit("未找到唯一的舆镜区块，原文件未改动")
    cur = old[old.index(prefix) : old.index(suffix) + len(suffix)]
    norm = lambda s: re.sub(r"[ \t]+", " ", s.strip())
    static = "/srv/stone-scarlet"
    dest = lambda action: static + "/v6/" + action
    valid = [
        base,
        config("verify", dest("verify")),
        config("activate", dest("activate")),
    ]
    legacy = [
        config(a, f"{static}/v{version}/{a}").replace("# SCARLET-6", f"# SCARLET-{version}")
        for version in (3, 5) for a in ("verify", "activate")
    ]
    if not any(norm(cur) == norm(x) for x in valid + legacy):
        sys.exit(
            "现有 Caddy 区块与仓库或本工具生成的版本不一致。请保留原认证、头部和其他定制路由，人工合并。未改动。"
        )
    if a.action == "activate" and not any(norm(cur) == norm(x) for x in valid[1:]):
        sys.exit("尚未安装只读验收入口，请先执行 verify")
    new = old.replace(cur, config(a.action, dest(a.action)))
    print("操作", a.action, "配置文件", path)
    if a.action != "rollback":
        src = root / ("verify-site" if a.action == "verify" else "existing-site")
        if not (src / "index.html").is_file():
            sys.exit("找不到构建产物")
        out = Path(dest(a.action))
        if any(
            p.is_symlink()
            for p in [src, out, *out.parents, *src.rglob("*"), *out.rglob("*")]
        ):
            sys.exit("部署路径中存在符号链接，已中止")
        if out.exists():

            def digest(folder):
                return {
                    f.relative_to(folder): hashlib.sha256(f.read_bytes()).digest()
                    for f in folder.rglob("*")
                    if f.is_file()
                }

            if digest(src) != digest(out):
                sys.exit("部署目录已存在且内容不同，拒绝覆盖。")
    if new == old and (a.action == "rollback" or out.exists()):
        print("已处于指定模式")
        return
    if a.apply and (not os.geteuid() == 0 or path != Path("/etc/caddy/Caddyfile")):
        sys.exit("应用变更需以 root 执行且使用标准 Caddyfile")
    with tempfile.TemporaryDirectory() as td:
        temp = Path(td) / "Caddyfile"
        temp.write_text(new)
        validate(temp)
        if not a.apply:
            print("预检通过，未写入配置、未重载服务")
            return
        if a.action != "rollback":
            if not out.exists():
                for parent in [out.parent.parent, out.parent]:
                    if not parent.exists():
                        parent.mkdir(mode=0o755)
                        parent.chmod(0o755)
                with tempfile.TemporaryDirectory(dir=out.parent) as stage:
                    tmp = Path(stage) / "site"
                    shutil.copytree(src, tmp)
                    for item in [tmp, *tmp.rglob("*")]:
                        item.chmod(0o755 if item.is_dir() else 0o644)
                    tmp.rename(out)
        if path.read_text() != old:
            sys.exit("预检期间配置已变化，已中止")
        archive = Path("/var/backups/stone-scarlet")
        archive.mkdir(parents=True, exist_ok=True, mode=0o700)
        back = archive / (
            "Caddyfile-" + datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        )
        shutil.copy2(path, back)
        print("原配置副本", back)

        def write(content):
            st = path.stat()
            with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as f:
                f.write(content)
                os.fchown(f.fileno(), st.st_uid, st.st_gid)
                os.fchmod(f.fileno(), stat.S_IMODE(st.st_mode))
            os.replace(f.name, path)

        write(new)
        try:
            validate(path)
            subprocess.run(["systemctl", "reload", "caddy"], check=True)
        except BaseException:
            write(old)
            subprocess.run(["systemctl", "reload", "caddy"], check=False)
            raise
        print("入口已切换，原 Worker 与数据库未改动")


if __name__ == "__main__":
    main()
