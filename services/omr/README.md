# The import service

**The Dockerfile has never been built.** There was no container runtime where it was written, so its steps were only tried one by one outside a container. The service itself ran there against the real Audiveris 5.11.0.

A small HTTP service that turns a PDF or a picture of printed sheet music into MusicXML with [Audiveris](https://github.com/Audiveris/audiveris). The app calls it through `packages/omr-client`, whose `contract.ts` holds what it answers.

## Run it on a home PC

From the repo's root, on an x86_64 PC with Docker:

```sh
docker build -f services/omr/Dockerfile -t gakufu-omr .
pnpm --filter @gakufu/web build
docker run -d --name gakufu-omr --restart unless-stopped \
  -p 8717:8717 \
  -e OMR_TOKEN="$(cat omr-token.txt)" \
  -e OMR_WEB_ROOT=/web -v "$PWD/apps/web/dist:/web:ro" \
  gakufu-omr
```

`omr-token.txt` stands for wherever you keep a long random text of your own, such as `openssl rand -hex 32` prints. Keep it out of the repo.

Give the container about 5 GB of memory: the engine may take 4.

One import runs at a time, and one that takes longer than 30 minutes is stopped.

## Point the app at it

The app needs the service's address and the token. Open the app from the service itself, at `http://<the PC's name>:8717`, and the address is that same one. A browser won't let an app opened over HTTPS call a service over plain HTTP, so an app served from elsewhere needs the service behind HTTPS, and its own origin in `OMR_ALLOWED_ORIGIN`.

The token travels as it is over plain HTTP. Keep the service on the home network or a private VPN.

## Settings

| Variable | What it is | Default |
|---|---|---|
| `OMR_TOKEN` | The token every call but `/health` must send | required |
| `OMR_ENGINE` | The path of the command that runs Audiveris | required; set in the image |
| `OMR_WORK_DIR` | The folder for job files; its `job-` folders are deleted at start | required; set in the image |
| `OMR_PORT` | The port | 8717 |
| `OMR_KEEP_MINUTES` | How long after it finishes a job is deleted | 60 |
| `OMR_MAX_UPLOAD_MB` | The largest file taken | 50 |
| `OMR_ALLOWED_ORIGIN` | The one other origin whose pages may call the service | none |
| `OMR_WEB_ROOT` | A folder of static files to serve at `/`: the built web app | none |

## Run it without a container

Set the three required settings and run `node services/omr/src/main.ts`. Audiveris itself needs fontconfig with a font, `libgtk-3` or `GDK_SCALE=1`, and in `TESSDATA_PREFIX` a folder with `eng.traineddata` from [tessdata 4.1.0](https://github.com/tesseract-ocr/tessdata/tree/4.1.0); without that file it reads no lyrics or titles, and says so only in its log.

`OMR_ENGINE=<path> pnpm test` also runs the test that needs the real engine.
