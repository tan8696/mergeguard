FROM node:24-bookworm-slim
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && ./node_modules/.bin/playwright install --with-deps --only-shell chromium
COPY --chown=node:node . .
RUN chown node:node /app
USER node
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["bash", "deploy/start.sh"]
