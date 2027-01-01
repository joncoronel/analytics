// Opening a site makes its row's line grow into the site's big chart, and back. The browser
// does that for elements with the same view transition name, which only one may have at a time:
// the row that was clicked, or the one you come back to.
let last: string | null = null

export const lastSite = () => last
export const rememberSite = (siteId: string) => {
  last = siteId
}

/** Before React has rendered anything, so the browser sees the names when it takes its picture. */
export function markForMorph(row: HTMLElement) {
  for (const element of document.querySelectorAll<HTMLElement>('[data-morph]')) {
    element.style.viewTransitionName = row.contains(element) ? element.dataset.morph! : ''
  }
  // The dot under the pointer would be stretched along with the line.
  for (const dot of row.querySelectorAll<HTMLElement>('[data-pointed]')) dot.style.visibility = 'hidden'
}
