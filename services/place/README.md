# The sync server

What syncing in Gakufu goes through: a person's scores, and files such as the pages of a book, are kept here beyond their browser, so that they are on all their devices and come back after a browser is cleared. It is a small HTTP server, which the code and its settings call a place.

It cannot read what it holds: a score or a file is sealed in the browser before it is sent. A song goes the same way, and nothing here tells the one from the other: what is said of a score below is said of both. So do a book that is kept as pages, what is written on each of its pages, and the scan of a score, each as an entry whose id begins with `book.`, `marks.`, or `scan.`: that much the server sees, with the number of the page that is written on, and nothing of what is in them. It knows a person only as the key that signs their requests. There is no email, no password, and no session, and a new person is let in by an invite code.

The same code runs two ways: as a Cloudflare Worker over a D1 database and an R2 bucket, which needs no machine, and as one Node program with a SQLite file and a folder. `src/place.ts` answers every request, with `src/files.ts` for files, `src/people.ts` for an admin, and `src/features.ts` for what is being tried; `src/worker.ts` and `src/server.ts` each hand it a database and somewhere to keep files. `packages/place` holds the protocol and the app's side of it.

What has run: the Worker on Cloudflare, but for its files and its admin, and all of it in its own local runtime, `wrangler dev`, and the Node program. The tests prove the same things of the Node program and the local Worker. The Dockerfile has never been built.

## What it answers

| Request | Signed | What it does |
|---|---|---|
| `GET /v1/place` | no | The version of the protocol it speaks, and the address it takes itself to be at. |
| `POST /v1/invite` | no | Whether the invite code in the body would let someone in, without using it. `403` where it would not. |
| `PUT /v1/library` | yes | Makes the key known, by the invite code in the body, which then lets nobody else in. A key that is known needs no code. `403` where it is not let in. |
| `GET /v1/library?since=<n>` | yes | What changed after change number n: each score's id and revision, and whether it was deleted, 500 at most; the number of the key's last change; the id of the store; whether the server knows the key; and for a key it knows, which of the features being tried are on, of those that were set. |
| `GET /v1/library/<id>` | yes | The sealed score, with its revision as `ETag`. `410` for a deleted one, with the sealed word that it was. `?rev=<n>` gives what it held before one of its last ten writes, but for a deletion, and for what is written on a page, of which nothing earlier is kept. |
| `PUT /v1/handover/<name>` | yes | Leaves the key's sealed secret, of 128 bytes at most, for a new device to take under that name within five minutes, in the place of what the key left before. |
| `POST /v1/handover/<name>` | no | Gives out what was left under that name, once. `404` for none: it never was, was taken, or its time is up. |
| `GET /v1/handover/<name>` | yes | Whether a device has taken what the key left under that name, until a minute after its time is up. |
| `DELETE /v1/handover/<name>` | yes | Takes back what the key left under that name, where no device has taken it. |
| `PUT /v1/library/<id>` | yes | Stores a sealed score: `If-None-Match: *` for a new one, `If-Match: "<rev>"` in the place of that revision. `412` when the score is at another. |
| `DELETE /v1/library/<id>` | yes | The same, for the sealed word that the score was deleted, of 128 bytes at most. What it held before is then dropped. |
| `PUT /v1/library/<id>?files=<id>,<id>` | yes | The same as without `files`, for a score that names those files, 400 at most. `409` where one of them is not there whole. Without `files` the score goes on naming the files it did. |
| `PUT /v1/files/<id>?part=<n>&of=<m>&sha256=<hash>` | yes | Stores one sealed part of a file. One that is there already is left as it is. `507` past the room there is, `429` past the parts a day. |
| `GET /v1/files` | yes | The ids of the files that something of the key's names and that are not there whole. |
| `GET /v1/files/<id>` | yes | How many parts the file has, and which are there, by the bucket or the folder itself. `404` for none. |
| `GET /v1/files/<id>?part=<n>` | yes | One sealed part. |
| `DELETE /v1/files/<id>` | yes | Takes a file away at once. `409` while a score names it. |
| `GET /v1/room` | yes | What the key uses and the most it may, in bytes; the same of its scores alone, with how many entries they are; whether the server keeps files; and whether the key is an admin. |
| `GET /v1/people` | by an admin | Each account: its key, when it joined and was last seen, how many scores it has, what it uses and may use, in all and for its scores, whether it is blocked, and the code that let it in with its sealed name; the same of the server as a whole; and the codes nobody has used. |
| `PUT /v1/people/<key>` | by an admin | Changes one account: `{"limit": <bytes>}` or `{"isBlocked": true}`. |
| `PUT /v1/invites/<hash>` | by an admin | Takes the hash of a new invite code, with the sealed name of whom it is for as the body. 100 at most wait to be used. |
| `DELETE /v1/invites/<hash>` | by an admin | Takes back a code nobody has used. |
| `GET /v1/features` | by an admin | Whom each feature that was set is on for, by its name: `nobody`, `me`, or `everyone`. What another admin alone tries is `nobody`'s here. |
| `PUT /v1/features/<name>` | by an admin | Sets that, with the one word as the body. |

