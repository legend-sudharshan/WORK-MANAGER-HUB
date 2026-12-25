import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_VOICE_BASE64_LENGTH,
  formatVoiceDuration,
  isAllowedAudioMimeType,
  pickSupportedRecorderMimeType,
  sanitizeAudioMimeType,
  validateVoiceNotePayload,
} from './voiceNote.ts';

test('sanitizeAudioMimeType preserves allowed codec MIME strings and falls back safely', () => {
  assert.equal(sanitizeAudioMimeType('audio/webm;codecs=opus'), 'audio/webm;codecs=opus');
  assert.equal(sanitizeAudioMimeType('AUDIO/MP4'), 'audio/mp4');
  assert.equal(sanitizeAudioMimeType('text/html'), 'audio/webm');
  assert.equal(sanitizeAudioMimeType(''), 'audio/webm');
});

test('isAllowedAudioMimeType checks base MIME type regardless of codec parameters', () => {
  assert.equal(isAllowedAudioMimeType('audio/webm;codecs=opus'), true);
  assert.equal(isAllowedAudioMimeType('audio/ogg;codecs=opus'), true);
  assert.equal(isAllowedAudioMimeType('audio/mp4'), true);
  assert.equal(isAllowedAudioMimeType('application/javascript'), false);
  assert.equal(isAllowedAudioMimeType(null), false);
});

test('pickSupportedRecorderMimeType picks first supported recorder format', () => {
  const picked = pickSupportedRecorderMimeType((mime) => mime === 'audio/mp4' || mime === 'audio/ogg');
  assert.equal(picked, 'audio/mp4');
  assert.equal(pickSupportedRecorderMimeType(() => false), '');
});

test('formatVoiceDuration formats seconds as MM:SS safely', () => {
  assert.equal(formatVoiceDuration(0), '00:00');
  assert.equal(formatVoiceDuration(9.9), '00:09');
  assert.equal(formatVoiceDuration(60), '01:00');
  assert.equal(formatVoiceDuration(-5), '00:00');
  assert.equal(formatVoiceDuration(Number.NaN), '00:00');
});

test('validateVoiceNotePayload enforces size, format, and duration bounds', () => {
  const validAudio = 'A'.repeat(200);
  assert.deepEqual(
    validateVoiceNotePayload({ audioBase64: validAudio, mimeType: 'audio/webm;codecs=opus', durationSeconds: 12 }),
    { ok: true }
  );

  assert.equal(
    validateVoiceNotePayload({ audioBase64: 'short', mimeType: 'audio/webm', durationSeconds: 1 }).ok,
    false
  );
  assert.equal(
    validateVoiceNotePayload({
      audioBase64: 'A'.repeat(MAX_VOICE_BASE64_LENGTH + 1),
      mimeType: 'audio/webm',
      durationSeconds: 59,
    }).ok,
    false
  );
  assert.equal(
    validateVoiceNotePayload({ audioBase64: validAudio, mimeType: 'video/mp4', durationSeconds: 10 }).ok,
    false
  );
  assert.equal(
    validateVoiceNotePayload({ audioBase64: validAudio, mimeType: 'audio/webm', durationSeconds: 150 }).ok,
    false
  );
});
