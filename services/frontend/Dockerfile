# Myoscope frontend. Phase 3: static placeholder. Phase 4 adds the React (Vite) build stage.
# Build context: services/frontend
FROM nginx:1.30.9-alpine3.24
RUN rm -f /etc/nginx/conf.d/default.conf /etc/nginx/templates/* 2>/dev/null; \
    rm -rf /usr/share/nginx/html/* && chown -R nginx:nginx /var/cache/nginx
COPY nginx.conf /etc/nginx/nginx.conf
COPY public/ /usr/share/nginx/html/
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
