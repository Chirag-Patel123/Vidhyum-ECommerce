/**
 * Generic client-side row sorter supporting numbers, dates, booleans, and strings.
 */
export function sortRows(rows, orderBy, order = "asc", accessorMap = {}) {
  if (!orderBy) return rows;
  const getter = accessorMap[orderBy] || ((row) => row?.[orderBy]);
  const factor = order === "desc" ? -1 : 1;

  return [...rows].sort((a, b) => {
    const va = getter(a);
    const vb = getter(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor;
    if (typeof va === "boolean" && typeof vb === "boolean") return (Number(va) - Number(vb)) * factor;
    return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
}
