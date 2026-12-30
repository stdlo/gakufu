# The sync server

What syncing in Gakufu goes through: a person's scores are kept here beyond their browser, so that they are on all their devices and come back after a browser is cleared. It is a small HTTP server, which the code and its settings call a place.

It cannot read what it holds: a score is sealed in the browser before it is sent. It knows a person only as the key that signs their requests. There is no email, no password, and no session, and a new person is let in by an invite code.

The same code runs two ways: as a Cloudflare Worker over a D1 database, which needs no machine, and as one Node program with a SQLite file. `src/place.ts` is all of it; `src/worker.ts` and `src/server.ts` each hand it a database. `packages/place` holds the protocol and the app's side of it.

What has run: the Worker on Cloudflare and in its own local runtime, `wrangler dev`, and the Node program. The tests prove the same things of the Node program and the local Worker. The Dockerfile has never been built.

## What it answers

| Request | Signed | What it does |
|---|---|---|
| `GET /v1/place` | no | The version of the protocol it speaks, and the address it takes itself to be at. |
| `POST /v1/invite` | no | Whether the invite code in the body would let someone in, without using it. `403` where it would not. |
| `PUT /v1/library` | yes | Makes the key known, by the invite code in the body, which then lets nobody else in. A key that is known needs no code. `403` where it is not let in. |
| `GET /v1/library?since=<n>` | yes | What changed after change number n: each score's id and revision, and whether it was deleted, 500 at most; the number of the key's last change; the id of the store; and whether the server knows the key. |
| `GET /v1/library/<id>` | yes | The sealed score, with its revision as `ETag`. `410` for a deleted one, with the sealed word that it was. `?rev=<n>` gives what it held before one of its last ten writes. |
| `PUT /v1/handover/<name>` | yes | Leaves the key's sealed secret, of 128 bytes at most, for a new device to take under that name within five minutes, in the place of what the key left before. |
| `POST /v1/handover/<name>` | no | Gives out what was left under that name, once. `404` for none: it never was, was taken, or its time is up. |
| `GET /v1/handover/<name>` | yes | Whether a device has taken what the key left under that name. |
| `PUT /v1/library/<id>` | yes | Stores a sealed score: `If-None-Match: *` for a new one, `If-Match: "<rev>"` in the place of that revision. `412` when the score is at another. |
| `DELETE /v1/library/<id>` | yes | The same, for the sealed word that the score was deleted, of 128 bytes at most. What it held before is then dropped. |

A signed request has `Authorization: Gakufu <public key>.<seconds>.<signature>`. The signature is the key's own, Ed25519, over seven lines joined by a line feed:

1. `gakufu-1`: the protocol and its version.
2. The server's address, as its description states it: `https://place.example.org`.
3. The method.
4. The path, with its query.
5. The seconds of the signer's clock.
6. The condition the write is made on: the revision of `If-Match` without its quotes, `*` for `If-None-Match: *`, and an empty line for a request with neither.
7. The SHA-256 of the body, in hex.

The server checks them against the request as it arrived and against its own address, and takes a signature for five minutes either side of its own clock. So a request made for one server is refused by another, and a write is taken once: it is taken only while the score is at the revision it names, which the write itself ends. A read can be asked again within the five minutes, which gives out only what is there. `signedLines` in `packages/place/src/signing.ts` builds the lines for both sides.

The protocol's version is `protocol` in the description and in every refusal, and the app uses no server that speaks another. A refusal is JSON: `error`, for a log; `protocol`; `reason`, where the app says it in its own words (`clock`, `noNewKeys`, `blocked`, `wrongInvite`, `usedInvite`, `tooManyTries`, `noHandover`); and `rev`, the revision a score is at when a write named another.

A key that is not known is refused every write. One key may have twice as many scores as `PLACE_MOST_SCORES` when the deleted ones are counted: a deleted score's entry is kept for good.

## Adding a device

