# Myoscope gateway (Nginx stable). Build context: services/gateway
FROM nginx:1.30.9-alpine3.24

# Run as the unprivileged nginx user: config rendered at start goes to conf.d, temp files to /tmp.
RUN rm -f /etc/nginx/conf.d/default.conf \
 && chown -R nginx:nginx /etc/nginx/conf.d /var/cache/nginx
COPY nginx.conf /etc/nginx/nginx.conf
COPY snippets/ /etc/nginx/snippets/
COPY templates/ /etc/nginx/templates/
COPY --chmod=755 entrypoint/25-trusted-proxies.sh /docker-entrypoint.d/25-trusted-proxies.sh
# Only these variables are substituted into the templates; nginx's own $variables are left alone.
ENV NGINX_ENVSUBST_FILTER="^(S3_BUCKET|CORS_ALLOWED_ORIGIN_REGEX|GATEWAY_HSTS)$" \
    S3_BUCKET=myoscope-audio \
    CORS_ALLOWED_ORIGIN_REGEX="" \
    GATEWAY_HSTS="" \
    TRUSTED_PROXY_CIDRS=""
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
