# The Haq web app: the page plus the api/ functions, served by Node.
FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY package.json ./
COPY api ./api
COPY lib ./lib
COPY public ./public
COPY scripts/dev-server.mjs ./scripts/dev-server.mjs

USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=4s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "scripts/dev-server.mjs"]
