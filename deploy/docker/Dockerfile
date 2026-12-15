FROM node:26.15.0-bookworm-slim AS node
WORKDIR /workspace/web

FROM node AS frontend
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM php:8.4-fpm-bookworm AS php
RUN apt-get update && apt-get install -y --no-install-recommends libonig-dev unzip \
    && docker-php-ext-install -j2 mbstring pdo_mysql opcache \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /var/www/starter/api

FROM php AS api
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && printf "expose_php=Off\n" > "$PHP_INI_DIR/conf.d/portal-production.ini"
COPY api/composer.json api/composer.lock ./
RUN composer install --no-dev --prefer-dist --no-interaction --no-scripts --no-autoloader
COPY api/ ./
RUN composer dump-autoload --no-dev --classmap-authoritative --no-interaction \
    && chown -R www-data:www-data storage bootstrap/cache
USER www-data

FROM nginx:stable-alpine AS web
COPY deploy/nginx/portal.conf /etc/nginx/portal-routes.conf
COPY deploy/docker/site.conf /etc/nginx/conf.d/default.conf
RUN sed -i '/fastcgi_pass/i\    fastcgi_param HTTPS $portal_https;' /etc/nginx/portal-routes.conf \
    && sed -i 's/127\.0\.0\.1:9000/api:9000/' /etc/nginx/portal-routes.conf
COPY --from=frontend /workspace/web/dist /var/www/starter/api/public/portal-assets
