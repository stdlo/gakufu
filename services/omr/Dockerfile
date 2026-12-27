# The import service with the Audiveris engine, for an x86_64 PC. Built from
# the repo's root, because the service uses other packages of the repo.
#
# TODO: This has never been built or run. Its steps were tried one by one
# outside a container, on aarch64.

FROM node:26-slim AS service
WORKDIR /app
RUN npm install --global pnpm@12.9.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core packages/core
COPY packages/omr-client packages/omr-client
COPY services/omr services/omr
RUN pnpm install --frozen-lockfile --prod --filter "@gakufu/omr-service..."

FROM eclipse-temurin:25-jre-noble
ARG AUDIVERIS=5.11.0
# Audiveris reads fonts through fontconfig and crashes without one, and its
# text recognition needs the C++ library. Its package declares neither. The
# Node copied in below needs libatomic1, as its own image installs it.
RUN apt-get update \
 && apt-get install --yes --no-install-recommends \
      ca-certificates curl fontconfig fonts-dejavu-core libatomic1 libstdc++6 \
 && rm -rf /var/lib/apt/lists/*
# Only the jars are taken from the package: the image has its own Java.
RUN curl -fsSL -o /tmp/audiveris.deb \
      "https://github.com/Audiveris/audiveris/releases/download/${AUDIVERIS}/Audiveris-${AUDIVERIS}-ubuntu24.04-x86_64.deb" \
 && echo "f20113aaa33b3149ec8d6a09b2a7963360e65fafd92d69389987a85bbc3ec7a3  /tmp/audiveris.deb" | sha256sum --check - \
 && dpkg-deb -x /tmp/audiveris.deb / \
 && rm -r /tmp/audiveris.deb /opt/audiveris/lib/runtime /opt/audiveris/bin
# Audiveris needs the language files of this version, not newer ones.
RUN mkdir /opt/tessdata \
 && curl -fsSL -o /opt/tessdata/eng.traineddata \
      https://github.com/tesseract-ocr/tessdata/raw/4.1.0/eng.traineddata \
 && echo "daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047  /opt/tessdata/eng.traineddata" | sha256sum --check -

COPY --from=service /usr/local/bin/node /usr/local/bin/node
COPY --from=service /app /app
RUN useradd --create-home gakufu && install --directory --owner=gakufu /work
USER gakufu
# With GDK_SCALE set, Audiveris doesn't load GTK to ask for the screen's
# scale, so the image needs no GTK.
ENV GDK_SCALE=1 \
    TESSDATA_PREFIX=/opt/tessdata \
    OMR_ENGINE=/app/services/omr/audiveris.sh \
    OMR_WORK_DIR=/work
EXPOSE 8717
CMD ["node", "/app/services/omr/src/main.ts"]
