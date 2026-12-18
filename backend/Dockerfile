# TalentLens backend (Express API + BullMQ worker). The same image runs both:
#   API:     node src/server.js   (default)
#   worker:  node src/worker.js
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install packages first (cached until package.json / package-lock.json change).
# --omit=dev: leave out test-only packages.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY scripts ./scripts

# Videos are stored here (a Docker volume is mounted on it). Owned by the
# non-root "node" user that comes with the image.
RUN mkdir -p storage && chown node:node storage
USER node

EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -qO- http://127.0.0.1:5000/api/health > /dev/null || exit 1

CMD ["node", "src/server.js"]
