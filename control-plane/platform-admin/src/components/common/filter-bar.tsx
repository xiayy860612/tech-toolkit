import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

/** 搜索 + 状态过滤：普通 GET 表单（无需脚本即可用，结果可分享链接） */
export function FilterBar({
  q,
  status,
  statuses,
  placeholder,
}: {
  q: string;
  status: string;
  statuses: { value: string; label: string }[];
  placeholder: string;
}) {
  return (
    <form method="get" role="search" className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <label htmlFor="filter-q" className="text-sm font-medium">
          关键字
        </label>
        <Input id="filter-q" name="q" defaultValue={q} placeholder={placeholder} className="w-72" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="filter-status" className="text-sm font-medium">
          状态
        </label>
        <Select id="filter-status" name="status" defaultValue={status}>
          <option value="">全部</option>
          {statuses.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>
      <Button type="submit" variant="outline">
        搜索
      </Button>
    </form>
  );
}
