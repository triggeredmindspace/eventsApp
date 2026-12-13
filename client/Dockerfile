# syntax=docker/dockerfile:1

# Base image is pinned by digest for reproducible builds; Dependabot opens a
# PR when a newer patch is published.

# ---- Install production dependencies only ----
FROM node:24.24.0-alpine3.25@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# ---- Minimal runtime image ----
FROM node:24.24.0-alpine3.25@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4
ENV NODE_ENV=production
WORKDIR /app

# The app never runs a package manager, so remove them to shrink the attack
# surface and stop scanners flagging their bundled dependencies.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*

# Files stay owned by root, so the app (running as "node") cannot modify them.
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY views ./views
COPY public ./public

USER node
EXPOSE 8080
CMD ["node", "src/index.js"]
