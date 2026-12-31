import { AsyncLocalStorage } from 'node:async_hooks';
import type { VerifiedAuthUser } from './supabaseAdmin.ts';

interface RequestAuthStore {
  user: VerifiedAuthUser | null;
}

const authStorage = new AsyncLocalStorage<RequestAuthStore>();

export function runWithAuthUser<T>(user: VerifiedAuthUser | null, fn: () => T): T {
  return authStorage.run({ user }, fn);
}

export function getCurrentAuthUser(): VerifiedAuthUser | null {
  return authStorage.getStore()?.user ?? null;
}
