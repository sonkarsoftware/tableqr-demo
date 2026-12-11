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

## Adding a restaurant

Copy the `gupshup` object in `RESTAURANTS`, change name, address, accent colour, table
count, tax and categories. The app picks it up with no other change.

## What is faked in this build

- No backend. Orders do not reach another device; the owner panel reads the same browser.
- "Pay now by UPI" records the choice only. No payment gateway.
- Dish photos are stock placeholders — see `PHOTO-CREDITS.md`. Shoot the real ones before launch.
- Two menu pages from the photographs were too blurred to read with certainty:
  **Rice & Special** (two dishes) and **Tea Special** prices. Confirm those with the owner.

## Not built yet (next steps for the real product)

Kitchen display, bill printing / KOT, order history and daily sales, waiter call,
multi-language menu, real payments, a login for the counter, and hosting per restaurant.
