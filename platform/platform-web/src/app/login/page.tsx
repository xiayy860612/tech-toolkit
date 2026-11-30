import { LoginView } from "./login-view";

export const metadata = { title: "登录管理后台 · 平台管理" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  return <LoginView error={Array.isArray(error) ? error[0] : error} />;
}
