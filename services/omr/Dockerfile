# The import service with the Audiveris engine, for x86_64 and aarch64. Built
# from the repo's root, because the service uses other packages of the repo.

FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS service
WORKDIR /app
RUN npm install --global pnpm@12.9.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core packages/core
COPY packages/omr-client packages/omr-client
COPY packages/omr-file packages/omr-file
COPY services/omr/package.json services/omr/audiveris.sh services/omr/
COPY services/omr/src services/omr/src
RUN pnpm install --frozen-lockfile --prod --filter "@gakufu/omr-service..."

FROM eclipse-temurin:25.0.5.1_2-jre-noble@sha256:e1f573688f5faf6da5726c0edc3a52bfd8b160f512532ba3aa5a37a79d5c9ffb
# Audiveris reads fonts through fontconfig and crashes without one, and its
# text recognition needs the C++ library. Its package declares neither. The
# Node copied in below needs libatomic1, as its own image installs it.
# TODO: This step has never run; the README says what has.
RUN apt-get update \
 && apt-get install --yes --no-install-recommends \
      ca-certificates curl fontconfig fonts-dejavu-core libatomic1 libstdc++6 \
 && rm -rf /var/lib/apt/lists/*
# Audiveris has no package for aarch64, but the jars in this one hold the
# native libraries for both. Only the jars are kept: the package's own Java and
# launcher are for x86_64, so the image's Java starts them instead.
RUN curl -fsSL -o /tmp/audiveris.deb \
      "https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-ubuntu24.04-x86_64.deb" \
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
