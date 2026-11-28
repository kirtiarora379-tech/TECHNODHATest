import type { SessionTokens } from '../types/auth';
import { cartDraft } from './cartDraft';
import { secureStorage } from './secureStorage';

let generation = 0;
let tokens: SessionTokens | null = null;
let storageQueue: Promise<unknown> = Promise.resolve();

function withStorage<T>(operation: () => Promise<T>): Promise<T> {
  const next = storageQueue.then(operation);
  storageQueue = next.catch(() => {});
  return next;
}

export class SessionEndedError extends Error {}

export function requireCurrentSession(expectedGeneration: number) {
  if (expectedGeneration !== generation) {
    throw new SessionEndedError();
  }
}

export function getSession() {
  return { generation, tokens };
}

export function restoreTokens(expectedGeneration: number) {
  return withStorage(async () => {
    requireCurrentSession(expectedGeneration);
    const stored = await secureStorage.read();
    requireCurrentSession(expectedGeneration);
    tokens = stored;
    return stored;
  });
}

export function stageTokens(next: SessionTokens, expectedGeneration: number) {
  requireCurrentSession(expectedGeneration);
  tokens = next;
}

export function saveTokens(next: SessionTokens, expectedGeneration: number) {
  return withStorage(async () => {
    requireCurrentSession(expectedGeneration);
    await secureStorage.save(next);
    stageTokens(next, expectedGeneration);
  });
}

export function clearSession() {
  generation += 1;
  tokens = null;
  return withStorage(async () => {
    try {
      await secureStorage.clear();
    } finally {
      await cartDraft.clear();
    }
  });
}
