---
name: Analytics
description: Every site on one shared timeline. Point at a day and the page answers for it.
colors:
  ground: "oklch(0.975 0 0)"
  slab: "oklch(1 0 0)"
  ink: "oklch(0.3 0.004 270)"
  ink-muted: "oklch(0.49 0.004 270)"
  ink-solid: "oklch(0.29 0.004 270)"
  ink-label: "oklch(0.98 0.002 270)"
  control: "oklch(0.93 0 0)"
  well: "oklch(0.95 0 0)"
  field: "oklch(0 0 0 / 4.5%)"
  hover: "oklch(0 0 0 / 0.06)"
  ring: "oklch(0.6 0.15 232.65)"
  data: "oklch(0.6 0.15 237)"
  live: "#e0562f"
  live-text: "oklch(0.53 0.165 36)"
  good: "oklch(0.47 0.11 150)"
  fair: "oklch(0.5 0.11 75)"
  slow: "oklch(0.55 0.18 25)"
  destructive: "oklch(0.53 0.19 25)"
typography:
  display:
    fontFamily: "Allo, Allo fallback, system-ui, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 600
    lineHeight: "3rem"
  figure:
    fontFamily: "Allo, Allo fallback, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: "1.9rem"
  title:
    fontFamily: "Allo, Allo fallback, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  body:
    fontFamily: "Allo, Allo fallback, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: "1.35rem"
  label:
    fontFamily: "Allo, Allo fallback, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.15rem"
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
rounded:
  lg: "12px"
  xl: "14px"
  2xl: "16px"
  3xl: "18px"
  full: "9999px"
spacing:
  row-gap: "2px"
  slab-gap: "16px"
  slab-chart: "16px"
  slab-panel: "24px"
  slab-settings: "28px"
components:
  button-primary:
    backgroundColor: "{colors.ink-solid}"
    textColor: "{colors.ink-label}"
    rounded: "{rounded.lg}"
    height: "36px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    height: "36px"
    padding: "0 14px"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    height: "36px"
    padding: "8px 12px"
  slab:
    backgroundColor: "{colors.slab}"
    textColor: "{colors.ink}"
    rounded: "{rounded.3xl}"
    padding: "{spacing.slab-panel}"
  site-tab:
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.full}"
    height: "36px"
    padding: "0 14px"
  site-tab-selected:
    backgroundColor: "{colors.ink-solid}"
    textColor: "{colors.ink-label}"
  figure-tile:
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: "10px 12px"
  figure-tile-selected:
    backgroundColor: "{colors.ink-solid}"
    textColor: "{colors.ink-label}"
  filter-chip:
    backgroundColor: "{colors.ink-solid}"
    textColor: "{colors.ink-label}"
    rounded: "{rounded.full}"
    height: "32px"
  bar-row:
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    height: "36px"
    padding: "0 10px"
---

# Design System: Analytics

## Overview

**Creative North Star: "The Shared Timeline"**

Every site is a line, and all the lines share the same dates. Point at a day and one rule crosses them all. Every number on the page changes to that day, in place. There is no grid of site cards, each with its own small chart.

The page is light grey, the slabs on it are white, and text and controls are near-black ink. Two colors have one job each. Blue is numbers drawn as shapes. Coral is what is happening right now. Everything else is ink or grey, so those two can be seen at a glance.

One family, Allo, does all the work with size and weight. The look is the owner's Cubby UI theme, with as little changed as possible. The timeline, the chart, the bars and the live dot are this app's own.

A pale green version was tried and turned down on December 31, 2026.

**Key Characteristics:**

- Light grey ground, white slabs, no slab inside a slab.
- Blue for data, coral for now, ink for everything you press or choose.
- One large number, then the lines that explain it.
- Words and numbers change where they are.
- A row's line grows into the chart of the site it opens.
- Light and dark, by the device or by choice.

## Colors

Neutral greys with one blue and one coral. The greys come from the Cubby UI theme in `src/styles.css`. `src/theme.css` holds the few values this app changes: the ground, muted ink, the color of controls, the rating colors, `--data` and `--live`.

### Primary

