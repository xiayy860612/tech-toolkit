import { notFound } from "next/navigation";

/** 兜底：未匹配的路径先经过 (shell) 的登录守卫，已登录再显示"页面不存在" */
export default function CatchAllPage(): never {
  notFound();
}
