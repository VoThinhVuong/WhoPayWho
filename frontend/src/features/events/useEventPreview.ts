import { useQuery } from '@tanstack/react-query'
import { groupApi } from '@/shared/api'
import type { Schema } from './eventSchema'

export function useEventPreview(group: string, body?: Schema['CreateEventRequest']) {
  return useQuery({
    queryKey: ['event-preview', group, body],
    enabled: !!body,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!body) throw new Error('Missing preview input')
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 350)
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer)
            reject(signal.reason)
          },
          { once: true },
        )
      })
      return groupApi(group, signal).preview(body)
    },
  })
}
