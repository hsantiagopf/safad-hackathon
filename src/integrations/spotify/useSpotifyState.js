import { useSyncExternalStore } from 'react';
import { getSpotifyState, subscribeSpotify } from './store.js';

export function useSpotifyState() {
  return useSyncExternalStore(subscribeSpotify, getSpotifyState, getSpotifyState);
}
