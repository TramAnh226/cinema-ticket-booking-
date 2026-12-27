FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY services/api/package.json ./services/api/

RUN npm ci --workspace=@cinema/shared --workspace=@cinema/api --omit=dev || npm install --workspace=@cinema/shared --workspace=@cinema/api --omit=dev

COPY --chown=node:node packages/shared ./packages/shared
COPY --chown=node:node services/api ./services/api
RUN chown -R node:node /app

USER node
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "services/api/src/server.js"]
