# The import service

**The Dockerfile has never been built whole, and nothing here has run under Podman or Docker.** What has been tried, on an aarch64 machine:

- Every step but `apt-get` was built with Buildah. That machine's network blocks `apt-get`, so the build borrowed a `curl`, and took `libatomic1` from the Node image.
- That image's start command, run as the image's user with only `/work`, `/tmp`, and its home writable, imported two PDFs. The machine can't give a file to another user, so whether the build leaves `/work` to the image's user is untested.
- For x86_64, the engine read a PDF and Node started, both under an emulator.
- `compose.yaml` was only checked for errors.

A small HTTP service that turns a PDF or a picture of printed sheet music into MusicXML with [Audiveris](https://github.com/Audiveris/audiveris). The app calls it through `packages/omr-client`, whose `contract.ts` holds what it answers, and `packages/omr-file` reads Audiveris's project files for both.

Most people don't need it: the scripts in `tools/pdf-to-score` turn a PDF into a score on any computer, with no service. The service is for importing without a terminal, from any device on a home network.

## Run it on a home PC

It needs Podman with a compose provider, or Docker, on an x86_64 or aarch64 PC, and Node 26 and pnpm to build the web app. From the repo's root:

```sh
pnpm install --frozen-lockfile
pnpm --filter @gakufu/web build
echo "OMR_TOKEN=$(openssl rand -hex 32)" > services/omr/.env
chmod 600 services/omr/.env
podman compose -f services/omr/compose.yaml up --build -d
```

With Docker, the last line starts with `docker` instead. Git and the image build both ignore `services/omr/.env`; the token in it is the one to give the app.

Then `curl http://localhost:8717/health` answers with the engine's version, and the app is at `http://<the PC's name>:8717`.

The container may use 5 GB of memory, of which the engine may take 4. On a Mac, the Podman machine must have that much: `podman machine set --memory 6144`, while it is stopped.

One import runs at a time, and one that takes longer than 30 minutes is stopped.

### On NixOS

This module has been evaluated, but never run. It runs the image as a system service, so root's Podman has to hold the image. Build the web app and write the token's file as above, then, from the repo's root:

```sh
sudo podman build -f services/omr/Dockerfile -t gakufu-omr .
cp services/omr/.env ~/.gakufu-omr.env
```

Add this beside the other containers, with the server's own address on the home network in place of `192.168.1.10`, and the paths of the token's file and of this repo in place of those under `/home/you`:

```nix
{ pkgs, lib, config, ... }:
{
  imports = [
    ./podman.nix
  ];
  virtualisation.oci-containers.containers."gakufu-omr" = {
    image = "localhost/gakufu-omr:latest";
    pull = "never";
    # In quotes, so that Nix never copies the token into its store.
    environmentFiles = [
      "/home/you/.gakufu-omr.env"
    ];
    environment = {
      "OMR_WEB_ROOT" = "/web";
    };
    volumes = [
      "/home/you/gakufu/apps/web/dist:/web:ro"
    ];
    # The NixOS firewall doesn't filter what Podman forwards to a container, so
    # the address is what keeps this port on the home network.
    ports = [
      "192.168.1.10:8717:8717/tcp"
    ];
    log-driver = "journald";
    extraOptions = [
      "--memory=5g"
    ];
  };
}
```

After a new build of the image, `sudo systemctl restart podman-gakufu-omr` starts it.

## Point the app at it

The app asks for the service's address and the token under "Import PDF": unfold "Another way", then "Use an import service instead". Open the app from the service itself, at `http://<the PC's name>:8717`, and the address is that same one. A browser won't let an app opened over HTTPS call a service over plain HTTP, so an app served from elsewhere needs the service behind HTTPS, and its own origin in `OMR_ALLOWED_ORIGIN`.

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
