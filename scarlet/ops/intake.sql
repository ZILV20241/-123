-- Additive, no edits to historical rows. Apply before switching the server.
CREATE INDEX IF NOT EXISTS intake_url ON posts(json_extract(data,'$.url'));
CREATE INDEX IF NOT EXISTS intake_web_url ON posts(json_extract(data,'$.webUrl'));
CREATE UNIQUE INDEX IF NOT EXISTS intake_identity ON posts(json_extract(data,'$.noteKey'));
