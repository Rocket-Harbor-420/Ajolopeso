FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY scripts/ajop-node.mjs ./scripts/ajop-node.mjs
RUN mkdir -p /state && chown node:node /state
ENV AJOP_NODE_HOST=0.0.0.0 AJOP_NODE_PORT=8787 AJOP_NODE_CONFIG=/config/config.json AJOP_NODE_STATE_DIR=/state
USER node
CMD ["node", "scripts/ajop-node.mjs"]
