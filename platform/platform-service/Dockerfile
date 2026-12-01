# syntax=docker/dockerfile:1
#
# platform-service：Spring Boot 资源服务器。
# 构建：在 platform/platform-service/ 下执行  docker build -t platform-service .
# 运行：必须通过环境变量提供（无默认值，缺任一项启动失败）：
#   PLATFORM_OIDC_ISSUER_URI         令牌签发者，例如 https://oidc.s2u2m.com/realms/s2u2m
#   PLATFORM_OIDC_AUTHORIZED_PARTY   要求的 azp（同时是 OIDC client id），例如 s2u2m-platform
#   PLATFORM_OIDC_CLIENT_SECRET      OIDC 客户端密钥（部署环境注入，不入镜像）
#   PLATFORM_OIDC_ALLOWED_REDIRECT_URIS / PLATFORM_OIDC_ALLOWED_POST_LOGOUT_REDIRECT_URIS  回跳白名单（逗号分隔）
# 此镜像只在内网被 platform-web 访问，不要把 8080 直接暴露给公网。

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml ./
COPY src ./src
# 测试与覆盖率/格式门禁在 CI 的 `mvn verify` 里跑；镜像构建只负责打包。
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -q -DskipTests -Djacoco.skip=true -Dspotless.check.skip=true package

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /build/target/platform-service-*.jar /app/app.jar
USER app
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1:8080/actuator/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
