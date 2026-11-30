# syntax=docker/dockerfile:1
#
# platform-web：Next.js（界面 + BFF）。
# 构建：在 platform/platform-web/ 下执行  docker build -t platform-web .
# 运行：真实值只通过环境变量注入，镜像里没有任何秘密（.dockerignore 已排除 .env*）：
#   PLATFORM_OIDC_ISSUER_URI         例如 https://oidc.s2u2m.com/realms/s2u2m
#   PLATFORM_OIDC_CLIENT_ID          默认 s2u2m-platform
#   PLATFORM_OIDC_CLIENT_SECRET      必填，缺失时首次读取配置即抛错
#   PLATFORM_BASE_URL                对外地址（https 时会话 cookie 带 Secure）
#   PLATFORM_SERVICE_URL             platform-service 的内网地址，例如 http://platform-service:8080
#   PLATFORM_SESSION_IDLE / PLATFORM_SESSION_ABSOLUTE   默认 30m / 8h
# 会话存放在进程内存：只能运行一个实例，重启后所有人需重新登录（见 AGENTS.md 已知限制）。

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
