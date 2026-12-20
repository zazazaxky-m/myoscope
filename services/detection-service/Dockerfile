# syntax=docker/dockerfile:1.7
# Myoscope detection-service. Build context: services/detection-service
#   runtime : docker build --target runtime -t myoscope-detection-service .
#   tests   : docker build --target test -t myoscope-detection-service:test .
#             docker run --rm --network host -v /var/run/docker.sock:/var/run/docker.sock myoscope-detection-service:test
#             (Testcontainers starts PostgreSQL and SeaweedFS next to the test container.)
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
# ffprobe/ffmpeg validate uploads.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
COPY src ./src
ENV TESTCONTAINERS_HOST_OVERRIDE=localhost
CMD ["mvn", "-B", "verify"]

FROM ${RUNTIME_IMAGE} AS runtime
# ffprobe/ffmpeg validate uploads (duration, format) before they are stored.
RUN apk add --no-cache ffmpeg \
 && addgroup -S -g 10001 app && adduser -S -D -u 10001 -G app -H -h /nonexistent app
WORKDIR /app
COPY --from=build /build/target/app.jar /app/app.jar
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health/readiness >/dev/null || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-XX:+ExitOnOutOfMemoryError", "-jar", "/app/app.jar"]
