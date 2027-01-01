import type { toast } from '@/components/ui/cubby-ui/toast/toast'

// Messages are rare and their code is large, so it's only loaded for the first one.
const load = () => import('@/components/ui/cubby-ui/toast/toast')

export const message = {
  success: (...words: Parameters<typeof toast.success>) => void load().then(({ toast }) => toast.success(...words)),
  error: (...words: Parameters<typeof toast.error>) => void load().then(({ toast }) => toast.error(...words)),
}