A new device is given the person's secret by one that has it, through the server, which can't read it on the way. The device that has it makes a code of 60 random bits and shows it as letters and as a picture. From the code it makes a name and a key, by 600,000 rounds of PBKDF2 and then HKDF, seals the secret with the key, and leaves it under the name. The new device makes the same two from the code and takes what is there. `packages/place/src/handover.ts` is both sides.

- The server is told the name and never the code. The name can't be worked back to the code, but by trying codes.
- What was left is given out once, for five minutes. It is gone from its row as soon as it is taken, and the row itself with the next request about any handover after its time.
- A backup, or a server that keeps what it should not, still has the sealed secret. To open it is to try the codes one by one: at a hundred thousand a second, half of them take over 180,000 years.
- Tries at the server are not counted: with a few names there at a time among so many, a guess never meets one.
- A key has one handover at most, so they take no room.

## Settings

Environment variables for the Node program, and `[vars]` in `wrangler.toml` for the Worker.

| Name | Default | |
|---|---|---|
| `PLACE_ADDRESS` | the address a request arrives with | The address people reach the server at, as `https://place.example.org`. Needed behind a proxy: every request is signed for it. |
| `PLACE_BEHIND_PROXY` | no | Node only. `yes` where every request comes through one proxy that adds the sender's address at the end of `X-Forwarded-For`. Anyone can write that header, so say it only where the port can't be reached past the proxy. |
| `PLACE_MOST_SCORES` | 2000 | Scores of one key that are not deleted. |
| `PLACE_SCORE_BYTES` | 524288 | The bytes of one sealed score. A long score is under 20,000. |
| `PLACE_KEY_BYTES` | 20971520 | The bytes of everything of one key's: its scores, and what each held before its last ten writes. |
| `PLACE_DB` | | Node only, and needed: the SQLite file. |
| `PLACE_PORT` | 8718 | Node only. |

D1's free 500 MB has room for 25 people of 20 MB each, so give out no more codes than that.

## Run it on Cloudflare

It needs a Cloudflare account, which is free, and this repo with `pnpm install` done. From `services/place`:

1. `pnpm exec wrangler login` opens a browser to sign in.
2. `pnpm exec wrangler d1 create gakufu-place` makes the database and prints its `database_id`. Put that id in `wrangler.toml`, in the place of the zeros. It is a name, not a secret.
3. `pnpm exec wrangler d1 migrations apply gakufu-place --remote` makes the tables.
4. `pnpm exec wrangler deploy` uploads the Worker and prints its address, `https://gakufu-place.<your account's name>.workers.dev`.
5. `pnpm invite 1` shows an invite code, for yourself.

In the app, “Turn on syncing” in Options takes the code, and “Another server” under it the address. A later version is steps 3 and 4 again, in that order: whoever is in stays in, and goes on syncing in between.

A page in view asks the server once a minute, and when its window gets the focus or a score is opened. Asking is one request while nothing has changed, and now and then one more, by which the browser checks that it may ask. So a device in view for eight hours costs about 500 requests, and one in view day and night about 1,500. A change costs each device a few more. A hidden page asks nothing. While a code for a new device is on the screen, its device asks every three seconds whether it was used, 100 requests at most.

On the free plan nothing is billed. Past a day's limits (100,000 requests, 100,000 rows written) requests fail until midnight UTC, and the app waits and tries again.

## Run it on a home machine

It needs Podman with a compose provider, or Docker. From the repo's root:

```sh
podman compose -f services/place/compose.yaml up --build -d
```

It then listens on port 8718, with its scores in the volume `place`. Without a container, `PLACE_DB=place.sqlite pnpm start`, from `services/place`, runs the same program under Node 26. A database from an earlier version is brought up to date as it starts.

**A browser reaches it only over HTTPS**, unless the app and the server are on the same computer: a page served over HTTPS may not ask an `http://` address. So the port needs a reverse proxy or a tunnel with a certificate in front of it, the app is given that `https://` address, and the server is told it as `PLACE_ADDRESS`. With `PLACE_BEHIND_PROXY` it is told to believe the proxy on who sent a request; without it everyone who comes through the proxy counts as one sender of invite codes.

