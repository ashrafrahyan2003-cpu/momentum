import { Capacitor, registerPlugin } from '@capacitor/core'

interface MomentumGooglePlugin {
  getAccessToken(options: { clientId: string; kind: 'drive' | 'calendar' }): Promise<{ accessToken: string }>
}

const plugin = registerPlugin<MomentumGooglePlugin>('MomentumGoogle')

export async function nativeGoogleAccessToken(clientId: string, kind: 'drive' | 'calendar') {
  if (!Capacitor.isNativePlatform()) return undefined
  const result = await plugin.getAccessToken({ clientId, kind })
  return result.accessToken
}
