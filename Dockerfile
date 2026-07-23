#FROM ghcr.io/puppeteer/puppeteer:22.15.0
FROM ghcr.io/puppeteer/puppeteer:latest

WORKDIR /usr/src/app

# Puppeteer-Image laeuft bereits als non-root 'pptruser' und bringt Chromium mit
COPY --chown=pptruser:pptruser package.json ./
RUN npm install --omit=dev

COPY --chown=pptruser:pptruser server.js ./
COPY --chown=pptruser:pptruser public ./public

ENV PORT=3000
ENV DATA_DIR=/usr/src/app/data
ENV CACHE_TTL_MINUTES=60
ENV MAX_CONCURRENT=2

EXPOSE 3000

CMD ["node", "server.js"]