## Let people in

A new person needs an invite code. From `services/place`, for the server on Cloudflare:

```sh
pnpm invite 10
```

At home the same command is told the SQLite file, `PLACE_DB=place.sqlite pnpm invite 10`, or run in the container, from the repo's root: `podman compose -f services/place/compose.yaml exec gakufu-place node /app/services/place/src/invite.ts 10`.

It shows as many codes as it is asked for, once, on your screen alone: the server is given only their hashes. Give each to one person, who types it under “Turn on syncing”. A code lets in one new person, once, and does not run out. That person's other devices need none: they are let in by the code that a synced device shows, or by the 24 words. So the server takes as many people as it gave out codes.

A code is 80 random bits, and twenty wrong ones a minute are looked at from one sender. Past that every code of theirs is refused until the minute is over, which touches nobody else and nobody who is in. A sender is an IPv4 address, or the first half of an IPv6 one, since one connection is given all the addresses that share it. Senders whose address isn't known count as one.

So a stranger can keep out new people on their own network, and nobody else. What they can still do on Cloudflare's free plan is use up the day's requests: syncing then waits until midnight UTC, and scores stay in each browser. A page of any site can have its visitors' browsers send such requests too, each counted as that visitor's.

To count, the server holds a SHA-256 of the sender's address and the minute, in `tries`, and never logs either. It deletes the rows of earlier minutes whenever a code is tried, so the last ones stay until the next try. The hash hides an address from a glance only: there are few enough IPv4 addresses to try them all.

- Which codes were used, and by which key: `SELECT made, used_by FROM invites`.
- To take back every code that nobody has used: `DELETE FROM invites WHERE used_by IS NULL`.

## Looking after it

The tables are in `migrations`. A key is a row of `owners`, and its scores are rows of `library`.

- Who uses it, and how much: `SELECT owner, COUNT(*), SUM(LENGTH(body)) FROM library GROUP BY owner`.
- To stop a key: `UPDATE owners SET blocked = 1 WHERE key = '<key>'`. Its requests are then refused, and its rows stay until they are deleted. All of a person's devices are one key, so this is also how to shut out a device that got hold of a person's secret: they stop syncing, start again with a new invite code, and their old key is blocked. A device signs with its key, so the key to block is the one with their scores in the statement above.
- A store has an id, made with its tables: the one row of `store`. A device that meets another id, or fewer changes than it had seen, sends every score again, and a score that differs there becomes a second copy. A database made again knows nobody: each person stops syncing and starts again with a new code, and their library, which is still in their browser, is sent again.
- On Cloudflare a statement is run with `pnpm exec wrangler d1 execute gakufu-place --remote --command "<statement>"`. At home it is run on the SQLite file, which is also all there is to back up.

## Putting a backup back

A device takes a store with the id it remembers for the one it synced with, and passes over every score that stands at the revision it remembers. A backup is an earlier state under that same id, so it is put back only by the step below, which gives the store a new id: without one, an edit made since on one device could replace another device's with no second copy.

At home, with the server stopped and its old file moved away, from `services/place`:

```sh
PLACE_DB=place.sqlite pnpm restore backup.sqlite
```

On Cloudflare, to the state D1 had at a time, as one line:

```sh
pnpm exec wrangler d1 time-travel restore gakufu-place --timestamp=<time> && pnpm exec wrangler d1 execute gakufu-place --remote --command "UPDATE store SET id = lower(hex(randomblob(16)))"
```

The same holds for a database whose rows were deleted by hand: the second half of that line, or the same statement on the SQLite file, tells the devices. After either, each device sends every score again, a score that differs from the backup's becomes a second copy, and a score deleted since the backup is in the library again.

Nobody can give a person their scores back without their 24 words: the server has no key to them.

## Tests

`pnpm test` runs `test/place.test.ts` against both: the Node program with a database in memory, and the Worker started by `wrangler dev` with the tables made by `wrangler d1 migrations apply --local`. `apps/web/test/place.test.ts` proves the rules of syncing against the Node program.
