"""Create one RADAR_TEAM entry on an administrator's private terminal."""
import argparse
from base64 import urlsafe_b64encode
from getpass import getpass
from hashlib import pbkdf2_hmac
import json
import secrets
import sys


def encode(b):
    return urlsafe_b64encode(b).decode("ascii").rstrip("=")


def entry(user, role, password):
    salt = secrets.token_bytes(16)
    digest = pbkdf2_hmac("sha256", password.encode(), salt, 210000, 32)
    return dict(user=user, role=role, salt=encode(salt), hash=encode(digest))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("user")
    parser.add_argument("role", choices=("operator", "viewer"))
    args = parser.parse_args()
    if not sys.stdin.isatty() or not args.user.strip():
        parser.error("请在交互终端输入有效账号")
    password = getpass("成员密码（至少 12 位） ")
    if len(password) < 12 or password != getpass("再次输入 "):
        parser.error("密码长度不足或两次输入不一致")
    print(json.dumps(entry(args.user.strip(), args.role, password), ensure_ascii=False))
