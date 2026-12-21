/**
 * Convert an array of objects to a properly escaped RFC 4180 CSV string
 * and trigger a browser download.
 */
export function exportToCsv(filename, rows, columns) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return false;
  }

  const escapeCell = (value) => {
    if (value === null || value === undefined) return "";
    const str = String(value).replace(/\r\n|\r|\n/g, " ");
    if (str.includes('"') || str.includes(",") || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const cols = columns.map((c) => (typeof c === "string" ? { key: c, label: c } : c));
  const header = cols.map((c) => escapeCell(c.label)).join(",");
  const body = rows.map((row) =>
    cols
      .map((c) => {
        const val = typeof c.value === "function" ? c.value(row) : row[c.key];
        return escapeCell(val);
      })
      .join(",")
  );

  // Add UTF-8 BOM so Excel opens special characters properly
  const csvContent = "\uFEFF" + [header, ...body].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename.endsWith(".csv") ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
