DELETE FROM alerts WHERE json_extract(data, '$.post') IN (
  SELECT id FROM posts
  WHERE json_extract(data, '$.platform') = 'xhs'
    AND json_extract(data, '$.author') IN ('京东-扫地机自营券', 'ATAO', 'E起拆品牌')
);
DELETE FROM posts
WHERE json_extract(data, '$.platform') = 'xhs'
  AND json_extract(data, '$.author') IN ('京东-扫地机自营券', 'ATAO', 'E起拆品牌');
