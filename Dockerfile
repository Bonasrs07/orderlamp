FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# One image, two services: the start command says which one.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev && mkdir /data && chown node /data
COPY --from=build /app/dist ./dist
COPY database/pos ./database/pos
COPY seed/manual ./seed/manual
USER node
CMD ["node", "dist/node/pos.mjs"]
