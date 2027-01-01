# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
One person: the owner, who builds many small web apps (skillpeep, Yoink X, Cubby UI and more to come) and wants to know how each is doing. Mostly at a desk, with the phone for quick checks. They know analytics tools well, and came from OpenPanel.

Second: people who get a share link to one site's numbers. They don't sign in, and may never have seen the app.

## Product Purpose
Web analytics the owner runs themselves, for all their projects, for years. It opens on every site at a glance: how each is doing, and which one stands out. From there, one site opens up in full. Success is knowing in seconds whether something changed, and finding out why in a minute.

## Positioning
Runs on the owner's own Cloudflare account, with one small database per site. No cookies, no consent banner, and no price per event.

## Operating Context
- A glance at all sites comes first. Digging into one site, and watching a launch live, follow from it.
- Opened many times a week, often for less than a minute.
- Reports and alerts also come by email.

## Capabilities and Constraints
- Everything a screen can use is listed in `docs/backend.md`: periods, comparison, filters, lists, events with properties, revenue, page speed, live view, notes, share links, settings, CSV export.
- Visitors are counted per day without cookies. Someone who comes back another day is a new visitor, so there is no retention.
- Countries are codes. An empty value means unknown, or a direct visit for sources.
- Out of scope: funnels, replays, heatmaps.
- Sign-in is Cloudflare Access, in front of the app. There is no sign-in screen to design.
- Name: "Analytics" for now. It may change, so it's set in one place.

## Brand Commitments
- Cubby UI components, the owner's own library, which may be remixed here.
- Set in Allo, as skillpeep and Yoink X are.
- Text Morph where a text or number changes in place.
- Small interactions that feel good, and never too much.

## Evidence on Hand
No real traffic yet. Demonstration data is made up and must never ship as real.

## Product Principles
- The glance comes first. What changed is clear before anything is clicked.
- Every number leads somewhere: click it, and everything else answers for it.
- Motion explains what changed. It never makes anyone wait.
- Honest numbers: what wasn't measured is said, not shown as zero.

## Accessibility & Inclusion
Keyboard and screen reader use, light and dark, and reduced motion are supported. Meaning never rests on color alone.
