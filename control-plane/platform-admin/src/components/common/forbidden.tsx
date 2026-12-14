/** 缺少页面所需权限时显示（FR-041）；服务端仍会对接口返回 403 */
export function Forbidden({ what = "此页面" }: { what?: string }) {
  return (
    <div role="alert" className="space-y-2 py-16 text-center">
      <h1 className="text-2xl font-semibold">无权访问</h1>
      <p className="text-muted">你的账号没有查看{what}的权限（403）。如需访问，请联系平台管理员。</p>
    </div>
  );
}
