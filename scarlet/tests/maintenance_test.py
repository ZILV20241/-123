from contextlib import closing
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "ops" / "maintenance.py"


class Maintenance(unittest.TestCase):
    def test_local_only(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            db = root / "source.db"
            with closing(sqlite3.connect(db)) as conn:
                conn.executescript("""CREATE TABLE posts(at INTEGER, data TEXT);
                INSERT INTO posts VALUES((strftime('%s','now')-60)*1000,
                '{"platform":"xhs","mood":2,"text":"secret"}');""")
            args = [sys.executable, SCRIPT, "--db", db, "--backup-dir", root,
                    "--period", "week", "--report-dir", root]
            for _ in range(2):
                subprocess.run(args, check=True, capture_output=True)
            self.assertEqual(len(list(root.glob("*.sqlite"))), 2)
            with closing(sqlite3.connect(next(root.glob("*.sqlite")))) as backup:
                self.assertEqual(backup.execute("SELECT count(*) FROM posts").fetchone()[0], 1)
            text = next(root.glob("*.txt")).read_text()
            self.assertIn("小红书 1 条，负面 1 条", text)
            self.assertNotIn("secret", text)
            for pattern in ("*.sqlite", "*.txt"):
                self.assertEqual(next(root.glob(pattern)).stat().st_mode & 0o777, 0o600)


if __name__ == "__main__":
    unittest.main()
