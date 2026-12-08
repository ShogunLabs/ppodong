import { useSyncExternalStore } from 'react';

export type Route = { name: 'home' } | { name: 'new' } | { name: 'bill'; payload: string };

function parseRoute(hash: string): Route {
  if (hash === '#/new') return { name: 'new' };
  if (hash.startsWith('#/b/')) return { name: 'bill', payload: hash.slice('#/b/'.length) };
  return { name: 'home' };
}

const subscribe = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash));
}
