import { hueFromId } from './format'

const WASHES = ['avatar-clay', 'avatar-moss', 'avatar-slate', 'avatar-plum'] as const

export type AvatarWash = (typeof WASHES)[number]

/** Deterministic editorial wash for a user, group or conversation id. */
export function avatarWash(id: string | null | undefined): AvatarWash {
  return WASHES[hueFromId(id || 'ripple') % WASHES.length]
}
