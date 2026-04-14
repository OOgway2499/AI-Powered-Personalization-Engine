// API key is now hardcoded in claude.ts (NVIDIA NIM).
// This module is kept as a no-op stub so nothing breaks at import time.
export function getApiKey(): string { return '' }
export function hasApiKey(): boolean { return true }
export function useApiKey() {
  return { key: '', save: () => {}, clear: () => {}, isSet: true }
}
