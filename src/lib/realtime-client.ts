import { createRealtimeClient } from '@neon/realtime/client'

export const realtimeClient = createRealtimeClient({
  url:
    import.meta.env.VITE_NEON_REALTIME_URL ||
    'https://ep-weathered-leaf-bhjtwu7z.rt.c-10.eu-central-1.aws.neon.tech/',
})
