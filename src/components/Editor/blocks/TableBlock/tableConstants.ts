export const NOTION_COLORS = [
  { name: 'default', label: 'Default', bg: 'transparent', preview: 'rgba(255, 255, 255, 0.1)' },
  { name: 'gray', label: 'Gray', bg: 'var(--color-surface-2)', preview: 'var(--color-surface-4)' },
  { name: 'brown', label: 'Brown', bg: 'var(--color-surface-2)', preview: 'var(--color-surface-4)' },
  { name: 'orange', label: 'Orange', bg: 'var(--color-surface-3)', preview: 'var(--color-surface-4)' },
  { name: 'yellow', label: 'Yellow', bg: 'var(--color-surface-2)', preview: 'var(--color-surface-4)' },
  { name: 'green', label: 'Green', bg: 'var(--color-surface-3)', preview: 'var(--color-surface-4)' },
  { name: 'blue', label: 'Blue', bg: 'var(--color-surface-3)', preview: 'var(--color-surface-4)' },
  { name: 'purple', label: 'Purple', bg: 'var(--color-surface-2)', preview: 'var(--color-surface-4)' },
  { name: 'pink', label: 'Pink', bg: 'var(--color-surface-2)', preview: 'var(--color-surface-4)' },
  { name: 'red', label: 'Red', bg: 'var(--color-surface-3)', preview: 'var(--color-surface-4)' },
];

export const SELECT_TAG_COLORS = [
  { name: 'gray', bg: 'var(--color-surface-2)', text: 'var(--color-fg)' },
  { name: 'brown', bg: 'var(--color-surface-2)', text: 'var(--color-fg)' },
  { name: 'orange', bg: 'var(--color-surface-3)', text: 'var(--color-fg)' },
  { name: 'yellow', bg: 'var(--color-surface-2)', text: 'var(--color-fg)' },
  { name: 'green', bg: 'var(--color-surface-3)', text: 'var(--color-fg)' },
  { name: 'blue', bg: 'var(--color-surface-3)', text: 'var(--color-fg)' },
  { name: 'purple', bg: 'var(--color-surface-2)', text: 'var(--color-fg)' },
  { name: 'pink', bg: 'var(--color-surface-2)', text: 'var(--color-fg)' },
  { name: 'red', bg: 'var(--color-surface-3)', text: 'var(--color-fg)' }
];

export const SUMMARY_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'count', label: 'Count' },
  { value: 'max', label: 'Max' },
  { value: 'min', label: 'Min' }
];

export function isNumericValue(str: unknown): boolean {
  if (typeof str !== 'string' || !str.trim()) return false;
  const clean = str.replace(/[$,€£%]/g, '').replace(/,/g, '').trim();
  return !isNaN(Number(clean)) && isFinite(Number(clean));
}
