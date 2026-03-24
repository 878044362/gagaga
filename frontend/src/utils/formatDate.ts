/**
 * 将后端返回的日期（YYYY-MM-DD 或 ISO 字符串）格式化为仅显示 YYYY-MM-DD。
 */
export function formatDateOnly(value: string | null | undefined): string {
  if (value == null || value === '') return '';
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // ISO: 2026-01-23T16:00:00.000Z → 取日期部分（与常见 DATE 序列化一致）
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