- **Solid Ink** (`--primary`, `--emphasis`, both pointing at `--neutral`): primary buttons, switches that are on, and whatever is selected. Its label is 13.4:1 on it. The quieter words on a selected tile are that label at 80%. Hover and press are `--neutral-hover` and `--neutral-active`, a little lighter. Cubby UI's own primary is sky blue, which would compete with the data.

### Secondary

- **Data Blue** (`--data`): lines, bars and the dot on a pointed-at day. Bars behind text use it at 14% (`--data-soft`), the area under a line at 10%. It is also the logo's top line, the text caret and, at 28%, selected text. It is 3.8:1 on a slab: enough for a shape, too little for text.

### Tertiary

- **Coral** (`--live`): the live dot and the bar for this minute.
- **Coral Ink** (`--live-text`): the words that go with it, such as "3 here now". It is darker, so it reads at 5.3:1 on the ground. Never set text in `--live`.

### Neutral

- **Ground** (`--background`, `--surface-1`): the page and the header. A step darker than Cubby UI's, so white slabs stand out.
- **Slab** (`--card`, `--surface-3`): every sheet, and what floats over one.
- **Ink** (`--foreground`): text, icons and the marker on a speed scale.
- **Muted Ink** (`--muted-foreground`): labels, dates, changes, axis numbers and, at 60%, the line of the period before. 5.9:1 on the ground, a little darker than Cubby UI's.
- **Control** (`--secondary`): secondary buttons, the square behind a site's icon, and note flags on the chart.
- **Well** (`--muted`): the sunken strip that holds code.
- **Field** (`--input`): text fields and selects. It is a tint, so it works on any surface.
- **Hover** (`--surface-hover`): a row or tile under the pointer.
- **Hairline** (`--border`): ink at 10%. It divides rows and parts.
- **Focus Ring** (`--ring`): Cubby UI's blue, unchanged. It is only ever an outline.

### Status

- **Good** (`--success-foreground`), **Could be faster** (`--warning-foreground`) and **Slow** (`--danger-foreground`): page speed ratings, each with its own icon and words. All are above 5:1 on a slab. Good is also the tick next to "Up and running".
- **Down** (`--down`): the part of an uptime bar when a site didn't answer, and its key. Never text.
- **Destructive** (`--destructive`): form errors, and deleting a site.

### Dark theme

The same roles, near black. Slabs are a step lighter than the ground.

- Ground `oklch(0.205 0.004 270)`, slab `oklch(0.264 0.004 270)`, sheets and dialogs `oklch(0.321 0.004 270)`.
- Ink `oklch(0.94 0.004 270)`, muted ink `oklch(0.73 0.004 270)`.
- Solid ink turns pale, `oklch(0.9 0.004 270)`, with a dark label, `oklch(0.13 0.004 270)`. That goes for everything selected or on, panel tabs and switches too.
- Control `oklch(0.35 0.004 270)`, well `oklch(0.24 0.004 270)`, which is darker than the slab it sits in.
- Data `oklch(0.69 0.145 235)`, with bars at 22%. Live `#e8683f`, its words `oklch(0.755 0.145 42)`.
- Down `#e5534b`.
- Ratings: good `oklch(0.78 0.13 150)`, could be faster `oklch(0.8 0.12 85)`, slow `oklch(0.75 0.15 25)`.

`THEME_SCRIPT` (`src/components/theme-toggle.tsx`) sets `.dark` before the page is painted, so it never flashes.

### Named Rules

**The Blue Is Data Rule.** In the interface, `--data` is only for numbers drawn as shapes: a line, a bar, a point, a scale. Never a button, a link, a heading or a sign that something is good.

**The Happening Now Rule.** Coral is only for what is happening right now, and always comes with words: "2 now", "here now", "This minute", "Waiting for the first visit". The logo's dot turns coral too, and the words are then elsewhere on the same page.

**The Solid Ink Rule.** What is selected is solid ink with a label in the opposite tone, never a tint. A tint on a row could be read as a bar.

**The No Verdict Rule.** A change is never green or red. Fewer bounces is good and fewer visits isn't, so an arrow gives the direction and the reader decides. A large change is heavier and in full ink, not colored.

**The Little Changed Rule.** Keep Cubby UI's value unless this app has a reason not to. `theme.css` is the list of reasons.

