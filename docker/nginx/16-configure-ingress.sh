#!/bin/sh
set -eu

peer=${INGRESS_PROXY_IP:-}
if [ -n "$peer" ]; then
    # Only an exact IPv4 or IPv6 address. Nginx also checks the address syntax.
    # Reject everything that can be interpreted as a caller-selectable range,
    # Unix socket, host name, or Nginx configuration.
    if ! printf '%s\n' "$peer" | awk '
        /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ {
            n = split($0, part, /\./)
            for (i = 1; i <= n; i++) {
                if (length(part[i]) > 3 || (length(part[i]) > 1 && part[i] ~ /^0/) || part[i] + 0 > 255) exit 1
            }
            valid = $0 != "0.0.0.0"
        }
        /^[[:xdigit:]:]+$/ && /:/ {
            text = $0
            double = gsub(/::/, "!", text)
            if (double > 1 || text ~ /:!|!:|^:|:$/) exit 1
            gsub(/!/, ":", text)
            n = split(text, part, ":")
            groups = 0
            nonzero = 0
            for (i = 1; i <= n; i++) {
                if (length(part[i]) > 4) exit 1
                if (part[i] != "") groups++
                if (part[i] ~ /[1-9A-Fa-f]/) nonzero = 1
            }
            valid = nonzero && ((double == 0 && groups == 8) || (double == 1 && groups < 8))
        }
        END { if (NR != 1 || !valid) exit 1 }
    '; then
        echo 'INGRESS_PROXY_IP must be one exact IPv4 or IPv6 peer address.' >&2
        exit 1
    fi
fi

render() {
    if [ -n "$peer" ]; then
        printf 'set_real_ip_from %s;\nreal_ip_header X-Real-IP;\nreal_ip_recursive off;\n' "$peer"
    fi
    printf 'geo $realip_remote_addr $starter_ingress_peer {\n    default 0;\n'
    [ -z "$peer" ] || printf '    %s 1;\n' "$peer"
    printf '}\n'
}

if [ "${1:-}" = --render ]; then
    render
else
    render > /etc/nginx/conf.d/starter-ingress.conf
fi
