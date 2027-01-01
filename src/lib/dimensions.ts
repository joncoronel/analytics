import type { Dimension, Filter } from '@/server/query'
import { country, place } from './format'

type Words = {
  /** Above a list, and when picking a filter. */
  title: string
  /** In a filter: "Country is Germany". */
  one: string
  /** What an empty value means. */
  unknown: string
  /** What the list says when there is nothing in it. */
  none: string
}

export const DIMENSIONS: Record<Dimension, Words> = {
  source: { title: 'Sources', one: 'Source', unknown: 'Direct', none: 'No sources yet' },
  channel: { title: 'Channels', one: 'Channel', unknown: 'Direct', none: 'No channels yet' },
  referrer: { title: 'Referrers', one: 'Referrer', unknown: 'None', none: 'No other site links here yet' },
  campaign: { title: 'Campaigns', one: 'Campaign', unknown: 'No campaign', none: 'No campaigns yet. Add utm_campaign to a link to see it here' },
  medium: { title: 'Mediums', one: 'Medium', unknown: 'No medium', none: 'No mediums yet' },
  term: { title: 'Terms', one: 'Term', unknown: 'No term', none: 'No terms yet' },
  content: { title: 'Contents', one: 'Content', unknown: 'No content', none: 'No contents yet' },
  page: { title: 'Pages', one: 'Page', unknown: '/', none: 'No page views in this period' },
  entry: { title: 'First pages', one: 'First page', unknown: '/', none: 'No visits in this period' },
  exit: { title: 'Last pages', one: 'Last page', unknown: '/', none: 'No visits in this period' },
  missing_page: { title: 'Missing', one: 'Missing page', unknown: '/', none: 'No missing pages. Every link worked' },
  country: { title: 'Countries', one: 'Country', unknown: 'Unknown', none: 'No visits in this period' },
  region: { title: 'Regions', one: 'Region', unknown: 'Unknown', none: 'No visits in this period' },
  city: { title: 'Cities', one: 'City', unknown: 'Unknown', none: 'No visits in this period' },
  device: { title: 'Devices', one: 'Device', unknown: 'Unknown', none: 'No visits in this period' },
  browser: { title: 'Browsers', one: 'Browser', unknown: 'Unknown', none: 'No visits in this period' },
  os: { title: 'Systems', one: 'System', unknown: 'Unknown', none: 'No visits in this period' },
  event: { title: 'Events', one: 'Event', unknown: 'Unnamed', none: 'No events in this period' },
}

/** The three events the script sends by itself. */
const EVENT_NAMES = new Map([
  ['outbound', 'Link to another site'],
  ['download', 'Download'],
  ['404', 'Missing page'],
])

export function valueLabel(dimension: Dimension | 'property', value: string): { name: string; rest?: string } {
  if (dimension === 'property') return { name: value }
  if (!value) return { name: DIMENSIONS[dimension].unknown }
  if (dimension === 'country') return { name: country(value) }
  if (dimension === 'city' || dimension === 'region') return place(value)
  if (dimension === 'device') return { name: value.charAt(0).toUpperCase() + value.slice(1) }
  if (dimension === 'event') {
    // A map, because anyone can send an event with any name, such as "constructor".
    const name = EVENT_NAMES.get(value)
    return name ? { name, rest: value } : { name: value }
  }
  return { name: value }
}

/** Lists that show other words than the server has, such as "Germany" for DE. */
const TRANSLATED: Dimension[] = ['source', 'channel', 'country', 'region', 'city', 'device', 'browser', 'os', 'event']
export const isTranslated = (dimension: Dimension) => TRANSLATED.includes(dimension)

/** Whether a value is what somebody searches for, going by what they see. */
export function matches(dimension: Dimension, value: string, search: string) {
  const { name, rest = '' } = valueLabel(dimension, value)
  return `${name} ${rest}`.toLowerCase().includes(search.toLowerCase())
}

const OPERATORS = { is: 'is', is_not: 'is not', contains: 'contains', contains_not: "doesn't contain" }
export function filterWords(filter: Filter) {
  const values = filter.values.map((value) => valueLabel(filter.dimension, value).name)
  return {
    subject: filter.dimension === 'property' ? filter.key : DIMENSIONS[filter.dimension].one,
    operator: OPERATORS[filter.operator],
    values: values.length > 2 ? `${values.slice(0, 2).join(', ')} and ${values.length - 2} more` : values.join(' or '),
  }
}
