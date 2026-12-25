import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, RotateCcw, Trash2, Send, AlertCircle } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { VoiceNoteDraft } from '../../firebase/firestoreService';
import {
  MAX_VOICE_DURATION_SECONDS,
  VOICE_RECORDING_BITRATE,
  blobToBase64,
  formatVoiceDuration,
  pickSupportedRecorderMimeType,
  sanitizeAudioMimeType,
  validateVoiceNotePayload,
} from '../../utils/voiceNote';

interface VoiceNoteRecorderProps {
  label?: string;
  draft?: VoiceNoteDraft | null;
  onChange?: (draft: VoiceNoteDraft | null) => void;
  onSend?: (draft: VoiceNoteDraft) => Promise<void>;
  sendLabel?: string;
  disabled?: boolean;
  compact?: boolean;
}

export const VoiceNoteRecorder: React.FC<VoiceNoteRecorderProps> = ({
  label,
  draft: controlledDraft,
  onChange,
  onSend,
  sendLabel,
  disabled = false,
  compact = false,
}) => {
  const { t, language } = useApp();
  const isSendMode = typeof onSend === 'function';

  const [internalDraft, setInternalDraft] = useState<VoiceNoteDraft | null>(null);
  const currentDraft = controlledDraft !== undefined ? controlledDraft : internalDraft;

  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [caption, setCaption] = useState(currentDraft?.caption ?? '');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const mountedRef = useRef(true);

  const updateDraft = (next: VoiceNoteDraft | null) => {
    if (controlledDraft === undefined) {
      setInternalDraft(next);
    }
    onChange?.(next);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (currentDraft?.caption !== undefined && currentDraft.caption !== caption) {
      setCaption(currentDraft.caption);
    }
    if (!currentDraft && previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDraft]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const stopStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        stopStream();
        setRecording(false);
      }
    } else {
      stopStream();
      setRecording(false);
    }
  };

  const handleStartRecording = async () => {
    setError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(t('micUnsupported'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedRecorderMimeType((m) =>
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported(m)
          : false
      );

      const options: MediaRecorderOptions = {
        audioBitsPerSecond: VOICE_RECORDING_BITRATE,
      };
      if (mimeType) {
        options.mimeType = mimeType;
      }

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, options);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      recorderRef.current = recorder;
      elapsedRef.current = 0;
      setElapsed(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const recordedDuration = Math.max(1, elapsedRef.current);
        const resolvedMime = sanitizeAudioMimeType(
          recorder.mimeType || mimeType || 'audio/webm'
        );
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        chunksRef.current = [];
        stopStream();

        if (!mountedRef.current) return;
        setRecording(false);

        try {
          const base64 = await blobToBase64(blob);
          const validation = validateVoiceNotePayload({
            audioBase64: base64,
            mimeType: resolvedMime,
            durationSeconds: recordedDuration,
          });
          if (!validation.ok) {
            setError(validation.reason);
            return;
          }
          if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
          }
          const nextUrl = URL.createObjectURL(blob);
          setPreviewUrl(nextUrl);
          updateDraft({
            audioBase64: base64,
            mimeType: resolvedMime,
            durationSeconds: recordedDuration,
            caption: caption.trim(),
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to save audio recording.');
        }
      };

      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsed(elapsedRef.current);
        if (elapsedRef.current >= MAX_VOICE_DURATION_SECONDS) {
          handleStopRecording();
        }
      }, 1000);
    } catch (err) {
      stopStream();
      setRecording(false);
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
        setError(t('micDenied'));
      } else {
        setError(t('micDenied'));
      }
    }
  };

  const handleClear = () => {
    setError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setElapsed(0);
    elapsedRef.current = 0;
    setCaption('');
    updateDraft(null);
  };

  const handleCaptionChange = (val: string) => {
    setCaption(val);
    if (currentDraft) {
      updateDraft({ ...currentDraft, caption: val });
    }
  };

  const handleSend = async () => {
    if (!onSend || !currentDraft) return;
    setSending(true);
    setError(null);
    try {
      await onSend({
        ...currentDraft,
        caption: caption.trim(),
      });
      handleClear();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send voice note.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] ${compact ? 'p-3' : 'p-3.5'} space-y-2.5`}>
      {label && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#52606D] flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5 text-[#1E4E79]" />
            <span>{label}</span>
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[#7B8794]">
            max {formatVoiceDuration(MAX_VOICE_DURATION_SECONDS)}
          </span>
        </div>
      )}

      {!recording && !currentDraft && (
        <button
          type="button"
          disabled={disabled || sending}
          onClick={() => void handleStartRecording()}
          className="w-full min-h-[44px] px-4 rounded-lg border border-[#1E4E79] bg-white text-[#1E4E79] text-sm font-semibold hover:bg-[#F0F5F9] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Mic className="w-4 h-4" />
          <span>{t('recordVoice')}</span>
        </button>
      )}

      {recording && (
        <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#B91C1C] animate-pulse shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold text-[#B91C1C] truncate">
              {t('listening')}
            </span>
            <span className="font-mono text-xs font-bold tabular-nums text-[#991B1B] shrink-0">
              {formatVoiceDuration(elapsed)} / {formatVoiceDuration(MAX_VOICE_DURATION_SECONDS)}
            </span>
          </div>
          <button
            type="button"
            onClick={handleStopRecording}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] flex items-center gap-1.5 shrink-0"
          >
            <Square className="w-3.5 h-3.5" fill="currentColor" />
            <span>{t('stopRecording')}</span>
          </button>
        </div>
      )}

      {!recording && currentDraft && (
        <div className="space-y-2.5">
          {previewUrl && (
            <div className="flex items-center gap-2.5">
              <audio controls preload="metadata" src={previewUrl} className="w-full h-10" />
              <span className="font-mono text-xs tabular-nums text-[#52606D] shrink-0">
                {formatVoiceDuration(currentDraft.durationSeconds)}
              </span>
            </div>
          )}

          <input
            type="text"
            maxLength={240}
            value={caption}
            onChange={(e) => handleCaptionChange(e.target.value)}
            placeholder={t('voiceCaptionPlaceholder')}
            className="w-full min-h-[38px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs text-[#182026]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled || sending}
                onClick={() => {
                  handleClear();
                  void handleStartRecording();
                }}
                className="min-h-[38px] px-3 rounded-lg border border-[#CBD2D9] bg-white text-xs font-medium text-[#182026] hover:bg-[#F0F5F9] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('reRecord')}</span>
              </button>
              <button
                type="button"
                disabled={disabled || sending}
                onClick={handleClear}
                className="min-h-[38px] px-3 rounded-lg border border-[#E2E6EC] bg-white text-xs font-medium text-[#52606D] hover:text-[#B91C1C] hover:bg-red-50 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('removeVoice')}</span>
              </button>
            </div>

            {isSendMode && (
              <button
                type="button"
                disabled={disabled || sending}
                onClick={() => void handleSend()}
                className="min-h-[40px] px-4 rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sending
                    ? t('loading')
                    : sendLabel || (language === 'ta' ? 'குரல் அனுப்பு' : 'Send Voice Note')}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-[#B91C1C] flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};
