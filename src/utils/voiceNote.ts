/**
 * Pure helpers for recording, validating, formatting, and safely converting task voice notes.
 */

export const MAX_VOICE_DURATION_SECONDS = 60;
export const MAX_VOICE_BASE64_LENGTH = 450_000;
export const VOICE_RECORDING_BITRATE = 24_000;

const ALLOWED_BASE_AUDIO_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/mpeg',
  'audio/x-m4a',
]);

export function sanitizeAudioMimeType(raw: string | null | undefined): string {
  const cleaned = (raw || '').trim().toLowerCase();
  const base = cleaned.split(';')[0].trim();
  if (ALLOWED_BASE_AUDIO_TYPES.has(base)) {
    return cleaned.length <= 80 ? cleaned : base;
  }
  return 'audio/webm';
}

export function isAllowedAudioMimeType(raw: string | null | undefined): boolean {
  const cleaned = (raw || '').trim().toLowerCase();
  const base = cleaned.split(';')[0].trim();
  return ALLOWED_BASE_AUDIO_TYPES.has(base);
}

export function pickSupportedRecorderMimeType(
  isTypeSupported: (mime: string) => boolean
): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const candidate of candidates) {
    try {
      if (isTypeSupported(candidate)) return candidate;
    } catch {
      // Ignore probe failure
    }
  }
  return '';
}

export function formatVoiceDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function validateVoiceNotePayload(input: {
  audioBase64: string;
  mimeType: string;
  durationSeconds: number;
}): { ok: true } | { ok: false; reason: string } {
  const b64 = (input.audioBase64 || '').trim();
  if (b64.length < 100) {
    return { ok: false, reason: 'Recording is too short. Hold/record for at least 1 second.' };
  }
  if (b64.length > MAX_VOICE_BASE64_LENGTH) {
    return {
      ok: false,
      reason: 'Voice note is too large. Please keep recordings under 60 seconds.',
    };
  }
  if (!isAllowedAudioMimeType(input.mimeType)) {
    return { ok: false, reason: 'Unsupported audio format from this browser.' };
  }
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 0 || input.durationSeconds > 120) {
    return { ok: false, reason: 'Invalid voice note duration.' };
  }
  return { ok: true };
}

export function base64ToAudioBlob(base64: string, mimeType: string): Blob {
  const clean = base64.replace(/^data:[^;]+;base64,/, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: sanitizeAudioMimeType(mimeType) });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}
