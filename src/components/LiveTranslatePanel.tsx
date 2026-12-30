import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Volume2, X } from 'lucide-react';
import {
  computeRmsLevel,
  PcmStreamPlayer,
  resampleFloat32ToBase64Pcm16,
} from '../lib/pcmAudio';

interface LiveTranslatePanelProps {
  onClose: () => void;
}

const TARGET_LANGUAGES = [
  { code: 'bn', label: 'Bangla (বাংলা)' },
  { code: 'en', label: 'English (US)' },
  { code: 'hi', label: 'Hindi' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'ar', label: 'Arabic' },
  { code: 'de', label: 'German' },
  { code: 'ja', label: 'Japanese' },
];

const PRESET_VOICES = [
  { id: '', label: 'Mirror speaker voice' },
  { id: 'Kore', label: 'Kore (Warm)' },
  { id: 'Zephyr', label: 'Zephyr (Calm)' },
  { id: 'Puck', label: 'Puck (Clear)' },
  { id: 'Charon', label: 'Charon (Deep)' },
];

function formatMicError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name || '');
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Microphone permission was blocked. Allow microphone access in your browser or site settings, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone was found on this device. Connect a mic and try again.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Your microphone is busy in another app. Close other audio apps and try again.';
    }
  }
  return err instanceof Error
    ? err.message
    : 'Could not start microphone for live speech translation.';
}

