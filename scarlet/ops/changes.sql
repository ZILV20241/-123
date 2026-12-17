-- Optional, additive SQLite/D1 extension. Apply once to the target DB after backup.
CREATE TABLE IF NOT EXISTS zero_updates (
  rev INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id TEXT NOT NULL UNIQUE,
  at INTEGER NOT NULL,
  likes INTEGER NOT NULL,
  comments INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS zero_post_update AFTER UPDATE OF data ON posts
WHEN OLD.data IS NOT NEW.data
BEGIN
  INSERT OR REPLACE INTO zero_updates(post_id,at,likes,comments)
  VALUES (NEW.id, CAST(strftime('%s','now') AS INTEGER)*1000,
    max(0,coalesce(json_extract(NEW.data,'$.likes')-json_extract(OLD.data,'$.likes'),0)),
    max(0,coalesce(json_extract(NEW.data,'$.comments')-json_extract(OLD.data,'$.comments'),0)));
END;
CREATE TRIGGER IF NOT EXISTS zero_post_delete AFTER DELETE ON posts
BEGIN
  INSERT OR REPLACE INTO zero_updates(post_id,at,likes,comments)
  VALUES (OLD.id,CAST(strftime('%s','now') AS INTEGER)*1000,0,0);
END;
CREATE INDEX IF NOT EXISTS zero_posts_time ON posts(at);
