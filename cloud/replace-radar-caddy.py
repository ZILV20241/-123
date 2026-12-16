from pathlib import Path

path = Path("/etc/caddy/Caddyfile")
text = path.read_text()
replacement = Path("/tmp/radar-auth.caddy").read_text().strip()
start_marker = "# BEGIN STONE RADAR"
end_marker = "# END STONE RADAR"
start = text.index(start_marker)
end = text.index(end_marker, start) + len(end_marker)
path.write_text(text[:start] + replacement + text[end:])
