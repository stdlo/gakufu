# The place as a Node program with its scores in one SQLite file and
# people's files in a folder beside it. Built from the repo's root, because the place uses another package of the repo.
# TODO: This file has never been built; the README says what has run.

FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
WORKDIR /app
RUN npm install --global pnpm@12.9.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# The place's package names the core and the songs among what it needs, and
# the songs name the theory, so their lists of packages are there to install
# from. None of their code is run.
COPY packages/core/package.json packages/core/
COPY packages/song/package.json packages/song/
COPY packages/theory/package.json packages/theory/
COPY packages/place packages/place
COPY services/place/package.json services/place/
COPY services/place/src services/place/src
COPY services/place/migrations services/place/migrations
RUN pnpm install --frozen-lockfile --prod --filter "@gakufu/place-service..."
RUN install --directory --owner=node /data
USER node
ENV PLACE_DB=/data/place.sqlite PLACE_FILES=/data/files
VOLUME /data
EXPOSE 8718
CMD ["node", "/app/services/place/src/main.ts"]
