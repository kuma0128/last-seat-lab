# Last Seat Lab

[Replay a double sale](https://kuma0128.github.io/last-seat-lab/#2/1/read.save/ABAB) · [See it pass with a single swap](https://kuma0128.github.io/last-seat-lab/#2/1/read.save/AABB) · [Replay the fix](https://kuma0128.github.io/last-seat-lab/#2/1/read.claim/ABAB)

The counter says zero. How do you tell whether the box office sold one ticket or two?

Last Seat Lab is a small concurrency lab for code reviews and classrooms. It finds a failing order, highlights a single swap that changes the outcome, and turns a particular sequence into a runnable SQLite test. No login, service, build step or package install.

![Both buyers receive a ticket for one seat](replay.jpg)

## Reproduce it in a minute

1. Click **Replay the race**. Each buyer reads one and keeps a private note. Each writes zero and gets a ticket. Counting receipts reveals the bug.
2. **Swap steps 2 & 3**. Buyer B now sees zero and walks away. Same checkout, different verdict.
3. Choose **Compare one swap** and **Compare with a fix**. Step 4 is the first difference. With **Atomic claim**, the second conditional update affects no rows.
4. Try **Check twice** or **Stop all sales**. Can a checkout fail even if it never oversells?

**Copy replay** puts the buyer count, initial stock, instructions and schedule in the link's fragment. The six instruction names are allowlisted. Nothing is evaluated as code.

## Run locally

Serve this folder over HTTP with any static server. For example, with Python 3 run `python -m http.server 8126 --bind 127.0.0.1` here and open [localhost](http://127.0.0.1:8126/). The browser uses ES modules. Opening the HTML file directly will usually block them.

The standalone download and tests use Node.js 22.13+ with `node:sqlite`. No npm install is needed.

```sh
node --test test.mjs
```

## Take the failure with you

Download the test on the first example and run these commands in the download directory. The first should report `FAIL 2 sold / 1 available · 0 remaining` and `step 4 · oversold`, then exit 1. The second should report `PASS 1 sold / 1 available · 0 remaining` and exit 0. A caught adapter or replay exception reports `ERROR` and exits 2.

```sh
node last-seat.mjs
node last-seat.mjs --fix
```

Each run creates a temporary database, opens one connection per buyer, executes one turn at a time, compares each balance to the browser's prediction, and removes the file. A sale and its receipt share a transaction. The schedule determines the pauses. No sleeps or racing threads are needed.

Copy [checkout.mjs](checkout.mjs) into the same directory to try replacing the SQL using SQLite's `RETURNING` clause.

```sh
node last-seat.mjs --adapter ./checkout.mjs
```

The adapter runs trusted local JavaScript. It exports a synchronous `checkout(db, {who, op, note})`. Leave the database unchanged and return an integer on `read` and a boolean for the final sale. The runner handles `wait`, transactions and the receipt table. An adapter can change the intended outcome, so this mode checks the inventory and receipts directly instead of comparing them with the original trace. Use an isolated checkout function with no access to production systems.

## What the lab checks

With *b* buyers and *k* steps per buyer there are `(b × k)! / (k!)^b` distinct schedules. The browser tries each legal next buyer and never permutes that buyer's own instructions. The maximum is 34,650 schedules for three buyers and four steps. Counts describe the model. Actual timing determines which orders occur in practice.

| Recipe | Buyers | Seats | Failed schedules | Why |
| --- | ---: | ---: | ---: | --- |
| `read save` | 2 | 1 | 4 / 6 | Both read one before either writes |
| `read save` | 2 | 2 | 4 / 6 | Two receipts, one subtraction |
| `read read save` | 2 | 1 | 12 / 20 | Both final reads can precede either sale |
| `read cancel` | 2 | 1 | 6 / 6 | A willing buyer gets no seat |
| `read claim` | 2 | 1 | 0 / 6 | Only the successful update sells |

**Fewest switches** chooses a failing schedule with the fewest changes of buyer. **Compare one swap** looks for a neighboring pass. If the first failure has no such neighbor, the search walks toward a serial schedule and checks the neighbors along the way.

The browser and SQLite are separate implementations. [The tests](test.mjs) compare intermediate notes, sales and balances on 7,776 schedules using one in-memory connection, check the guarded version on each, and run the actual generated source in fresh Node processes with a temporary file and separate connections.

The model stops at atomic checkout turns. It does not model lock contention, network retries, payment failures or crashes. An exported case checks one schedule in a small fixture. Passing that case alone cannot establish correctness of a complete application.

## Build and credits

Code and examples are available under the [MIT License](LICENSE).

Created for GenHacks in December 2026. OpenAI Codex developed the app, tests, documentation and demo. Claude Code (Opus 5.6) reviewed the concept and source and suggested the comparison and adapter. The app makes no model calls. The demo uses synthetic narration from OpenAI Sound, captured browser views, Node.js, @napi-rs/canvas and FFmpeg.

The locally served fonts are Barlow Condensed by Jeremy Tribby and Space Grotesk by Florian Karsten. Their SIL Open Font License notices are included [here](fonts/barlowcondensed-OFL.txt) and [here](fonts/spacegrotesk-OFL.txt).\n
