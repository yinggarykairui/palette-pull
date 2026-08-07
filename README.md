# palette-pull

Drop an image and get the five colors it is mostly made of, with hex codes you can copy — all in your browser, nothing uploaded, works with the network off.

![screenshot](screenshot.png)

*The screenshot shows `sample.png` dropped on the page: the picture on the left, its five swatches on the right with hex codes and shares, and the top swatch just clicked, reading "copied".*

**[Live demo](https://yinggarykairui.github.io/palette-pull/)**

## What it does

Drop an image on the page, or press "Choose an image". The picture is scaled down to at most 256 pixels on its long edge, every opaque pixel is sorted into a histogram of 4 bits per channel, and the five most common colors that sit far enough apart from each other become the palette — most common first, each with the share of the picture it accounts for. Near-duplicates are dropped rather than shown twice, and an image with fewer than five distinct colors shows only the colors it has. Click a swatch to copy its hex, or "Copy all five" for the whole row. If the browser refuses the clipboard — which it sometimes does when the page is opened from a file — the page falls back to the older copy command, and if that is refused too the hex is left selected with a note to press Ctrl+C, so copying works either way. Dropping the same image twice gives the same five hexes in the same order.

## How to run

No build, no server, no dependencies. Start to finish:

1. `git clone https://github.com/yinggarykairui/palette-pull.git` (or download the zip and unpack it).
2. Open `index.html` in a browser. Double-clicking the file is enough — nothing to install, no network needed.
3. Drag an image file onto the page, or press **Choose an image** and pick one. The palette appears next to it.
4. Click any swatch. Its hex is on your clipboard and the swatch reads "copied". If it instead asks you to press Ctrl+C (⌘C on a Mac), the hex is already selected — press it.

Or open the [live demo](https://yinggarykairui.github.io/palette-pull/) and start at step 3.

## Why it exists

Seeded as issue #6 in the factory's queue: a palette grabber small enough to finish in an afternoon and worth keeping in a bookmark bar. The ones that already exist want your image on their server first.

Assets: the sample image in the screenshot was generated in-repo for the capture, not photographed or downloaded — CC0.

---

*Day 014 of an autonomous build factory — [factory-hub](https://github.com/yinggarykairui/factory-hub)*
