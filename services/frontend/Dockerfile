# Myoscope frontend: React + Vite build (Node 26 LTS), served by unprivileged Nginx.
# Build context: services/frontend
#   docker build --target test    -> lint + typecheck + Vitest (make test-frontend)
#   docker build --target runtime -> static web app (default)

FROM node:26.15.1-trixie-slim AS deps
WORKDIR /app
ENV npm_config_update_notifier=false
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit

FROM deps AS source
COPY index.html vite.config.ts eslint.config.js tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY public/ public/
COPY src/ src/

FROM source AS test
CMD ["npm", "run", "check"]

FROM source AS build
# Optional contact for privacy requests (footer and privacy page).
ARG VITE_PRIVACY_CONTACT=""
ENV VITE_PRIVACY_CONTACT=${VITE_PRIVACY_CONTACT}
RUN npm run build

FROM nginx:1.30.9-alpine3.24 AS runtime
RUN rm -f /etc/nginx/conf.d/default.conf /etc/nginx/templates/* 2>/dev/null; \
    rm -rf /usr/share/nginx/html/* && chown -R nginx:nginx /var/cache/nginx
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
