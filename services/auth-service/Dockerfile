# syntax=docker/dockerfile:1.7
# Myoscope auth-service. Build context: services/auth-service
#   runtime : docker build --target runtime -t myoscope-auth-service .
#   tests   : docker build --target test -t myoscope-auth-service:test .
#             docker run --rm --network host -v /var/run/docker.sock:/var/run/docker.sock myoscope-auth-service:test
#             (Testcontainers starts PostgreSQL next to the test container.)
ARG BUILD_IMAGE=maven:3.9.16-eclipse-temurin-25-noble
ARG RUNTIME_IMAGE=eclipse-temurin:25.0.5.1_2-jre-alpine-3.24

FROM ${BUILD_IMAGE} AS deps
WORKDIR /build
COPY pom.xml .
RUN mvn -B -q dependency:go-offline -DexcludeReactor=true

FROM deps AS build
COPY src ./src
RUN mvn -B -q package -DskipTests

FROM deps AS test
COPY src ./src
ENV TESTCONTAINERS_HOST_OVERRIDE=localhost
CMD ["mvn", "-B", "verify"]

FROM ${RUNTIME_IMAGE} AS runtime
RUN addgroup -S -g 10001 app && adduser -S -D -u 10001 -G app -H -h /nonexistent app \
 && mkdir -p /var/lib/myoscope-auth/keys && chown -R app:app /var/lib/myoscope-auth
WORKDIR /app
COPY --from=build /build/target/app.jar /app/app.jar
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health/readiness >/dev/null || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-XX:+ExitOnOutOfMemoryError", "-jar", "/app/app.jar"]
