# The place

**Nothing here has been deployed to Cloudflare, and the Dockerfile has never been built.** What has run, on an aarch64 Linux machine: the Node program, and the Worker in Cloudflare's own local runtime (`wrangler dev`) over a local D1 database made by the migrations. The tests prove the same things of both.

A place is where a person's scores are kept beyond their browser, so that they are on all their devices and come back after a browser is cleared. It is a small HTTP server. The app asks one for nothing until a person names it in Options.

A place cannot read what it holds: a score is sealed in the browser before it is sent. It knows a person only as the key that signs their requests. There is no sign-up, no email, no password, and no session.

The same code runs two ways: as a Cloudflare Worker over a D1 database, which needs no machine, and as one Node program with a SQLite file. `src/place.ts` is all of it; `src/worker.ts` and `src/server.ts` each hand it a database. `packages/place` holds the protocol and the app's side of it.

## What it answers

| Request | Signed | What it does |
|---|---|---|
| `GET /v1/place` | no | The version of the protocol it speaks, the address it takes itself to be at, and its name. |
| `PUT /v1/library` | yes | Makes the key known to the place, as its first write does too. `403` where the place takes no more keys. |
| `GET /v1/library?since=<n>` | yes | What changed after change number n: each score's id and revision, and whether it was deleted, 500 at most; the number of the key's last change; the id of the store; and whether the place knows the key. |
| `GET /v1/library/<id>` | yes | The sealed score, with its revision as `ETag`. `410` for a deleted one, with the sealed word that it was. `?rev=<n>` gives what it held before one of its last ten writes. |
| `PUT /v1/library/<id>` | yes | Stores a sealed score: `If-None-Match: *` for a new one, `If-Match: "<rev>"` in the place of that revision. `412` when the score is at another. |
| `DELETE /v1/library/<id>` | yes | The same, for the sealed word that the score was deleted, of 128 bytes at most. What it held before is then dropped. |
| `PUT /v1/keys/<name>` | yes | Stores the person's secret wrapped by a passkey, under a hash of the passkey's id. Only the key that stored it replaces it. |
| `GET /v1/keys/<name>` | no | The wrapped secret, which opens only with the passkey. |

A signed request has `Authorization: Gakufu <public key>.<seconds>.<signature>`. The signature is the key's own, Ed25519, over seven lines joined by a line feed:

1. `gakufu-1`: the protocol and its version.
2. The place's address, as its description states it: `https://place.example.org`.
3. The method.
4. The path, with its query.
5. The seconds of the signer's clock.
6. The condition the write is made on: the revision of `If-Match` without its quotes, `*` for `If-None-Match: *`, and an empty line for a request with neither.
7. The SHA-256 of the body, in hex.

A place checks them against the request as it arrived and against its own address, and takes a signature for five minutes either side of its own clock. So a request made for one place is refused by another, and a write is taken once: it is taken only while the score is at the revision it names, which the write itself ends. A read, and a passkey's wrapped secret, can be asked again within the five minutes, which gives out or stores only what was there. `signedLines` in `packages/place/src/signing.ts` builds the lines for both sides.

The protocol's version is `protocol` in the description and in every refusal, and the app uses no place that speaks another. A refusal is JSON: `error`, for a log; `protocol`; `reason`, where the app says it in its own words (`clock`, `noNewKeys`, `blocked`); and `rev`, the revision a score is at when a write named another.

A key is known once it is made known, or from its first write. One key may have twice as many scores as `PLACE_MOST_SCORES` when the deleted ones are counted: a deleted score's entry is kept for good.

## Settings

Environment variables for the Node program, and `[vars]` in `wrangler.toml` for the Worker.

| Name | Default | |
|---|---|---|
| `PLACE_ADDRESS` | the address a request arrives with | The address people reach the place at, as `https://place.example.org`. Needed behind a proxy: every request is signed for the place's address. |
| `PLACE_NAME` | A Gakufu place | What the app shows before a person takes the place as theirs. |
| `PLACE_MOST_KEYS` | 1 | How many keys it keeps scores for: one a person, the same on all their devices. A key costs nothing to make, so this is what bounds the room a stranger can take. |
| `PLACE_MOST_SCORES` | 2000 | Scores of one key that are not deleted. |
| `PLACE_SCORE_BYTES` | 524288 | The bytes of one sealed score. A long score is under 20,000. |
| `PLACE_KEY_BYTES` | 20971520 | The bytes of everything of one key's: its scores, and what each held before its last ten writes. |
| `PLACE_DB` | | Node only, and needed: the SQLite file. |
| `PLACE_PORT` | 8718 | Node only. |

