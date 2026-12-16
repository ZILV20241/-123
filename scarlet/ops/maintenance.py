"""One-shot maintenance for the self-hosted SQLite installation only."""
import argparse
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sqlite3
import tempfile
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.parse import urlsplit

CST = timezone(timedelta(hours=8))
LABELS = dict(morning="晨报", evening="晚报", week="周报", month="月报", year="年度总结")


def window(now, period):
    end = now.astimezone(CST)
    if period in ("morning", "evening"):
        hour = 8 if period == "morning" else 18
        cutoff = end.replace(hour=hour, minute=0, second=0, microsecond=0)
        end = cutoff if cutoff <= end else cutoff - timedelta(days=1)
        return end - timedelta(days=1), end
    if period == "week":
        return end - timedelta(days=7), end
    start = end.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return (start.replace(month=1) if period == "year" else start), end


def summary(db, now, period):
    start, end = window(now, period)
    times = [int(t.timestamp()*1000) for t in (start, end)]
    counts = db.execute("""
        SELECT CASE json_extract(data,'$.platform')
            WHEN 'xhs' THEN '小红书' WHEN 'dy' THEN '抖音' ELSE '其他' END AS source,
            count(*), sum(CASE WHEN json_extract(data,'$.mood')=2 THEN 1 ELSE 0 END)
        FROM posts WHERE at>? AND at<=? GROUP BY 1 ORDER BY 2 DESC,1""", times).fetchall()
    total, bad = (sum(r[i] for r in counts) for i in (1, 2))
    rate = f"{bad/total:.1%}" if total else "暂无数据"
    return "\n".join([
        f"舆镜 · {LABELS[period]}",
        f"{start:%Y-%m-%d %H:%M} — {end:%Y-%m-%d %H:%M} 北京时间",
        f"入库 {total} 条，负面 {bad} 条，负面占比 {rate}。",
        *[f"{name} {n} 条，负面 {m} 条。" for name, n, m in counts],
        "仅反映已采集内容。"
    ])


@contextmanager
def output(directory, name):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=directory) as folder:
        target = Path(folder) / name
        target.touch(mode=0o600, exist_ok=False)
        yield target
        # Atomic publication without overwriting a previous run.
        os.link(target, directory / name)
        print(directory / name)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def deliver(message):
    url = os.getenv("ZERO_REPORT_WEBHOOK", "")
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or parts.username:
        raise SystemExit("请配置 HTTPS 飞书自定义机器人地址")
    payload = {"msg_type": "text", "content": {"text": message}}
    request = Request(url, data=json.dumps(payload).encode(),
                      headers={"Content-Type": "application/json"})
    try:
        with build_opener(NoRedirect()).open(request, timeout=12) as response:
            result = json.loads(response.read(65536))
            if result.get("code", result.get("StatusCode")) == 0:
                return
    except Exception:
        # A remote error may contain the secret URL.
        pass
    raise SystemExit("发送未确认，请检查机器人设置与消息记录")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True, type=Path)
    parser.add_argument("--backup-dir", type=Path)
    parser.add_argument("--report-dir", type=Path)
    parser.add_argument("--period", choices=LABELS, default="morning")
    parser.add_argument("--send", action="store_true")
    args = parser.parse_args()
    if not (args.report_dir or args.backup_dir) or (args.send and not args.report_dir):
        parser.error("须指定输出目录，发送须指定报表目录")
    db_path = args.db.resolve(strict=True)
    now = datetime.now(CST)
    stamp = now.strftime("%Y%m%d-%H%M%S-%f")
    with closing(sqlite3.connect(db_path.as_uri()+"?mode=ro", uri=True, timeout=10)) as db:
        db.execute("SELECT data,at FROM posts LIMIT 1")
        if args.backup_dir:
            with output(args.backup_dir, f"radar-{stamp}.sqlite") as dest:
                with closing(sqlite3.connect(dest)) as copy:
                    db.backup(copy, pages=512)
                    if copy.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                        raise SystemExit("备份完整性检查失败")
        if args.report_dir:
            msg = summary(db, now, args.period)
            with output(args.report_dir, f"{args.period}-{stamp}.txt") as dest:
                dest.write_text(msg+"\n", encoding="utf-8")
    if args.send:
        deliver(msg)


if __name__ == "__main__":
    main()
