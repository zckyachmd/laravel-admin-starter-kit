FROM node:26.15.0-bookworm-slim AS node
WORKDIR /workspace/web

FROM node AS frontend
ARG VITE_SUPPORT_EMAIL
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
ARG VITE_BRAND_TAGLINE
RUN npm run build

FROM php:8.5.14-fpm-bookworm@sha256:8d7da055fe7a7992630ce226c5b8845000a465c602a5170cbe0064345a9109d1 AS php-runtime
COPY --from=busybox:1.37.0-musl /bin/busybox /usr/local/bin/busybox
RUN ln -s /usr/local/bin/busybox /usr/local/bin/unzip \
    && sed -i "s|http://deb.debian.org|https://deb.debian.org|g" /etc/apt/sources.list.d/debian.sources \
    && apt-get -o Acquire::https::Timeout=15 -o Acquire::Retries=2 update \
    && apt-get -o Acquire::https::Timeout=15 -o Acquire::Retries=2 install -y --no-install-recommends \
        libjpeg62-turbo libpng16-16 libwebp7 libpq5 libzip4 \
        libjpeg62-turbo-dev libpng-dev libwebp-dev libpq-dev libzip-dev \
    && docker-php-ext-configure gd --with-jpeg --with-webp \
    && docker-php-ext-install -j2 pdo_mysql pdo_pgsql pcntl gd zip \
    && apt-get purge -y --auto-remove libjpeg62-turbo-dev libpng-dev libwebp-dev libpq-dev libzip-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /var/www/starter/api

FROM php-runtime AS php
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

FROM php-runtime AS api
ARG RELEASE_REVISION
LABEL org.opencontainers.image.revision="$RELEASE_REVISION" \
      io.starter-kit.component="api"
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY --chmod=0644 docker/php/production.ini /usr/local/etc/php/conf.d/portal-production.ini
COPY --chmod=0644 docker/php/production-fpm.conf /usr/local/etc/php-fpm.d/zz-portal.conf
COPY api/composer.json api/composer.lock ./
RUN --mount=type=bind,from=composer:2,source=/usr/bin/composer,target=/usr/bin/composer \
    composer install --no-dev --prefer-dist --no-interaction --no-scripts --no-autoloader
COPY api/ ./
# Checkout source may have owner-only modes after local edits; keep code
# root-owned and grant the runtime process read/traverse access only.
RUN --mount=type=bind,from=composer:2,source=/usr/bin/composer,target=/usr/bin/composer \
    chmod -R a+rX app artisan bootstrap composer.json config database lang public routes \
    && composer dump-autoload --no-dev --classmap-authoritative --no-interaction \
    && mkdir -p storage/app/private storage/app/public storage/framework/cache/data \
        storage/framework/sessions storage/framework/views storage/logs \
    && chown -R www-data:www-data storage bootstrap/cache
USER www-data

FROM nginx:stable-alpine AS web
ARG RELEASE_REVISION
LABEL org.opencontainers.image.revision="$RELEASE_REVISION" \
      io.starter-kit.component="web"
ENV PORTAL_REALTIME_ORIGIN="" PORTAL_REALTIME_PUBLIC_KEY="" NGINX_ENVSUBST_OUTPUT_DIR=/tmp NGINX_ENVSUBST_FILTER="^PORTAL_REALTIME_"
COPY --chmod=0755 docker/nginx/15-validate-realtime.sh docker/nginx/16-configure-ingress.sh /docker-entrypoint.d/
COPY --chmod=0644 docker/nginx/realtime.conf.template /etc/nginx/templates/realtime.conf.template
COPY --chmod=0644 docker/nginx/realtime-routes.conf /etc/nginx/realtime-routes.conf
COPY --chmod=0644 docker/nginx/portal-routes.conf /etc/nginx/portal-routes.conf
COPY --chmod=0644 docker/nginx/portal-document-headers.conf /etc/nginx/portal-document-headers.conf
COPY --chmod=0644 docker/nginx/site.conf /etc/nginx/conf.d/default.conf
RUN chmod -R a+rX /etc/nginx /docker-entrypoint.d \
    && sed -i -e '/^user /d' -e 's@^pid .*;@pid /tmp/nginx.pid;@' \
        -e '/include \/etc\/nginx\/conf.d/i\    include /tmp/starter-ingress.conf;\n    include /tmp/realtime.conf;\n    client_body_temp_path /tmp/client_body;\n    proxy_temp_path /tmp/proxy;\n    fastcgi_temp_path /tmp/fastcgi;\n    uwsgi_temp_path /tmp/uwsgi;\n    scgi_temp_path /tmp/scgi;' /etc/nginx/nginx.conf \
    && sed -i '/fastcgi_pass/i\    fastcgi_param HTTPS $portal_https;' /etc/nginx/portal-routes.conf \
    && sed -i 's@/var/log/nginx/error.log@/var/log/portal/error.log@' /etc/nginx/nginx.conf \
    && sed -i 's@/var/log/nginx/access.log@/var/log/portal/access.log@' /etc/nginx/portal-routes.conf \
    && sed -i 's/127\.0\.0\.1:9000/api:9000/' /etc/nginx/portal-routes.conf
COPY --from=frontend /workspace/web/dist /var/www/starter/api/public/portal-assets
