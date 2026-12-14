# syntax=docker/dockerfile:1
#
# platform-admin：Next.js（管理界面 + BFF，tenant-manager 的 OIDC 机密客户端）。
# 构建：在 control-plane/platform-admin/ 下执行  docker build -t platform-admin .
# 运行：真实值只通过环境变量注入，镜像里没有任何秘密（.dockerignore 已排除 .env*）：
#   PLATFORM_ADMIN_BASE_URL            对外地址（https 时会话 cookie 带 Secure）
#   TENANT_MANAGER_URL                 tenant-manager 内网地址，例如 http://tenant-manager:8081
#   TENANT_MANAGER_ISSUER_URI          tenant-manager 对外 issuer（可选，缺省等于 TENANT_MANAGER_URL）
#   TENANT_MANAGER_CLIENT_ID / TENANT_MANAGER_CLIENT_SECRET   OIDC 客户端凭据（secret 只用 --env-file 或编排系统的 secret 注入）
#   PLATFORM_ADMIN_SESSION_IDLE_SECONDS / PLATFORM_ADMIN_SESSION_ABSOLUTE_SECONDS   会话时长（可选）
# 会话存在本进程内存里：只能运行一个实例，重启后所有人需重新登录（见 AGENTS.md 已知限制）。

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
# 运行 next.config.ts 需要完整依赖；后续若改用 output: "standalone" 可显著缩小镜像
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --chown=node:node package.json next.config.ts ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1:3000/login || exit 1
CMD ["node_modules/.bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
