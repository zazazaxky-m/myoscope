#!/bin/sh
# Trust X-Forwarded-For only from the reverse proxy in front of the gateway, so rate limits and
# logs see the real visitor instead of the proxy. TRUSTED_PROXY_CIDRS: comma- or space-separated
# CIDRs (e.g. the Docker bridge range the host proxy connects from). Empty: no proxy in front,
# the connecting address is the client (local development).
set -eu
out=/etc/nginx/conf.d/00-trusted-proxies.conf
cidrs=$(printf '%s' "${TRUSTED_PROXY_CIDRS:-}" | tr ',' ' ')
rm -f "$out"
[ -n "$(printf '%s' "$cidrs" | tr -d ' ')" ] || exit 0
for c in $cidrs; do
  case "$c" in
    *[!0-9a-fA-F:./]*) echo "TRUSTED_PROXY_CIDRS: invalid entry '$c'" >&2; exit 1 ;;
  esac
done
{
  echo "# Generated at start from TRUSTED_PROXY_CIDRS."
  for c in $cidrs; do echo "set_real_ip_from $c;"; done
  echo "real_ip_header X-Forwarded-For;"
  echo "real_ip_recursive on;"
} > "$out"
echo "trusted proxies: $cidrs"
