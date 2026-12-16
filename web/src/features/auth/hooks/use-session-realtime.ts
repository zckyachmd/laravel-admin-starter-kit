import { useRealtimeChannel, type RealtimeTransport } from '@/lib/realtime/use-realtime';

export function useSessionRealtime(transport: RealtimeTransport, channel: string | undefined,
  expireSession?: () => void, recheckSession?: () => void) {
  return useRealtimeChannel(transport, channel ? {
    name: channel,
    endpoint: '/api/v1/auth/session/broadcast-auth',
    event: 'session.revoked',
    onEvent: () => expireSession?.(),
    onReady: recheckSession,
    onRejected: (status) => { if (status === 401) expireSession?.(); else recheckSession?.(); },
  } : undefined);
}
