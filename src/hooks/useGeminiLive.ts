import { useCallback, useEffect, useRef, useState } from 'react';
import { LanguageCode, LiteracyLevel } from '../types/clinical';

export type VoiceState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error';

interface UseGeminiLiveOptions {
  language: LanguageCode;
  literacy: LiteracyLevel;
  speakingRate: number;
  onUserTranscript: (text: string) => void;
  onAssistantTranscript: (text: string) => void;
  onTurnComplete?: () => void;
}

function float32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export function useGeminiLive(options: UseGeminiLiveOptions) {
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [activeEngine, setActiveEngine] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isMuted, setIsMuted] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef(false);
  const speakingRateRef = useRef(options.speakingRate);
  const callbacksRef = useRef(options);

  callbacksRef.current = options;
  speakingRateRef.current = options.speakingRate;
  isMutedRef.current = isMuted;

  const stopPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
  }, []);

  const disconnect = useCallback(() => {
    stopPlayback();
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }
    analyserRef.current = null;
    setVoiceState('idle');
    setActiveEngine('');
  }, [stopPlayback]);

  const playPcmChunk = useCallback((base64: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }
    const int16 = base64ToInt16(base64);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 0x8000;
    }
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.max(0.75, Math.min(1.5, speakingRateRef.current));
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration / source.playbackRate.value;
    activeSourcesRef.current.add(source);
    setVoiceState('speaking');

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
        setVoiceState('listening');
      }
    };
  }, []);

  const connect = useCallback(async () => {
    disconnect();
    setErrorMessage('');
    setVoiceState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 128;
      analyserRef.current = analyser;

      const src = inputCtx.createMediaStreamSource(stream);
      src.connect(analyser);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      src.connect(processor);
      processor.connect(inputCtx.destination);

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/live?lang=${encodeURIComponent(
        callbacksRef.current.language
      )}&literacy=${encodeURIComponent(callbacksRef.current.literacy)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      processor.onaudioprocess = (e) => {
        if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
        const pcmBase64 = float32ToInt16Base64(e.inputBuffer.getChannelData(0));
        ws.send(JSON.stringify({ type: 'audio', data: pcmBase64 }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            setActiveEngine(msg.engine || 'Gemini 4 Live API');
            setVoiceState('listening');
          } else if (msg.type === 'audio' && msg.data) {
            playPcmChunk(msg.data);
          } else if (msg.type === 'input_transcript' && msg.text) {
            callbacksRef.current.onUserTranscript(msg.text);
          } else if (msg.type === 'output_transcript' && msg.text) {
            callbacksRef.current.onAssistantTranscript(msg.text);
          } else if (msg.type === 'interrupted') {
            stopPlayback();
            setVoiceState('listening');
          } else if (msg.type === 'turn_complete') {
            callbacksRef.current.onTurnComplete?.();
          } else if (msg.type === 'error') {
            setErrorMessage(msg.message || 'Live voice connection error.');
            setVoiceState('error');
          } else if (msg.type === 'closed') {
            disconnect();
          }
        } catch {
          // ignore malformed msg
        }
      };

      ws.onerror = () => {
        setErrorMessage('Live WebSocket could not connect. Use mic dictation or text mode as fallback.');
        setVoiceState('error');
      };
    } catch (err: unknown) {
      disconnect();
      setErrorMessage(
        err instanceof Error
          ? `Microphone unavailable: ${err.message}`
          : 'Microphone access was denied.'
      );
      setVoiceState('error');
    }
  }, [disconnect, playPcmChunk, stopPlayback]);

  const interrupt = useCallback(() => {
    stopPlayback();
    setVoiceState(wsRef.current?.readyState === WebSocket.OPEN ? 'listening' : 'idle');
  }, [stopPlayback]);

  useEffect(() => {
    return () => disconnect();
  }, [disconnect]);

  return {
    voiceState,
    activeEngine,
    errorMessage,
    isMuted,
    setIsMuted,
    connect,
    disconnect,
    interrupt,
    analyserRef,
  };
}
