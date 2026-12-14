#!/usr/bin/env bash
# 安全自检（T065）：服务端模块均 server-only；浏览器包不含机密字样；仓库不含疑似秘密。
# 用法：先 `npm run build`，再 `npm run security:check`。不读取 .env.local，也不打印任何机密值。
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
err() { echo "FAIL: $*" >&2; fail=1; }

# 1) src/lib/** 的服务端模块必须 import "server-only"。
#    白名单（浏览器端也会用到、不含机密的纯函数/纯类型文件）：
#      utils.ts / api-client.ts / mutate.ts —— 浏览器侧工具与 fetch 封装
#      permissions.ts / problem-message.ts / list-params.ts / uuid.ts —— 纯函数与纯类型
#      service-client/types.generated.ts —— 由 OpenAPI 生成的纯类型
allow='^src/lib/(utils\.ts|api-client\.ts|mutate\.ts|permissions\.ts|problem-message\.ts|list-params\.ts|uuid\.ts|service-client/types\.generated\.ts)$'
while IFS= read -r f; do
  [[ "$f" =~ $allow ]] && continue
  grep -q 'import "server-only"' "$f" || err "$f 缺少 import \"server-only\""
done < <(find src/lib -type f \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.d.ts' ! -path '*/__tests__/*' | sort)

# 2) 浏览器包（.next/static）不得含机密字样，也不得含环境变量里的机密值（只在内存比对，不打印）。
if [ ! -d .next/static ]; then
  err ".next/static 不存在，请先运行 npm run build"
else
  for term in client_secret refresh_token id_token_hint TENANT_MANAGER_CLIENT_SECRET pa_sid; do
    if grep -rqIF -- "$term" .next/static; then err "浏览器包含有字样 \"$term\""; fi
  done
  for var in TENANT_MANAGER_CLIENT_SECRET; do
    val="${!var:-}"
    if [ "${#val}" -ge 8 ] && grep -rqIF -- "$val" .next/static; then err "浏览器包含有环境变量 $var 的值"; fi
  done
fi

# 2b) 客户端组件（"use client"）不得接触令牌或 client secret：令牌只在服务端会话里。
while IFS= read -r f; do
  if grep -qE 'accessToken|refreshToken|idToken|clientSecret|TENANT_MANAGER_CLIENT_SECRET' "$f"; then
    err "$f（客户端组件）出现令牌或 client secret 相关标识"
  fi
done < <(grep -rl --include='*.ts' --include='*.tsx' '^"use client"' src | sort)

# 2c) 令牌/secret 只允许出现在服务端模块（带 server-only 的 src/lib 或 src/app 路由）。
if grep -rnE 'process\.env\.[A-Z_]*SECRET' src --include='*.ts' --include='*.tsx' | grep -v 'src/lib/config.ts' >/dev/null 2>&1; then
  err "除 src/lib/config.ts 外不得直接读取 *SECRET 环境变量"
fi

# 3) 仓库（已跟踪 + 未忽略的新文件）不得含疑似秘密：JWT 形态、client_secret=<8 位以上非占位值>。
#    .env.local 等被 .gitignore 忽略的文件不在扫描范围内。
files=$(git ls-files -co --exclude-standard . | grep -v -e '^scripts/security-check.sh$' -e 'package-lock.json$')
if [ -n "$files" ]; then
  # shellcheck disable=SC2086
  if grep -nE 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.' $files >/dev/null 2>&1; then
    err "跟踪文件中发现 JWT 形态字符串"
  fi
  # shellcheck disable=SC2086
  hits=$(grep -nEi 'client_secret=\s*["'\'']?[A-Za-z0-9_./+-]{8,}' $files 2>/dev/null \
    | grep -viE 'replace-me|your-|changeme|example|placeholder|<[^>]+>|process\.env|test-client-secret|e2e-client-secret' || true)
  [ -n "$hits" ] && err "跟踪文件中发现疑似 client_secret 值（仅列出位置）：$(echo "$hits" | cut -d: -f1,2 | tr '\n' ' ')"
fi

if [ "$fail" -eq 0 ]; then echo "security-check: OK"; fi
exit "$fail"
