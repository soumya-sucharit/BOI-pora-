import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getApiKey(): string {
  return process.env.GEMINI_API_KEY || '';
}

// Shared module-scope Gemini clients
const ai = new GoogleGenAI({
  apiKey: getApiKey(),
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini 3.8 TTS
const audioAi = new GoogleGenAI({
  apiKey: getApiKey(),
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini Live API (gemini-4-live-translate)
const liveAi = new GoogleGenAI({
  apiKey: getApiKey(),
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
const ALLOWED_LANG_CODES = new Set([
  'bn', 'en', 'es', 'fr', 'de', 'hi', 'ar', 'ja', 'ko', 'zh', 'pt', 'it', 'ru', 'tr', 'ur',
]);

function extractApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403') || raw.includes('API_KEY_INVALID')) {
    return { status: 403, message: 'Please check your GEMINI_API_KEY in Settings > Secrets.' };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return { status: 429, message: 'Rate limit reached. Please wait a moment and try again.' };
  }
  return { status: 500, message: raw || 'Unexpected server error.' };
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(getApiKey()) });
  });

  // Instant Word Meaning (Bangla + Simple English + Contextual + POS + US Accent IPA)
  app.post('/api/dictionary/word', async (req, res) => {
    try {
      if (!getApiKey()) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }
      const word = clampString(req.body?.word, 80);
      const sentence = clampString(req.body?.sentence, 800);
      const bookTitle = clampString(req.body?.bookTitle, 160);

      if (!word) {
        return res.status(400).json({ error: 'Word is required.' });
      }

      const prompt = [
        `Explain the English word "${word}" for a Bengali-speaking reader.`,
        sentence ? `Sentence context: "${sentence}"` : '',
        bookTitle ? `Book title (context only): "${bookTitle}"` : '',
        'Return accurate, concise, easy-to-read meanings. Use standard American English IPA pronunciation.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a concise bilingual English-to-Bangla reading dictionary. Always provide natural Bangla meaning, very simple English definition, meaning specifically in the given sentence, part of speech, and American English IPA pronunciation.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              word: { type: 'string' },
              phonetic: { type: 'string', description: 'American English IPA, e.g. /ˈwɜːrd/' },
              partOfSpeech: { type: 'string', description: 'e.g. noun, verb, adjective, adverb' },
              banglaMeaning: { type: 'string', description: 'Clear Bangla meaning(s) in Bengali script' },
              simpleEnglishMeaning: { type: 'string', description: 'Simple plain English meaning (max 20 words)' },
              contextualMeaning: { type: 'string', description: 'What it means specifically in this sentence' },
              spokenHint: { type: 'string', description: 'Easy phonetic respelling in American English, e.g. WURD' },
            },
            required: [
              'word',
              'phonetic',
              'partOfSpeech',
              'banglaMeaning',
              'simpleEnglishMeaning',
              'contextualMeaning',
              'spokenHint',
            ],
          },
        },
      });

      const text = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(text);
      return res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Full Sentence Explanation (Simple English + Bangla + Grammar Breakdown)
  app.post('/api/dictionary/sentence', async (req, res) => {
    try {
      if (!getApiKey()) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }
      const sentence = clampString(req.body?.sentence, 1400);
      const bookTitle = clampString(req.body?.bookTitle, 160);

      if (!sentence) {
        return res.status(400).json({ error: 'Sentence text is required.' });
      }

      const prompt = [
        `Explain this sentence from a book for a Bengali-speaking reader:`,
        `"${sentence}"`,
        bookTitle ? `Book title (context only): "${bookTitle}"` : '',
        'Break down key grammar structures, tense, clauses, and tricky idioms clearly.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a patient English-Bangla reading tutor. Explain sentences in very simple English, translate accurately into natural Bangla, and give a short, structured grammar breakdown.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              simpleEnglish: { type: 'string', description: 'Easy-to-understand paraphrase in simple English' },
              banglaExplanation: { type: 'string', description: 'Natural Bangla translation and meaning in Bengali script' },
              tenseAndStructure: { type: 'string', description: 'Short label like Past Perfect · Complex sentence' },
              grammarBreakdown: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    phrase: { type: 'string' },
                    role: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['phrase', 'role', 'explanation'],
                },
              },
            },
            required: ['simpleEnglish', 'banglaExplanation', 'tenseAndStructure', 'grammarBreakdown'],
          },
        },
      });

      const text = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(text);
      return res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Spoiler-Free Book Guide + Hard Words with Bangla Meanings
  app.post('/api/guide/generate', async (req, res) => {
    try {
      if (!getApiKey()) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }
      const title = clampString(req.body?.title, 200);
      const author = clampString(req.body?.author, 160);
      const sampleWords = Array.isArray(req.body?.sampleWords)
        ? req.body.sampleWords.slice(0, 40).map((w: unknown) => clampString(w, 60)).filter(Boolean)
        : [];
      const pageSnippet = clampString(req.body?.pageSnippet, 2200);

      if (!title) {
        return res.status(400).json({ error: 'Book title is required.' });
      }

      const prompt = [
        `Create a strictly SPOILER-FREE reading guide for the book "${title}"${author ? ` by ${author}` : ''}.`,
        'CRITICAL: Do NOT reveal plot twists, endings, character deaths, or major late-book surprises.',
        pageSnippet ? `Reader's current excerpt (use only for vocabulary difficulty calibration, do NOT spoil future events): ${pageSnippet}` : '',
        sampleWords.length > 0 ? `Challenging words appearing in the reader's pages: ${sampleWords.join(', ')}` : '',
        'Include 4-6 main characters (or key concepts/figures if non-fiction), 3-5 core themes, 4-6 spoiler-free reflection questions, and 10-14 hard words with Bangla meanings.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a literary companion creating warm, concise, strictly spoiler-free reading guides for Bengali-speaking readers reading English books. Never reveal endings or twists.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              overview: { type: 'string', description: 'Short spoiler-free overview (2-4 sentences)' },
              characters: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    role: { type: 'string' },
                    description: { type: 'string', description: 'Spoiler-free introduction' },
                  },
                  required: ['name', 'role', 'description'],
                },
              },
              themes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['title', 'explanation'],
                },
              },
              questions: {
                type: 'array',
                items: { type: 'string' },
                description: 'Spoiler-free reflection questions',
              },
              hardWords: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    word: { type: 'string' },
                    partOfSpeech: { type: 'string' },
                    banglaMeaning: { type: 'string' },
                    simpleEnglish: { type: 'string' },
                  },
                  required: ['word', 'partOfSpeech', 'banglaMeaning', 'simpleEnglish'],
                },
              },
            },
            required: ['overview', 'characters', 'themes', 'questions', 'hardWords'],
          },
        },
      });

      const text = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(text);
      return res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Natural American Accent Narration (Gemini 3.8 Flash Lite TTS — WAV 24kHz)
  app.post('/api/tts/narrate', async (req, res) => {
    try {
      if (!getApiKey()) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }
      const text = clampString(req.body?.text, 2400);
      const requestedVoice = clampString(req.body?.voice, 32);
      const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
      const mode = req.body?.mode === 'word' ? 'word' : 'page';

      if (!text) {
        return res.status(400).json({ error: 'Text is required for narration.' });
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style:
                  mode === 'word'
                    ? 'Clear, calm, natural American English pronunciation'
                    : 'Warm, expressive, natural American English audiobook narrator with gentle literary pacing',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: 'No audio returned by narration service.' });
      }

      return res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        voice,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  const server = http.createServer(app);

  // WebSocket bridge for Live Speech-to-Speech Translation (gemini-4-live-translate)
  const wss = new WebSocketServer({ server, path: '/api/live-translate' });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosing = false;
    let isConnecting = false;
    const pendingAudioChunks: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const connectLiveTranslate = async (targetLanguageCode: string, voiceName?: string) => {
      if (isConnecting || isClosing) return;
      if (!getApiKey()) {
        safeSend({ type: 'error', message: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }
      isConnecting = true;
      const safeTarget = ALLOWED_LANG_CODES.has(targetLanguageCode) ? targetLanguageCode : 'bn';
      const safeVoice = voiceName && ALLOWED_VOICES.has(voiceName) ? voiceName : undefined;

      try {
        if (liveSession) {
          try {
            liveSession.close();
          } catch {
            // ignore close error
          }
          liveSession = null;
        }

        const config: Record<string, unknown> = {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode: safeTarget,
            echoTargetLanguage: false,
          },
        };

        if (safeVoice) {
          config.speechConfig = {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: safeVoice } },
          };
        }

        const session = await liveAi.live.connect({
          model: 'gemini-4-live-translate',
          config: config as Parameters<typeof liveAi.live.connect>[0]['config'],
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend({ inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                safeSend({ outputTranscript: content.outputTranscription.text });
              }
              if (content?.interrupted) {
                safeSend({ interrupted: true });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ audio: part.inlineData.data });
                }
              }
            },
            onerror: (ev: ErrorEvent) => {
              console.error('Gemini Live error:', ev?.message || ev);
              safeSend({ type: 'error', message: ev?.message || 'Live translation connection error.' });
            },
            onclose: (ev: CloseEvent) => {
              if (!isClosing) {
                console.warn('Gemini Live closed unexpectedly:', ev?.code, ev?.reason);
                safeSend({
                  type: 'status',
                  status: 'closed',
                  code: ev?.code,
                  message: ev?.reason || '',
                });
              }
            },
          },
        });

        if (isClosing) {
          session.close();
          return;
        }

        liveSession = session;
        safeSend({ type: 'status', status: 'connected', targetLanguageCode: safeTarget });

        while (pendingAudioChunks.length > 0 && liveSession) {
          const chunk = pendingAudioChunks.shift();
          if (chunk) {
            try {
              liveSession.sendRealtimeInput({
                audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
              });
            } catch (sendErr) {
              console.error('Failed flushing queued audio chunk:', sendErr);
            }
          }
        }
      } catch (err) {
        console.error('Gemini Live connect failed:', err);
        const { message } = extractApiError(err);
        safeSend({ type: 'error', message });
      } finally {
        isConnecting = false;
      }
    };

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          targetLanguageCode?: string;
          voiceName?: string;
          audio?: string;
        };

        if (msg.type === 'config') {
          void connectLiveTranslate(msg.targetLanguageCode || 'bn', msg.voiceName);
          return;
        }

        if (msg.type === 'stop') {
          if (liveSession) {
            try {
              liveSession.close();
            } catch {
              // ignore
            }
            liveSession = null;
          }
          pendingAudioChunks.length = 0;
          safeSend({ type: 'status', status: 'stopped' });
          return;
        }

        if (typeof msg.audio === 'string' && msg.audio.length > 0) {
          if (liveSession) {
            try {
              liveSession.sendRealtimeInput({
                audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
              });
            } catch (sendErr) {
              console.error('Live sendRealtimeInput failed:', sendErr);
            }
          } else {
            // Buffer briefly while connecting (cap queue)
            if (pendingAudioChunks.length < 25) {
              pendingAudioChunks.push(msg.audio);
            }
          }
        }
      } catch {
        safeSend({ type: 'error', message: 'Invalid message format.' });
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      pendingAudioChunks.length = 0;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Boi Pora server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
