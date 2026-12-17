FROM node:24-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.29.2 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages ./packages
COPY apps/server ./apps/server
RUN pnpm install --frozen-lockfile --filter @drama/server... --ignore-scripts
RUN pnpm --filter @drama/contracts build
RUN pnpm --filter @drama/server build

FROM node:24-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 ROLE=api
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
RUN groupadd -r drama && useradd -r -g drama drama
COPY --from=build --chown=drama:drama /app /app
USER drama
EXPOSE 3000
CMD ["node","apps/server/dist/main.js"]
