import { useQueryClient, type FetchQueryOptions } from '@tanstack/react-query'

/** For a button that shows other numbers: asks for them when it's pointed at, so they're there on the click. */
export function usePreload() {
  const queryClient = useQueryClient()
  return (query: FetchQueryOptions<any, any, any, any>) => {
    const load = () => void queryClient.prefetchQuery(query)
    return { onPointerEnter: load, onFocus: load }
  }
}
