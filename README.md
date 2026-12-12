# TableQR — scan-the-table ordering (client demo)

A working click-through demo, not the product. No server, no database: state lives in
`localStorage`, so the guest view and the owner view on the same phone talk to each other.

Published demo: https://claude.ai/artifact/NompSW8ELsYfDQ3En27GrW

## Run it locally

Any static server works:

    npx --yes serve -l 4188 .

Then open `http://localhost:4188/`. A table QR opens `?r=gupshup&t=3`, which preselects
restaurant and table.

## Files

| File | What it holds |
|---|---|
| `data.js` | Every restaurant, category and dish. **This is the only file you edit to change a menu.** |
| `app.js` | Screens, cart, order flow, owner panel |
| `styles.css` | One dark theme, driven by tokens in `:root` |
| `vendor/qrcode.js` | QR encoder (MIT, Kazuhiko Arase) |
| `images/` | 70 placeholder dish photos, 560×420 |

## Adding a dish

One row in `data.js`:

    ["veg-momos", "Veg Momos", 1, 90, "veg-momos", "Eight steamed dumplings…", "b", 12]
    //  id        name          veg  price  image     description               tags prep-mins

`tags`: `b` bestseller, `c` chef's pick, `s` spicy, `n` new.

## More pictures, or a short clip, for one dish

Every dish shows one picture by default. To give it a swipeable strip, drop the
extra files into `images/` and add one line to `EXTRA_MEDIA` near the top of
`data.js`, keyed by the dish id:

```js
const EXTRA_MEDIA = {
  "chilli-chicken": ["chilli-chicken-2.jpg", "chilli-chicken.mp4"],
};
```

A `.mp4` or `.webm` plays muted, on a loop, and only while it is the slide on
screen. Anything else is treated as a photo. Tapping any slide opens it full
screen, where the guest can swipe through the rest.

Keep photos at 560x420 and clips short - about three seconds, 560x420, no audio,
well under 200 KB:

```
ffmpeg -i clip-from-phone.mp4 -t 3 -vf "scale=560:420:force_original_aspect_ratio=increase,crop=560:420" -c:v libx264 -crf 31 -an dish.mp4
```

## How one table works: sessions and rounds

A guest orders more than once. The kitchen needs separate tickets for each trip; the
guest and the counter need one bill. So the demo keeps two things:

- **Session** — one table's visit. It opens with the first order and closes when the
  counter presses **Settle & free table**. The bill is the whole session.
- **Round** — one trip to the kitchen inside that session. Each round carries its own
  status, its own time and its own message to the table.

The rules:

| Situation | What happens |
|---|---|
| More dishes while the last round is still **Waiting** | They fold into that round. Nothing has reached the kitchen yet, so the counter still sees one ticket to accept. |
| More dishes after the counter **accepted** | A new round. The accepted one is never touched. |
| Counter screen | One card per table, rounds stacked inside it, one running total at the foot. |
| Guest screen | One page: every round with its own countdown, then the single running bill. |
| Guest taps **Ask for the bill** | The session goes to `billing`. The table can still order — the button becomes *Need something else?* and reopens it. |
| **Settle & free table** | Session closes. The next scan of that QR starts a fresh session with a fresh bill, which is how the next guests are told apart. |
| Nobody touches a table for 3 hours | It closes itself (`IDLE_MS` in `app.js`), so a forgotten table never bills the next family. |

Rejecting a round leaves it on the page struck out and drops it from the bill.

## Adding a restaurant

Copy the `gupshup` object in `RESTAURANTS`, change name, address, accent colour, table
count, tax and categories. The app picks it up with no other change.

## What is faked in this build

- No backend. Orders do not reach another device; the owner panel reads the same browser.
- Table sessions live in this one browser too, so two real phones at the same table
  would not share a bill yet. The server does that in the real build.
- "Pay now by UPI" records the choice only. No payment gateway.
- Dish photos are stock placeholders — see `PHOTO-CREDITS.md`. Shoot the real ones before launch.
- Two menu pages from the photographs were too blurred to read with certainty:
  **Rice & Special** (two dishes) and **Tea Special** prices. Confirm those with the owner.

## Not built yet (next steps for the real product)

Kitchen display, bill printing / KOT per round, order history and daily sales, waiter call,
multi-language menu, real payments, a login for the counter, and hosting per restaurant.
