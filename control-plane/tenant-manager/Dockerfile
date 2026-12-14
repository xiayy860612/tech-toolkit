# syntax=docker/dockerfile:1
#
# tenant-manager：OIDC Provider + 控制面业务 API。
# 构建：在 control-plane/tenant-manager/ 下执行  docker build -t tenant-manager .
# 运行：所有必填项经环境变量注入（见 .env.example，缺任一项启动失败），密钥不入镜像。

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
COPY --from=build /build/target/tenant-manager-*.jar /app/app.jar
USER app
EXPOSE 8081
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1:8081/actuator/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
