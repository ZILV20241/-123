import json
import os
from pathlib import Path

project = Path("/srv/stone-radar")
env_file = project / ".dev.vars"
config_file = project / "dist/server/wrangler.json"

variables = {}
for raw_line in env_file.read_text().splitlines():
    line = raw_line.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, value = line.split("=", 1)
    variables[key.strip()] = value.strip()

config = json.loads(config_file.read_text())
config.setdefault("vars", {}).update(variables)
config_file.write_text(json.dumps(config, ensure_ascii=False, separators=(",", ":")))
os.chmod(config_file, 0o600)
print("Applied", len(variables), "private variables to the local Worker configuration.")
