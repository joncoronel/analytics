---
version: 1
slug: "src-routes-index-tsx"
primary_target: "src/routes/index.tsx"
related_targets: []
---

# Dashboard

- **Scope:** the whole signed-in app (all sites, one site, settings) and the public shared page
- **Mode:** Operate
- **Audience:** the owner at a desk, phone for quick checks; visitors of a share link
- **Job:** see in seconds whether any site changed, and find out why in a minute
- **Constraints:** Cubby UI, Allo, light and dark by the system's setting, reduced motion, `docs/backend.md`

## Direction contract

**THESIS:** Every site on one shared timeline. Point at a day and the whole page answers for that day. Refuses the grid of site cards, each a separate little chart with its own dates.

**OWN-WORLD:** The owner's own Cubby UI look, chosen by them from four on December 31, 2026, after a green one they didn't like: light grey ground, white slabs with large soft corners, near-black ink for text and controls. Sky blue is data and nothing else. Coral is what is alive right now and nothing else. One family, Allo, with size and weight doing the work. Dark: Cubby UI's near-black ground, slabs a step lighter.

**STORY:** The owner sees how all sites are doing, notices the one that moved, opens it, and clicks a source, page or country until the reason is clear.

**FIRST VIEWPORT:** Slim header with the name, period and settings. One large readout: visitors over all sites and the change. Below it, one slab with a row per site: name and people there now at the left, its line in the middle on dates shared by all rows, visitors and change at the right. One vertical rule crosses all rows at the pointed-at day, and every number morphs to it. "Add site" closes the list.

**FORM:** Shared timeline, number 4 of 7, chosen by the owner from the three dealt (seed:a8e97a04287ecdd6)

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Signature move: a row's line grows into the big chart of the site it opens.