**The Both Themes Rule.** `theme.css` comes after `styles.css`, so its `:root` also wins from `.dark` there. Any color set on `:root` in `theme.css` needs its own value under `.dark` in the same file. Only one that points at a token with a dark value, as `--primary` points at `--neutral`, can do without.

## Typography

**Display and Body Font:** Allo (with Allo fallback, system-ui, sans-serif)
**Code Font:** the device's own monospace

Allo is round and plain. The file is Latin only, with weights 400 to 700 and its optical size. "Allo fallback" is Arial resized to Allo's metrics by fontaine (`vite.config.ts`), so text doesn't shift while the font loads. The code font is only for the script and the tracking example.

### Hierarchy

- **Display** (600, 2.75rem, 3rem): one per screen at most. The total on all sites, people here now, and the headline when there are no sites. `text-display`.
- **Figure** (600, 1.625rem, 1.9rem): a site's number in its row, the chart's three main numbers, a speed result, and the title of a page with one message. `text-figure`.
- **Title** (600, 1.125rem, 1.5rem): site names, slab headings and the chart's three smaller numbers. At 500 it is the word beside a display number. `text-title`.
- **Body** (400, 0.9375rem, 1.35rem): everything else, set on `body` as `text-sm`. This is larger than Tailwind's own. At 500 it is a button, a tab or an amount.
- **Label** (400, 0.8125rem, 1.15rem): captions, dates, axis numbers, domains and changes. `text-xs`. At 500 when it is live or is a note.
- **Code** (400, 0.8125rem).

Running text stops at 52 to 62 characters (`ch`). The text beside a settings part stops at 40.

### Named Rules

**The No Tracking Rule.** Never set letter-spacing. Allo's optical size already tightens large text. `--tracking-tight` is 0, so Cubby UI's titles follow along.

**The Steady Numbers Rule.** Numbers that line up or change use `tabular-nums`.

**The Plain Words Rule.** Headings are in words anyone knows: "Where from", "What they read", "Main content shows". The technical name, such as LCP, is small and muted beside it.

## Layout

Everything sits in one centered column, 72rem wide, with 16px gutters and 24px from `sm`. The header is 64px tall, uses the same column and scrolls away. Adding a site is a narrower column of 42rem.

**All sites.** The big number comes first, with the change under it and who is here now at the right. Then one slab with a row per site, most visitors first. From `sm` a row is 108px tall in three columns: 13rem for the name, the line, and 9.5rem for the number, with 24px between. The dates in the footer and the rule use the same three columns, so a date is right under its day.

**One site.** Tabs, then the chart across the full width, then four panels in two columns from `lg`. Slabs are 16px apart. Live and Events are two columns of 1 to 1.15 from `lg`.

**Settings.** One slab, divided by hairlines. Each part says what it is at the left (16rem) and what you can do at the right from `lg`. Forms stop at 28rem.

**Slab padding** follows what is inside:

- 12px, and 16px from `sm`, around the chart and the event list. Their rows and tiles have padding of their own.
- 20px, and 24px from `sm`, around a panel.
- 20px, and 28px from `sm`, around a settings part.

**On a phone** a row's line goes under its name and number, at the full width. Period and Filter move under the tabs. The tabs and the panels' own tabs scroll sideways. Changes in panel rows are left out.

Breakpoints are Tailwind's: 640 and 1024. Cubby UI makes controls a step taller below `sm` and on touch screens, and text fields 16px there.

### Named Rules

**The Same Dates Rule.** All rows share one set of dates and one rule. Each line has its own height by default, and "Same scale" gives them all the same one.

**The Nothing Jumps Rule.** New numbers replace old ones in place. Meanwhile the old ones stay, at 60%. A list keeps room for its eight rows from `lg`, and `scrollbar-gutter` is stable.

## Elevation & Depth

Depth is mostly tone: grey ground, white slab. Shadows are soft and black at low opacity. They are Cubby UI's eight surface levels, unchanged except for menus in light.

### Shadow Vocabulary

