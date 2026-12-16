export function csvEscape(value: string | number) {
  const text = String(value).replace(/^[\s]*[=+@-]/u, (m) => "'" + m);
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv(headers: string[], rows: Array<Array<string | number>>) {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n")}`;
}

export function downloadTextFile(
  filename: string,
  content: string,
  type = "text/plain;charset=utf-8",
) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
