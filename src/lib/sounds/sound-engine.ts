let audioContext: AudioContext | null = null;
const bufferCache = new Map<string, AudioBuffer>();
const decodeInFlight = new Map<string, Promise<AudioBuffer>>();

export function getAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  return audioContext;
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {
      // Ignore if called outside a user gesture
    });
  }
}

export async function decodeAudioData(dataUri: string): Promise<AudioBuffer> {
  const cached = bufferCache.get(dataUri);
  if (cached) return cached;

  const pending = decodeInFlight.get(dataUri);
  if (pending) return pending;

  const ctx = getAudioContext();
  const base64 = dataUri.split(",")[1];
  if (!base64) {
    throw new Error("Invalid audio data URI");
  }
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const promise = ctx.decodeAudioData(bytes.buffer.slice(0)).then((buffer) => {
    bufferCache.set(dataUri, buffer);
    decodeInFlight.delete(dataUri);
    return buffer;
  });
  decodeInFlight.set(dataUri, promise);
  return promise;
}

export function preloadSounds(dataUris: readonly string[]): void {
  for (const uri of dataUris) {
    if (!bufferCache.has(uri) && !decodeInFlight.has(uri)) {
      void decodeAudioData(uri).catch(() => {
        decodeInFlight.delete(uri);
      });
    }
  }
}

export interface PlaySoundOptions {
  volume?: number;
  playbackRate?: number;
  onEnd?: () => void;
}

export interface SoundPlayback {
  stop: () => void;
}

function startBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  options: PlaySoundOptions
): SoundPlayback {
  const { volume = 1, playbackRate = 1, onEnd } = options;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();

  source.buffer = buffer;
  source.playbackRate.value = playbackRate;
  gain.gain.value = volume;

  source.connect(gain);
  gain.connect(ctx.destination);

  source.onended = () => {
    onEnd?.();
  };

  source.start(0);

  return {
    stop: () => {
      try {
        source.stop();
      } catch {
        // No-op if already stopped.
      }
    },
  };
}

export async function playSound(
  dataUri: string,
  options: PlaySoundOptions = {}
): Promise<SoundPlayback> {
  const ctx = getAudioContext();
  const cached = bufferCache.get(dataUri);

  // Fast synchronous path when already unlocked and decoded (zero click latency)
  if (ctx.state === "running" && cached) {
    return startBuffer(ctx, cached, options);
  }

  if (ctx.state === "suspended") {
    await ctx.resume();
  }

  const buffer = cached ?? (await decodeAudioData(dataUri));
  return startBuffer(ctx, buffer, options);
}
