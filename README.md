# TableQR — scan-the-table ordering (client demo)

A working click-through demo, not the product. No server, no database: state lives in
`localStorage`, so the guest view and the owner view on the same phone talk to each other.

Published demo: https://claude.ai/artifact/NompSW8ELsYfDQ3En27GrW

## Run it locally

Any static server works:

    npx --yes serve -l 4188 .

Then open `http://localhost:4188/`. A table QR opens `?r=sonkar&t=3`, which preselects
restaurant and table.

## Files

| File | What it holds |
|---|---|
| `data.js` | Every restaurant, category and dish, plus `BRAND`. **This is the only file you edit to change a menu.** |
| `app.js` | Screens, roles, cart, order flow, counter and admin panels |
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

## Handing the demo to another restaurant

Everything a guest reads is typed in **Setup**, so the same build can be shown
to the next restaurant with nothing left of the last one:

- short name, full name, tagline, address, phone, opening hours
- currency symbol, tax percent and the label it carries on the bill
- how many tables (the QR sheet follows at once)
- the welcome photo, and the two accent colours
- online payment, which is **off** until a real gateway sits behind it

Only the dishes stay — those live in `data.js`, one branch per restaurant.

**Default → Reset to default** puts every field above back to what this build ships
with, which is the way back from a colour or a name that did not work out. It asks once,
and leaves the orders, the menu and your brand alone. **Demo → Clear all demo orders
and edits** is the bigger hammer: it clears those too.

### Your own name on the table cards

`BRAND` in `data.js` is printed at the foot of every table QR card, and can be
changed from Setup without touching the file:

```js
const BRAND = {
  name: "Sonkar Software & Services",
  site: "www.sonkarsoftware.com",
};
```

The card is what a guest picks up, so it is also how the restaurant next door
finds whoever built this. Tapping a card on the Table QR tab shows it full
size, big enough to scan across a table.

## Settled bills

A table leaves the Orders tab the moment it is freed and lands in **Settled**,
newest first, grouped by the day it closed: Today, Yesterday, then the date.
The bar above each day carries that day's takings, so the evening reads off one
line. Tap a bill to see what was served, the tax and how it closed &mdash;
settled at the counter, cancelled, or closed automatically after three hours.

## What the counter can change

A guest cannot unsend an order. The counter can, at any stage, because that is
how a floor actually works: somebody says "take the second one off" and
somebody with a screen does it.

| On the counter card | What happens |
|---|---|
| &minus; / + on a line | The quantity changes and the round is repriced, kitchen ticket and bill together. |
| &#10005; on a line | The dish comes off. A round with nothing left in it is cancelled. |
| **Cancel round** | The whole round goes, at any stage &mdash; waiting, accepted, cooking or served. |
| **Cancel table** | Two taps: every round is cancelled and the table is freed, the bill ₹0. |

Every edit stamps the round, and the guest's own screen says **Changed at the
counter** with the time, so nobody is left wondering why their bill moved. A
cancelled round tells them who cancelled it. None of this is a transaction log:
a real build records who changed what, and when, against a staff account.

## Who can do what

Three roles, three different doors, and no screen carries another role's work.

| Role | How they get in | What they see |
|---|---|---|
| **Guest** | the table QR, `?r=sonkar&t=3` | the menu, their cart, their own table's bill. Nothing on any of those screens leads to the restaurant's side. |
| **Counter** | `#staff`, PIN `1234` | the Orders board and the Settled bills, every order on them editable, and any table opened as that guest sees it. No menu, no QR codes, no setup. |
| **Admin** | `#staff`, PIN `6789` | the menu (add, edit, take off, put back, delete for good), the table QR sheet and the setup. Not the orders: setting the place up and working the floor are two jobs, and the admin screen stays about the first. |

The guest never authenticates and never can: a scan is the whole of their
identity, and the table number is in the QR. Typing `#admin` by hand lands on
the PIN screen, and the tab guard runs again inside `renderAdmin`, because a
hidden button is not a lock.

**Seeing what a guest sees.** From Orders, the table strip at the top opens any
table — free or busy — as that table's guest, with an amber bar across the top
so nobody forgets which side they are on. Staff can order for the table from
there, which is how a waiter takes an order on their own tablet. *Back to
counter* returns.

**Changing the menu.** Dishes the restaurant typed in are theirs to delete.
Dishes that came with the menu are *taken off* rather than erased, so a bill
from last week still reads correctly; they come back with one tap from the
**Taken off the menu** card. A dish with no photo yet shows its initial instead
of a broken frame.

**Screen sizes.** The counter and the admin screens widen to about 1140px on a
laptop and lay the table cards out in columns; the guest screens stay at phone
width even when staff are previewing them, because that is what the guest has.

### What a real build does differently

- The PINs here sit in `data.js`, which any browser can read. Real sign-in is
  checked on the server, with one account per person, not one per role.
- Every price change, rejected round and settled table should be written to an
  audit trail with who did it. The demo keeps no history.
- Staff devices stay signed in; the token belongs to the device, and the owner
  can sign a lost tablet out from anywhere.
- Roles belong on the server too. Hiding a tab stops an honest mistake, not
  someone with the developer console open.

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
| Counter screen | One card per table, rounds stacked inside it, every line editable, one running total at the foot. |
| Dish photos | Drag them onto the editor, or tap to choose. Up to six, longest side 1000px, JPEG. The first is the one on the menu row. |
| Guest screen | One page: every round with its own countdown, then the single running bill. |
| Guest taps **Ask for the bill** | The session goes to `billing`. The table can still order — the button becomes *Need something else?* and reopens it. |
| **Settle & free table** | Session closes. The next scan of that QR starts a fresh session with a fresh bill, which is how the next guests are told apart. |
| Nobody touches a table for 3 hours | It closes itself (`IDLE_MS` in `app.js`), so a forgotten table never bills the next family. |

Rejecting a round leaves it on the page struck out and drops it from the bill.

## Adding a restaurant

Copy the `sonkar` object in `RESTAURANTS`, change name, address, accent colour, table
count, tax and categories. The app picks it up with no other change.

## What is faked in this build

- No backend. Orders do not reach another device; the owner panel reads the same browser.
- Dish photos dropped into the editor are shrunk in the browser and kept in localStorage,
  which holds about 5 MB in all. Enough for a demo; a real build uploads them to the server.
- Setup is saved per browser, not per restaurant. Change the accent colour on a phone and
  the laptop still shows the old one, because each device keeps its own copy. In the real
  build these live on the server and every device sees the same settings at once.
- Staff sign-in is a PIN in `data.js`, for showing the three roles apart. It is not security.
- Table sessions live in this one browser too, so two real phones at the same table
  would not share a bill yet. The server does that in the real build.
- "Pay now by UPI" records the choice only. No payment gateway.
- Dish photos are stock placeholders — see `PHOTO-CREDITS.md`. Shoot the real ones before launch.
- Two menu pages from the photographs were too blurred to read with certainty:
  **Rice & Special** (two dishes) and **Tea Special** prices. Confirm those with the owner.

## Not built yet (next steps for the real product)

Kitchen display, bill printing / KOT per round, order history and daily sales, waiter call,
multi-language menu, real payments, a login for the counter, and hosting per restaurant.