A signed request has `Authorization: Gakufu <public key>.<seconds>.<signature>`. The signature is the key's own, Ed25519, over seven lines joined by a line feed:

1. `gakufu-1`: the protocol and its version.
2. The server's address, as its description states it: `https://place.example.org`.
3. The method.
4. The path, with its query.
5. The seconds of the signer's clock.
6. The condition the write is made on: the revision of `If-Match` without its quotes, `*` for `If-None-Match: *`, and an empty line for a request with neither.
7. The SHA-256 of the body, in hex. For a part of a file it is the one in the path: the server checks the signature without reading the part, and what stores the part checks the hash.

The server checks them against the request as it arrived and against its own address, and takes a signature for five minutes either side of its own clock. So a request made for one server is refused by another, and a write is taken once: it is taken only while the score is at the revision it names, which the write itself ends. A change an admin asks for is taken once as well: its signature is kept, in `changes_asked`, for as long as it is good. A read can be asked again within the five minutes, which gives out only what is there. `signedLines` in `packages/place/src/signing.ts` builds the lines for both sides.

The protocol's version is `protocol` in the description and in every refusal, and the app uses no server that speaks another. A refusal is JSON: `error`, for a log; `protocol`; `reason`, where the app says it in its own words (`clock`, `noNewKeys`, `blocked`, `noFiles`, `roomFull`, `serverFull`, `manyFiles`, `noFile`, `wrongInvite`, `usedInvite`, `tooManyTries`, `noHandover`, `dayOver`); and `rev`, the revision a score is at when a write named another.

A key that is not known is refused every write. A deleted score's entry is kept for good, so that a device that was away for months still learns of it. It counts toward no number of scores, and in the key's bytes with the 30 it holds, or the 38 of one that was deleted for good, which the app alone can tell apart: a key that did nothing but make and delete scores would fill its 20 MB with some 500,000 of them.

## Files

A row of D1 holds 2 MB, so what is larger is a file: its bytes are in the bucket or the folder, and what is known of it is in the database. The app's side is `filesOf` in `packages/place/src/files.ts`.

- A file is cut into parts of 4 MB, each sealed by itself and bound to the file, its number, and how many there are. Cloudflare takes 100 MB in one request, but a phone on a slow network does not send that before it gives up, and a part is all that is read to show one page.
- Its id is made on the device from its bytes and the person's key, so the same file put from two devices, or twice, is one file, and the server can't tell which file it is by comparing it with ones it knows.
- A part goes through the Worker as it comes, and R2 checks its hash. A Worker on the free plan has 10 ms of its own time for a request, and spends none of it on the part.
- A part is counted in the person's room before it is stored and until it is gone, so that what is stored is never more than what is counted.
- A file is whole when each of its parts is there. That is counted from the parts whenever it is asked, and noted nowhere, so a request that breaks off leaves nothing said wrongly.
- Where bytes are gone from the bucket or the folder, the first request that looks for them notes it. A device asks once each time the app is opened which of the person's files are lacking, and sends again those it has.

**When a file goes.** The server can't read which files a score needs, so the device says it with the score: `?files=`. Such a write is taken only while each of those files is there whole, and the list is stored in the row the write makes, for the score and for each of its last ten versions. A file is deleted only by a statement that checks that no list has it. So whatever score or version the server gives out, the files it names are there.

