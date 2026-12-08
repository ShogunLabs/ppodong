import { useSyncExternalStore } from 'react';
import type { PayFlow } from '../domain/status';

/**
 * Pay flows live outside React so switching names or screens mid-payment cannot reset one
 * and offer a second Pay.
 */
const flows = new Map<string, PayFlow>();
const running = new Set<string>();
const listeners = new Set<() => void>();
const IDLE: PayFlow = { kind: 'idle' };

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function runFlow(key: string, task: (emit: (flow: PayFlow) => void) => Promise<void>): void {
  if (running.has(key)) return;
  running.add(key);
  void task((flow) => {
    flows.set(key, flow);
    listeners.forEach((listener) => listener());
  }).finally(() => running.delete(key));
}

export function usePayFlow(key: string): PayFlow {
  return useSyncExternalStore(subscribe, () => flows.get(key) ?? IDLE);
}