- **Slab** (`--surface-shadow-combined-2`, `0 0 0 1px oklch(0 0 0 / 0.045), 0 1px 1px -0.5px oklch(0 0 0 / 0.06)`): every slab. A hairline and almost no drop.
- **Menus** (`POPUP` in `src/lib/popup.ts`, level 5 with shadow 6): popovers, selects and the theme menu. Two levels above the slabs, so they're lighter in dark. In light both are white, so the shadow has a clearer edge and reaches around all sides.
- **Sheets and dialogs** (level 5): "See all" and deleting a site.

In dark the outline gives way to a faint light edge inside, and the drops are stronger.

### Named Rules

**The One Sheet Rule.** A slab never holds another slab. Inside one, group with space, a hairline or a well.

## Shapes

Soft corners at every size, stepping from a base of 12px (`--radius`).

- **Slab** (18px, `rounded-3xl`).
- **Tile and strip** (16px, `rounded-2xl`): the chart's numbers, the code strip.
- **Event row and menu** (14px, `rounded-xl`), and the site icon in a row.
- **Control and bar** (12px, `rounded-lg`): buttons, fields, bars in a list, choices in a menu.
- **Full:** site tabs, filter chips, note flags, dots.

Data lines are 2px with round ends. The period before is 1.5px. Hairlines and the rule are 1px. The pointed-at dot is 10px with a 2px ring in the slab's color.

Icons are Hugeicons strokes, 2 wide and 2.2 for small flags. They are 16px, or 14px beside a label.

## Components

Cubby UI supplies buttons, fields, selects, switches, tabs, popovers, sheets, dialogs, tooltips, toasts and the calendar. Theme them with tokens. What follows is how they are used here, and what this app adds.

### Logo

Two lines over each other, as on the first screen: a muted one and a blue one that ends in a dot (`src/components/app-header.tsx`). The dot is ink, and turns coral over 500ms when somebody is there. The app's name stands beside it only where no site is open.

### Buttons

- **Primary:** solid ink with its label. The one thing to do: Save, Add site, Try again.
- **Secondary:** the control grey. Period, Filter and lesser actions.
- **Ghost:** no fill until hover. Add site under the list, See all, Notes and icon buttons.
- **Destructive:** a soft red to start, solid red only in the dialog, after typing the site's name.
- **States:** hover shifts the fill. Press shrinks the fill to 98% and leaves the label still. Focus is a 2px `--ring` outline. Disabled is 60% opacity.

Buttons are 36px tall, 32px for small ones and 40px for large. While something is saved the word says so: "Saving", "Adding", "Deleting".

### Site rows

A row is one link. It has the site's icon (36px, or its first letter), its name, its line and its number with the change. Under the name is the domain, "2 now" when people are there, or the note of the pointed-at day. Hover is the hover tint.

- The line's highest value is written at its point, and fades while you point.
- A flag under the line marks a day with a note.
- A site without visits says so, and links to its script.

Pointing anywhere on the lines moves the rule. A hidden range slider does the same by keyboard.

### Site tabs

Pills, 36px tall, in muted ink. The open one is solid ink. Live has the coral dot and the number of people.

### The chart

`SiteChart`, with `Plot` for the line. Three numbers at the top left choose what is drawn, and the chosen one is a solid ink tile. The three at the right only inform, and dim to 45% while you point, since they don't follow the day.

- The line is smooth and never goes above or below its neighbors (`curve`).
- The axis starts at zero and ends at a round number (`niceMax`), with five hairlines at 7% and the lowest at 20%.
- The part that is still being counted is dotted, and the text says "so far" instead of a change.
- The period before is a thin muted line with a label.
- From 3 to 7 days, a switch picks Days or Hours. In hours the dates stand under the start of each day.
- Clicking a day opens that day, and so does an hour among several days. On a phone the first tap reads it and the second opens it.
- The chart is 288px tall, 224px on a phone.

### Bar lists

A row is 36px, with its name on a soft blue bar as wide as its share of the top row. The change and the amount are at the right. Click a row to filter by it, and a small filter icon shows on hover that you can. When its filter is on, the row is semibold and keeps the icon. Event details are the same rows without the icon or the change. It gets no fill, because the chip above is the solid one. A panel shows eight rows, and "See all" opens the rest in a sheet with search.

### Filter chips

