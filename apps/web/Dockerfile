FROM node:22-alpine AS builder
WORKDIR /app

ARG VITE_API_BASE_URL=http://localhost:4000/api/v1
ARG VITE_PAYMENT_ORIGIN=http://localhost:4001
ARG VITE_APP_NAME="Cinema Ticket Booking"
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_PAYMENT_ORIGIN=$VITE_PAYMENT_ORIGIN
ENV VITE_APP_NAME=$VITE_APP_NAME

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/web/package.json ./apps/web/

RUN npm ci --workspace=@cinema/shared --workspace=@cinema/web || npm install --workspace=@cinema/shared --workspace=@cinema/web

COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

RUN npm run build --workspace=@cinema/web

FROM nginx:1.27-alpine
COPY --chown=nginx:nginx apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder --chown=nginx:nginx /app/apps/web/dist /usr/share/nginx/html
RUN sed -i 's|/var/run/nginx.pid|/tmp/nginx.pid|; s|/run/nginx.pid|/tmp/nginx.pid|; /^user /d' /etc/nginx/nginx.conf \
  && chown -R nginx:nginx /var/cache/nginx /var/log/nginx /etc/nginx/conf.d
USER nginx
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
