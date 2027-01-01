import type { SurfaceLevel } from '@/lib/cubby-ui/elevated'

/** For every menu and popover. Cubby UI puts them on level 3, where our slabs already are, so they'd blend in. */
export const POPUP = { level: 5, shadowLevel: 6 } satisfies Record<string, SurfaceLevel>