- A file that no score names any longer goes 30 days after the last write of a score that named it. Until then a device that was away can put its score back. One that comes later is refused with `noFile`, and sends the file again if it has it.
- A file whose upload broke off goes a week after its last part.
- The app may take away a file that no score names at once, which is for a person who deletes for good.
- Each request that writes looks at five files that are due, so nothing runs by the clock. While nobody writes, nothing goes and nothing comes.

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
| `PLACE_MOST_SCORES` | 2000 | Entries of one key that are not deleted: its scores, its books, each page that is written on, and its scans. |
| `PLACE_SCORE_BYTES` | 524288 | The bytes of one sealed entry. A long score is under 20,000. |
| `PLACE_KEY_BYTES` | 20971520 | The bytes of one key's entries, with the names of their files, and of what each score, book, and scan held before its last ten writes. |
| `PLACE_PERSON_BYTES` | 900000000 | The bytes past which a file of one key's is refused: its files and its scores. A score is never refused for it. An admin can set another for one account. |
| `PLACE_ALL_BYTES` | 9500000000 | The same for everyone together. R2 is free up to 10 GB. |
| `PLACE_MOST_FILES` | 20000 | Files of one key. |
| `PLACE_PERSON_PARTS_A_DAY` | 2000 | Parts of files one key sends in a day, by UTC. |
| `PLACE_PARTS_A_DAY` | 5000 | Parts of files everyone sends in a day. |
| `PLACE_FILES` | | Node only: the folder for files. Without it the server keeps none. |
| `PLACE_DB` | | Node only, and needed: the SQLite file. |
| `PLACE_PORT` | 8718 | Node only. |

D1's free 500 MB has room for 25 people of 20 MB each, so give out no more codes than that.

## Run it on Cloudflare

It needs a Cloudflare account, which is free, and this repo with `pnpm install` done. From `services/place`:

1. `pnpm exec wrangler login` opens a browser to sign in.
2. `pnpm exec wrangler d1 create gakufu-place` makes the database and prints its `database_id`. Put that id in `wrangler.toml`, in the place of the zeros. It is a name, not a secret. To leave the repo as it came, put it in a copy named `wrangler.own.toml` instead, which git ignores: `pnpm invite` finds it there, and every `wrangler` command from here on takes `--config wrangler.own.toml`.
3. `pnpm exec wrangler r2 bucket create gakufu-place-files` makes the bucket for files. R2 has to be turned on first, once, in Cloudflare's dashboard under Storage & databases, R2, through a checkout, though what is free costs nothing. To do without files, take the `[[r2_buckets]]` lines out of the settings instead: everything else works.
4. `pnpm exec wrangler d1 migrations apply gakufu-place --remote` makes the tables.
5. `pnpm exec wrangler deploy` uploads the Worker and prints its address, `https://gakufu-place.<your account's name>.workers.dev`.
6. `pnpm invite 1` shows an invite code, for yourself.
7. Once you have joined with it, `pnpm admin` makes you the admin.

In the app, “Turn on syncing” in Options takes the code, and “Another server” under it the address. A later version is steps 4 and 5 again, in that order: whoever is in stays in, and goes on syncing in between.

A page in view asks the server once a minute, and when its window gets the focus or a score is opened. Asking is one request while nothing has changed, and now and then one more, by which the browser checks that it may ask. So a device in view for eight hours costs about 500 requests, and one in view day and night about 1,500. A change costs each device a few more. A hidden page asks nothing. While a code for a new device is on the screen, its device asks every three seconds whether it was used, 100 requests at most.

Workers and D1 are never billed on the free plan. Past a day's limits nothing is answered until midnight UTC: 100,000 requests for Workers, and 100,000 rows written and 5,000,000 read for D1. The Worker answers `dayOver` once D1 says so, and past the requests Cloudflare answers in its place, with an error no page may read. The app says that the server goes on at that hour, by the device's clock, asks a little until then, and goes on by itself.

An edit writes 6 rows and reads 18, and a new score writes 5, however large the library. While something is written in an open score, it is sent once a minute at most, which makes 360 rows and some 300 requests an hour with what the page asks. So a class of 30 that writes without a pause through an hour uses 10,800 rows, a ninth of the day's, and 9,000 requests, a tenth, and a day carries about 270 such hours of one person's writing. Everyone on the server shares the one day.

R2 is billed past what is free each month, so the server stays under it by itself, as long as nothing else on the account uses R2:

