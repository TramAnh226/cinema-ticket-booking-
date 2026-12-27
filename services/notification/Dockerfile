FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY services/notification/package.json ./services/notification/

RUN npm ci --workspace=@cinema/shared --workspace=@cinema/notification --omit=dev || npm install --workspace=@cinema/shared --workspace=@cinema/notification --omit=dev

COPY --chown=node:node packages/shared ./packages/shared
COPY --chown=node:node services/notification ./services/notification
RUN chown -R node:node /app

USER node
ENV NODE_ENV=production
EXPOSE 4002
CMD ["node", "services/notification/src/server.js"]