D1's free 500 MB has room for 25 keys of 20 MB.

## Run it on Cloudflare

It needs a Cloudflare account, which is free, and this repo with `pnpm install` done. From `services/place`:

1. `pnpm exec wrangler login` opens a browser to sign in.
2. `pnpm exec wrangler d1 create gakufu-place` makes the database and prints its `database_id`. Put that id in `wrangler.toml`, in the place of the zeros. It is a name, not a secret.
3. `pnpm exec wrangler d1 migrations apply gakufu-place --remote` makes the tables.
4. `pnpm exec wrangler deploy` uploads the Worker and prints its address, `https://gakufu-place.<your account's name>.workers.dev`.

That address is the place: type it in the app, under Options, right away, since the place is the first person's who takes it. A later version is steps 3 and 4 again.

A page in view asks the place once a minute, and when its window gets the focus or a score is opened. Asking is one request while nothing has changed, and now and then one more, by which the browser checks that it may ask. So a device in view for eight hours costs about 500 requests, and one in view day and night about 1,500. A change costs each device a few more. A hidden page asks nothing.

On the free plan nothing is billed. Past a day's limits (100,000 requests, 100,000 rows written) requests fail until midnight UTC, and the app waits and tries again.

## Run it on a home machine

It needs Podman with a compose provider, or Docker. From the repo's root:

```sh
podman compose -f services/place/compose.yaml up --build -d
```

The place then listens on port 8718, with its scores in the volume `place`. Without a container, `PLACE_DB=place.sqlite pnpm --filter @gakufu/place-service start` runs the same program under Node 26.

**A browser reaches a place only over HTTPS**, unless the app and the place are on the same computer: a page served over HTTPS may not ask an `http://` address. So the port needs a reverse proxy or a tunnel with a certificate in front of it, the app is given that `https://` address, and the place is told it as `PLACE_ADDRESS`.

## Let another person in

A place takes one person, on all their devices, and says "The place takes no one new." to the next. Your own next device brings your scores back with the passkey or the 24 words, which is the same key. "Keep my scores here" makes a new one, which counts as another person.

For each further person, raise `PLACE_MOST_KEYS` by one: under `[vars]` in `wrangler.toml`, then `pnpm exec wrangler deploy`; or in `compose.yaml`, then the `podman compose` line above again. Give them the address, and have them take the place soon: until they do, whoever finds the address can. Lowering the number again puts no one out.

If a stranger was first and you are not in yet, run the statement `DELETE FROM owners` as the next part says, and take the place.

## Looking after it

The tables are in `migrations`. A key is a row of `owners`, and its scores are rows of `library`.

- Who uses it, and how much: `SELECT owner, COUNT(*), SUM(LENGTH(body)) FROM library GROUP BY owner`.
- To stop a key: `UPDATE owners SET blocked = 1 WHERE key = '<key>'`. Its requests are then refused, and its rows stay until they are deleted.
- A store has an id, made with its tables: the one row of `store`. A device that meets another id, or fewer changes than it had seen, sends every score again, and a score that differs there becomes a second copy. So a database made again needs nothing done.
- On Cloudflare a statement is run with `pnpm exec wrangler d1 execute gakufu-place --remote --command "<statement>"`. At home it is run on the SQLite file, which is also all there is to back up.

## Putting a backup back

A device takes a store with the id it remembers for the one it synced with, and passes over every score that stands at the revision it remembers. A backup is an earlier state under that same id, so it is put back only by the step below, which gives the store a new id: without one, an edit made since on one device could replace another device's with no second copy.

At home, with the place stopped and its old file moved away, from `services/place`:

```sh
PLACE_DB=place.sqlite pnpm restore backup.sqlite
```

On Cloudflare, to the state D1 had at a time, as one line:

```sh
pnpm exec wrangler d1 time-travel restore gakufu-place --timestamp=<time> && pnpm exec wrangler d1 execute gakufu-place --remote --command "UPDATE store SET id = lower(hex(randomblob(16)))"
```

The same holds for a database whose rows were deleted by hand: the second half of that line, or the same statement on the SQLite file, tells the devices. After either, each device sends every score again, a score that differs from the backup's becomes a second copy, and a score deleted since the backup is in the library again.

Nobody can give a person their scores back without their passkey or their 24 words: the place has no key to them.

## Tests

`pnpm test` runs `test/place.test.ts` against both: the Node program with a database in memory, and the Worker started by `wrangler dev` with the tables made by `wrangler d1 migrations apply --local`. `apps/web/test/place.test.ts` proves the rules of syncing against the Node program.
