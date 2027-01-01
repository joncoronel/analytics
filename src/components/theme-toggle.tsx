import { ComputerIcon, Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/cubby-ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/cubby-ui/dropdown-menu'
import { POPUP } from '@/lib/popup'

type Theme = 'system' | 'light' | 'dark'
const THEMES = [
  ['system', 'Same as device', ComputerIcon],
  ['light', 'Light', Sun03Icon],
  ['dark', 'Dark', Moon02Icon],
] as const

/** Runs before the page is painted, so it never flashes in the other theme. */
export const THEME_SCRIPT = `(()=>{const q=matchMedia('(prefers-color-scheme: dark)');let c;const f=(v)=>{let t=c=v||c;try{t=t||localStorage.getItem('theme')}catch{}document.documentElement.classList.toggle('dark',t==='dark'||(t!=='light'&&q.matches))};f();q.addEventListener('change',()=>f());window.applyTheme=f})()`

declare global {
  interface Window {
    applyTheme?: (theme?: Theme) => void
  }
}

// A browser that blocks site data throws here. The theme then lasts until the next page load.
function readTheme() {
  try {
    return (localStorage.getItem('theme') as Theme | null) ?? 'system'
  } catch {
    return 'system'
  }
}
function keepTheme(value: Theme) {
  try {
    localStorage.setItem('theme', value)
  } catch {}
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('system')
  useEffect(() => setTheme(readTheme()), [])
  const choose = (value: Theme) => {
    setTheme(value)
    keepTheme(value)
    window.applyTheme?.(value)
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Theme" />}>
        <HugeiconsIcon icon={Sun03Icon} className="dark:hidden" strokeWidth={2} />
        <HugeiconsIcon icon={Moon02Icon} className="hidden dark:block" strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent {...POPUP} align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={(value) => choose(value as Theme)}>
          {THEMES.map(([value, label, icon]) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <HugeiconsIcon icon={icon} strokeWidth={2} />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
