FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY services/payment/package.json ./services/payment/

RUN npm ci --workspace=@cinema/shared --workspace=@cinema/payment --omit=dev || npm install --workspace=@cinema/shared --workspace=@cinema/payment --omit=dev

COPY packages/shared ./packages/shared
COPY services/payment ./services/payment

ENV NODE_ENV=production
EXPOSE 4001
CMD ["node", "services/payment/src/server.js"]
