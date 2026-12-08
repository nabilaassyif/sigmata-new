FROM node:24-alpine AS build
WORKDIR /app/apps/pwa
COPY apps/pwa/package.json apps/pwa/package-lock.json ./
RUN npm ci
COPY apps/pwa/ ./
COPY packages/api-contract/ /app/packages/api-contract/
RUN npm run build:prodbe

FROM nginx:1.29-alpine
COPY apps/web/nginx-main.conf /etc/nginx/conf.d/00-websocket-map.conf
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/pwa/dist /usr/share/nginx/html
EXPOSE 8080
