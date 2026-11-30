/** 标注页面上的数据是示例（FR-017）；用文字而非仅靠颜色表达 */
export function SampleBadge() {
  return (
    <span className="rounded-full bg-[var(--color-warning-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-warning-text)]">
      示例数据
    </span>
  );
}
