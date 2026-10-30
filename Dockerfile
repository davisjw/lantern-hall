FROM node:22-bookworm-slim

WORKDIR /opt/lantern-hall

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "scripts/with-app-env.mjs", "./node_modules/.bin/vite", "preview", "--host", "0.0.0.0", "--port", "8080", "--strictPort"]
