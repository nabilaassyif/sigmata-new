FROM node:24-alpine AS build
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci
COPY apps/web/ ./
COPY packages/api-contract/ /app/packages/api-contract/
RUN npm run build

FROM nginx:1.29-alpine AS runtime
COPY apps/web/nginx-main.conf /etc/nginx/conf.d/00-websocket-map.conf
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