- 10 GB stored: files are refused past `PLACE_ALL_BYTES`.
- 1,000,000 writes: 5,000 parts a day are 155,000 a month. A file of one part writes 11 rows of the database and each part more about 6, so a day's parts leave 45,000 rows or more for scores.
- 10,000,000 reads: a request reads one part at most, and 100,000 requests a day are 3,100,000 a month.

## Run it on a home machine

It needs Podman with a compose provider, or Docker. From the repo's root:

```sh
podman compose -f services/place/compose.yaml up --build -d
```

It then listens on port 8718, with its scores and files in the volume `place`. Without a container, `PLACE_DB=place.sqlite PLACE_FILES=files pnpm start`, from `services/place`, runs the same program under Node 26. A database from an earlier version is brought up to date as it starts.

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

An admin makes codes in the app as well, each with a name if they like, and takes back those nobody has used.

## The admin

An admin sees in the app, under “Syncing” and then “People”, who is in and how much each uses, names them, changes how much each may use, blocks and unblocks, and makes invite codes, and under “Beta features” sets whom each feature that the app is trying is on for. Nobody else is given any of it, and no request makes anyone an admin: only this command does, from `services/place`, for the server on Cloudflare.

```sh
pnpm admin
```

It marks the first person who joined, and says when that was. `pnpm admin <key>` marks another, by their key. At home it is told the SQLite file, as `pnpm invite` is. To take it back: `UPDATE owners SET is_admin = 0 WHERE key = '<key>'`.

- An admin can't see anyone's scores or files: they are sealed, and the server has no request that gives one person's to another.
- The name on a code is sealed with the key of the admin who made it. The server can't read it, and neither can another admin.
- A code made in the app is made on the admin's device. The server is told only its hash.
- An admin can't block themselves.
- “Only me” is the admin who chose it, and “Everyone” every key the server knows. A person is told whether a feature is on for them, and not who else has it. The server knows a feature by its name alone, in the table `features`, so a newer app that tries another needs no newer server.

## Looking after it

The tables are in `migrations`. A key is a row of `owners`, and its scores are rows of `library`.

- Who uses it, and how much: `SELECT key, score_bytes, file_count, file_bytes FROM owners`. The database counts these itself, by triggers, as rows come and go.
- To stop a key: `UPDATE owners SET blocked = 1 WHERE key = '<key>'`. Its requests are then refused, and its rows stay until they are deleted. All of a person's devices are one key, so this is also how to shut out a device that got hold of a person's secret: they stop syncing, start again with a new invite code, and their old key is blocked. A device signs with its key, so the key to block is the one with their use in the statement above. An admin's own lost key is first taken off being one, `UPDATE owners SET is_admin = 0, blocked = 1 WHERE key = '<key>'`, and `pnpm admin <key>` then marks their new one.
- To have the room of a stopped key back, for good: `DELETE FROM library WHERE owner = '<key>'; DELETE FROM library_versions WHERE owner = '<key>'; DELETE FROM library_version_files WHERE owner = '<key>'; UPDATE files SET due = 0 WHERE owner = '<key>'`. Its files then go as others write, five at a time.
- A store has an id, made with its tables: the one row of `store`. A device that meets another id, or fewer changes than it had seen, sends every score again, and a score that differs there becomes a second copy. A database made again knows nobody: each person stops syncing and starts again with a new code, and their library, which is still in their browser, is sent again.
- On Cloudflare a statement is run with `pnpm exec wrangler d1 execute gakufu-place --remote --command "<statement>"`. At home it is run on the SQLite file, which with the folder of files is all there is to back up.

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

Files are not in the backup of the database. At home, put a copy of the folder back that was made after the backup or with it. On Cloudflare the bucket stays as it is. Since the store has a new id, each device asks which of the files it names are there, and one that is gone is sent again by a device that has what was in it. One that was put since stays in the bucket uncounted, which can be more than `PLACE_ALL_BYTES` says.

Nobody can give a person their scores back without their 24 words: the server has no key to them.

## Tests

`pnpm test` runs `test/place.test.ts`, `test/files.test.ts`, and `test/admin.test.ts` against both: the Node program with a database and a folder that go when it stops, and the Worker started by `wrangler dev` with the tables made by `wrangler d1 migrations apply --local`. `apps/web/test/place.test.ts` proves the rules of syncing against the Node program.
