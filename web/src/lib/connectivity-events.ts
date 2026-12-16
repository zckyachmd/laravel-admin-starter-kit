// Read-only consumers may refresh after this event; it does not verify a session.
export const connectionRestoredEvent = 'health:connection-restored';

// This is evidence to recheck app reachability, not a browser-offline event.
export const apiServiceFailureEvent = 'health:api-service-failure';
