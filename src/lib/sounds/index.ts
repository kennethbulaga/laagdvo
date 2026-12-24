import { useSyncExternalStore } from 'react';
import { error005Sound } from '@/lib/sounds/error-005';
import { notificationPopSound } from '@/lib/sounds/notification-pop';
import { select004Sound } from '@/lib/sounds/select-004';
import {
  playSound,
  preloadSounds,
  unlockAudio,
} from '@/lib/sounds/sound-engine';
import { successChimeSound } from '@/lib/sounds/success-chime';

const STORAGE_KEY = 'laagdvo_sound_muted';
const ALL_SOUND_URIS = [
  select004Sound.dataUri,
  notificationPopSound.dataUri,
  successChimeSound.dataUri,
  error005Sound.dataUri,
] as const;

const listeners = new Set<() => void>();
let mutedCache: boolean | null = null;
let warmListenersBound = false;

function readMuted(): boolean {
  if (mutedCache !== null) return mutedCache;
  if (typeof window === 'undefined') return false;
  try {
    mutedCache = window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    mutedCache = false;
  }
  return mutedCache;
}

/**
 * Unlocks AudioContext and pre-decodes buffers on pointerdown/keydown (50-100ms before click)
 * so the first click on load or after returning from an idle tab plays immediately.
 */
function ensureWarmListeners(): void {
  if (warmListenersBound || typeof window === 'undefined') return;
  warmListenersBound = true;

  const warm = () => {
    if (readMuted()) return;
    unlockAudio();
    preloadSounds(ALL_SOUND_URIS);
  };

  window.addEventListener('pointerdown', warm, { capture: true, passive: true });
  window.addEventListener('keydown', warm, { capture: true, passive: true });
}

ensureWarmListeners();

export function isSoundMuted(): boolean {
  return readMuted();
}

export function setSoundMuted(next: boolean): void {
  mutedCache = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage quota / private mode errors
    }
  }
  listeners.forEach((cb) => cb());
}

export function toggleSoundMuted(): boolean {
  const next = !readMuted();
  setSoundMuted(next);
  return next;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSoundMuted(): boolean {
  return useSyncExternalStore(subscribe, readMuted, () => false);
}

function playSafe(dataUri: string, volume: number, playbackRate = 1): void {
  if (typeof window === 'undefined' || readMuted()) return;
  void playSound(dataUri, { volume, playbackRate }).catch(() => {
    // Ignore browser autoplay restrictions when triggered outside a user gesture
  });
}

export function playTap(): void {
  playSafe(select004Sound.dataUri, 0.3);
}

export function playOpen(): void {
  playSafe(notificationPopSound.dataUri, 0.25);
}

export function playSuccess(): void {
  playSafe(successChimeSound.dataUri, 0.32);
}

export function playError(): void {
  playSafe(error005Sound.dataUri, 0.28);
}
