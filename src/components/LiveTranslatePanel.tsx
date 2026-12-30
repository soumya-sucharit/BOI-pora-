import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Volume2, X } from 'lucide-react';
import { float32ToBase64Pcm16, PcmStreamPlayer } from '../lib/pcmAudio';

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

export const LiveTranslatePanel: React.FC<LiveTranslatePanelProps> = ({ onClose }) => {
  const [targetLang, setTargetLang] = useState('bn');
  const [voiceName, setVoiceName] = useState('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<PcmStreamPlayer | null>(null);
  const isActiveRef = useRef(false);

  const stopSession = () => {
    isActiveRef.current = false;
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    setStatus('idle');
  };

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, []);

  const startSession = async () => {
    setError(null);
    setInputTranscript('');
    setOutputTranscript('');
    setStatus('connecting');
    isActiveRef.current = true;

    try {
      // Request microphone capture at 16kHz PCM
      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isActiveRef.current) {
        for (const t of mediaStream.getTracks()) t.stop();
        return;
      }
      streamRef.current = mediaStream;

      const player = new PcmStreamPlayer();
      player.ensureContext();
      playerRef.current = player;

      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${protocol}://${window.location.host}/api/live-translate`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'config',
            targetLanguageCode: targetLang,
            voiceName: voiceName || undefined,
          })
        );

        const inputCtx = new AudioContext({ sampleRate: 16000 });
        inputCtxRef.current = inputCtx;
        const source = inputCtx.createMediaStreamSource(mediaStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          if (!isActiveRef.current || ws.readyState !== WebSocket.OPEN) return;
          const pcmBase64 = float32ToBase64Pcm16(ev.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: pcmBase64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            status?: string;
            message?: string;
            inputTranscript?: string;
            outputTranscript?: string;
            audio?: string;
            interrupted?: boolean;
          };

          if (msg.type === 'status' && msg.status === 'connected') {
            setStatus('live');
          } else if (msg.type === 'error') {
            setError(msg.message || 'Live translation error.');
            setStatus('error');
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
        setError('Could not connect to live translation service.');
        setStatus('error');
      };

      ws.onclose = () => {
        if (isActiveRef.current) {
          stopSession();
        }
      };
    } catch (err) {
      stopSession();
      setError(
        err instanceof Error
          ? err.message
          : 'Microphone permission is required for live speech translation.'
      );
      setStatus('error');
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
              stopSession();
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
              className="rounded-2xl bg-[#7A3E2E]/10 border border-[#7A3E2E]/25 px-4 py-3 text-xs text-[#5C291B]"
            >
              {error}
            </div>
          )}

          {/* Transcript panes */}
          <div className="space-y-3">
            <div className="glass-inset rounded-2xl p-4 min-h-[76px]">
              <p className="text-[11px] text-[#64584A] mb-1">Heard</p>
              <p className="text-sm text-[#1F1A14] leading-relaxed">
                {inputTranscript || (status === 'live' ? 'Listening to your microphone...' : 'Press Start and speak aloud.')}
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
                onClick={stopSession}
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
                <span>Start Live Translation</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