Small solid ink pills that say what they do: "Country is India". Clicking one takes it off. "Clear all" comes with the second. They come in from 95% over 200ms. They share a line with something that is always there (the site tabs, or the filter button on a phone) and scroll sideways, so the page never moves when one appears.

### Change

An arrow and a percentage in muted ink, without a plus or minus. Under half a percent is "Same". Something that wasn't there before is "New". From 1,000% it says how many times, such as "12x". It turns semibold and full ink at 50% or more, if that is at least 20 people.

### Live dot

`.live-dot` is 8px of coral. A ring spreads from it and fades, every 2.4 seconds. The dot itself stays still.

### Page speed

Each measure has a scale in three parts: blue at 55%, blue at 25%, then ink at 12%. An ink marker slides to the result. The limits stand under the scale, and the result is rated with an icon and a word.

### Code strip

The script sits in a well with a copy button. Under it, the coral dot and "Waiting for the first visit" turn into a tick and "It works" by themselves.

### Uptime

A bar for each of 90 days, blue for answered and grey for not checked. Red (`--down`) fills it from the top by how much of the day the site was down, and at least a quarter, so a short outage is seen too. Pointing at a day names it in the line under the bars. What is down right now is coral with words, "Down for 24 minutes", as everything that is happening now. When updates stop coming, the report says "Not up to date" and from when it is, and no longer that the site is up. The public status page is the same report in a narrow column, with the project's own icon and name and nothing of this app.

### Empty and failed

Say what happened and what to do next, in the place where the numbers would be: "Nobody came by in this period", "This link doesn't work anymore". What wasn't measured says "Not measured", never zero. In a narrow column that is a dash, with the words for screen readers. Numbers that didn't come say so in their own place, with "Try again" (`LoadError`), and the rest of the page keeps working.

### Motion

- **Opening a site:** its line and name travel to the site's chart and title in 420ms with `cubic-bezier(0.22, 1, 0.36, 1)`, and go back on return. The rest fades in 180ms. Only one row may have the names (`src/lib/site-morph.ts`).
- **New data:** a line bends into its next shape in 450ms. Bars change width in 500ms with `--ease-out-expo`.
- **Waiting:** numbers are asked for when you point at what shows them (`usePreload`), and a placeholder only fades in after 300ms. Another period or filter shows at once, with the old numbers at 60% until the new ones come.
- **Steps in a menu:** the filter menu slides between its two steps with `TransitionPanel` at its own 240ms, forward from the right and back from the left.
- **Pointing:** the rule and the dot follow at once, with no easing.
- **Small states:** 150 to 200ms.
- **Live events:** a new one fades in from 8px above in 400ms.

With reduced motion the lines, bars and pages change at once, and the live dot has no ring.

**The In Place Rule.** A number or label that changes while you look uses `TextMorph`. Large numbers use its `roll` mode. Not what changes as you point at a chart: that is many numbers at once and too slow to animate, so it is plain text. The first screen has no `TextMorph` of its own at all. Pointing at a day changes the numbers already there, so no tooltip covers the chart. Explanations and notes use `Hint`, which opens on hover and on a tap.

## Do's and Don'ts

### Do:

- **Do** use `Slab` and `SlabHeader` (`src/components/slab.tsx`) for a new sheet.
- **Do** use `Change` for any comparison, and say in words what it is compared with.
- **Do** use `--live-text` for words about now, and `.live-dot` beside them.
- **Do** pair every color that means something with words, an icon or weight.
- **Do** give a chart a hidden range slider and spoken values, so it works by keyboard.
- **Do** give every movement a reduced-motion version. The change still happens, without the travel.
- **Do** write numbers and dates with `src/lib/format.ts`. It uses one locale, so the server and the browser write the same.

### Don't:

- **Don't** use `--data` for a button, a link or a good result.
- **Don't** use coral for a warning, an error or decoration.
- **Don't** mark a selected row or tile with a tint.
- **Don't** color a change green or red.
- **Don't** set letter-spacing.
- **Don't** set a color on `:root` in `theme.css` without one under `.dark`.
- **Don't** put a slab inside a slab.
- **Don't** show zero for something that wasn't measured.
- **Don't** ease the rule or its dot. They belong to the pointer.