export const LiveTranslatePanel: React.FC<LiveTranslatePanelProps> = ({ onClose }) => {
  const [targetLang, setTargetLang] = useState('bn');
  const [voiceName, setVoiceName] = useState('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const playerRef = useRef<PcmStreamPlayer | null>(null);
  const isActiveRef = useRef(false);
  const hasErrorRef = useRef(false);
  const lastLevelUpdateRef = useRef(0);

  const cleanupResources = (nextStatus?: 'idle' | 'error') => {
    isActiveRef.current = false;
    setMicLevel(0);

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // ignore
      }
      silentGainRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
        ws.close();
      } catch {
        // ignore
      }
    }
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    if (nextStatus) {
      setStatus(nextStatus);
    }
  };

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, []);

  const startSession = async () => {
    setError(null);
    setInputTranscript('');
    setOutputTranscript('');
    setStatus('connecting');
    hasErrorRef.current = false;
    isActiveRef.current = true;

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not support microphone capture here. Open the app over HTTPS in Chrome, Safari, or Edge.');
      setStatus('error');
      isActiveRef.current = false;
      return;
    }

    try {
      // Create & resume both AudioContexts SYNCHRONOUSLY inside the click gesture
      // so Safari, iOS, and Chrome never leave them suspended.
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inputCtx = new AudioCtx();
      inputCtxRef.current = inputCtx;
      void inputCtx.resume().catch(() => undefined);

      const player = new PcmStreamPlayer();
      player.ensureContext();
      playerRef.current = player;

      // Request microphone stream
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!isActiveRef.current) {
        for (const t of mediaStream.getTracks()) t.stop();
        cleanupResources('idle');
        return;
      }
      streamRef.current = mediaStream;

      // Ensure input context is running after permission prompt
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume().catch(() => undefined);
      }

      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const wsUrl = `${protocol}://${window.location.host}/api/live-translate`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const startMicCapture = () => {
        if (!isActiveRef.current || !inputCtxRef.current || !streamRef.current) return;
        const ctx = inputCtxRef.current;
        const source = ctx.createMediaStreamSource(streamRef.current);
        sourceNodeRef.current = source;

        const processor = ctx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        // Route through a muted GainNode so onaudioprocess fires without raw speaker feedback
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0;
        silentGainRef.current = silentGain;

        processor.onaudioprocess = (ev) => {
          if (!isActiveRef.current) return;
          const channelData = ev.inputBuffer.getChannelData(0);

          const now = performance.now();
          if (now - lastLevelUpdateRef.current > 70) {
            lastLevelUpdateRef.current = now;
            setMicLevel(computeRmsLevel(channelData));
          }

          if (wsRef.current?.readyState === WebSocket.OPEN) {
            const pcmBase64 = resampleFloat32ToBase64Pcm16(channelData, ctx.sampleRate, 16000);
            wsRef.current.send(JSON.stringify({ audio: pcmBase64 }));
          }
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(ctx.destination);
      };

      ws.onopen = () => {
        if (!isActiveRef.current) return;
        ws.send(
          JSON.stringify({
            type: 'config',
            targetLanguageCode: targetLang,
            voiceName: voiceName || undefined,
          })
        );
        try {
          startMicCapture();
        } catch (captureErr) {
          hasErrorRef.current = true;
          setError(formatMicError(captureErr));
          cleanupResources('error');
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            status?: string;
            message?: string;
            code?: number;
            inputTranscript?: string;
            outputTranscript?: string;
            audio?: string;
            interrupted?: boolean;
          };

          if (msg.type === 'status' && msg.status === 'connected') {
            setStatus('live');
          } else if (msg.type === 'status' && msg.status === 'closed') {
            if (isActiveRef.current && !hasErrorRef.current) {
              hasErrorRef.current = true;
              setError(
                msg.message
                  ? `Translation session closed: ${msg.message}`
                  : 'Live translation session disconnected. Please tap Start to reconnect.'
              );
              cleanupResources('error');
            }
          } else if (msg.type === 'error') {
            hasErrorRef.current = true;
            setError(msg.message || 'Live translation error.');
            cleanupResources('error');
          }
          if (msg.inputTranscript) {
            setInputTranscript((prev) => `${prev} ${msg.inputTranscript}`.trim().slice(-600));
          }
          if (msg.outputTranscript) {
            setOutputTranscript((prev) => `${prev} ${msg.outputTranscript}`.trim().slice(-600));
          }
          if (msg.interrupted && playerRef.current) {
            playerRef.current.interrupt();
          }
          if (msg.audio && playerRef.current) {
            playerRef.current.enqueueBase64Pcm(msg.audio);
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onerror = () => {
        hasErrorRef.current = true;
        setError('Could not connect to live translation service. Check your connection and try again.');
        cleanupResources('error');
      };

      ws.onclose = (ev) => {
        if (!hasErrorRef.current && isActiveRef.current) {
          hasErrorRef.current = true;
          const detail = ev.reason ? ` (${ev.reason})` : ev.code && ev.code !== 1000 ? ` (code ${ev.code})` : '';
          setError(`Live translation connection closed${detail}. Please try again.`);
          cleanupResources('error');
        }
      };
    } catch (err) {
      hasErrorRef.current = true;
      setError(formatMicError(err));
      cleanupResources('error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Live Speech Translation"
    >
      <div className="glass-surface-strong w-full sm:max-w-lg rounded-t-[32px] sm:rounded-[30px] overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="glass-grab-handle" />
        </div>
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#1F1A14]/8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#1F1A14]">
              Live Translation
            </h2>
            <p className="text-xs text-[#64584A] mt-0.5">
              Real-time speech-to-speech translation while reading
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              cleanupResources('idle');
              onClose();
            }}
            aria-label="Close live translation"
            className="glass-btn min-h-[40px] min-w-[40px] rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="translate-target" className="block text-xs text-[#64584A] mb-1">
                Translate speech into
              </label>
              <select
                id="translate-target"
                value={targetLang}
                disabled={status === 'live' || status === 'connecting'}
                onChange={(e) => setTargetLang(e.target.value)}
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-[#1F1A14] disabled:opacity-60"
              >
                {TARGET_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="translate-voice" className="block text-xs text-[#64584A] mb-1">
                Voice output
              </label>
              <select
                id="translate-voice"
                value={voiceName}
                disabled={status === 'live' || status === 'connecting'}
                onChange={(e) => setVoiceName(e.target.value)}
                className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-[#1F1A14] disabled:opacity-60"
              >
                {PRESET_VOICES.map((v) => (
                  <option key={v.id || 'mirror'} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-[#7A3E2E]/10 border border-[#7A3E2E]/25 px-4 py-3 text-xs text-[#5C291B] leading-relaxed"
            >
              {error}
            </div>
          )}

          {/* Transcript panes */}
          <div className="space-y-3">
            <div className="glass-inset rounded-2xl p-4 min-h-[76px]">
              <div className="flex items-center justify-between gap-3 mb-1.5">
                <p className="text-[11px] text-[#64584A]">
                  {status === 'live' ? 'Heard · Listening' : 'Heard'}
                </p>
                {status === 'live' && (
                  <div className="w-20 h-1.5 rounded-full bg-[#1F1A14]/10 overflow-hidden" aria-label="Microphone input level">
                    <div
                      className="h-full rounded-full bg-[#1F1A14]/75 transition-transform duration-75 origin-left"
                      style={{ transform: `scaleX(${Math.max(0.06, micLevel)})` }}
                    />
                  </div>
                )}
              </div>
              <p className="text-sm text-[#1F1A14] leading-relaxed">
                {inputTranscript ||
                  (status === 'connecting'
                    ? 'Connecting microphone...'
                    : status === 'live'
                    ? 'Speak clearly into your microphone...'
                    : 'Press Start and speak aloud.')}
              </p>
            </div>
            <div className="glass-inset rounded-2xl p-4 min-h-[84px] ring-1 ring-white/40">
              <div className="flex items-center gap-1.5 text-[11px] text-[#8C6A3B] mb-1">
                <Volume2 className="w-3 h-3" />
                <span>Translated audio & transcript</span>
              </div>
              <p className="font-bn text-base text-[#1F1A14] leading-relaxed">
                {outputTranscript || 'Live translation will appear and speak here.'}
              </p>
            </div>
          </div>

          {/* Primary Mic Toggle */}
          <div className="flex flex-col items-center gap-2 pt-1">
            {status === 'live' || status === 'connecting' ? (
              <button
                type="button"
                onClick={() => cleanupResources('idle')}
                className="min-h-[52px] px-8 rounded-full bg-[#7A3E2E] text-[#F4EDE0] text-sm font-medium inline-flex items-center gap-2.5 cursor-pointer"
              >
                {status === 'connecting' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MicOff className="w-4 h-4" />
                )}
                <span>{status === 'connecting' ? 'Connecting...' : 'Stop Translating'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startSession()}
                className="glass-cta-dark min-h-[52px] px-8 rounded-full text-sm font-medium inline-flex items-center gap-2.5 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>{status === 'error' ? 'Try Again' : 'Start Live Translation'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
