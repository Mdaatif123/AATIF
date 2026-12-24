import { useEffect, useRef } from 'react';
import { VoiceState } from '../hooks/useGeminiLive';

interface VoiceWaveformProps {
  state: VoiceState;
  analyserRef?: React.RefObject<AnalyserNode | null>;
  darkMode: boolean;
}

const STATE_LABELS: Record<VoiceState, string> = {
  idle: 'Ready for text or voice',
  connecting: 'Connecting to Gemini Live...',
  listening: 'Listening — speak naturally',
  thinking: 'Analyzing clinical evidence...',
  speaking: 'Speaking response',
  error: 'Live voice unavailable — fallback active',
};

export function VoiceWaveform({ state, analyserRef, darkMode }: VoiceWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const freq = new Uint8Array(64);
    let phase = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let energy = 0;
      const analyser = analyserRef?.current;
      if (analyser && state === 'listening') {
        analyser.getByteFrequencyData(freq);
        let sum = 0;
        for (let i = 0; i < freq.length; i++) sum += freq[i];
        energy = sum / (freq.length * 255);
      } else if (state === 'speaking') {
        energy = 0.28 + Math.sin(phase * 1.9) * 0.12;
      } else if (state === 'thinking' || state === 'connecting') {
        energy = 0.12;
      } else {
        energy = 0.025;
      }

      const barCount = 44;
      const gap = 4;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      const accentColor =
        state === 'error'
          ? '#dc2626'
          : state === 'speaking'
            ? darkMode
              ? '#60a5fa'
              : '#1d4ed8'
            : darkMode
              ? '#14b8a6'
              : '#0f766e';

      const baseColor = darkMode ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.22)';

      for (let i = 0; i < barCount; i++) {
        const norm = Math.abs(i - barCount / 2) / (barCount / 2);
        const envelope = 1 - norm * norm * 0.75;
        let amp = energy;

        if (analyser && state === 'listening') {
          const idx = Math.min(freq.length - 1, Math.floor((i / barCount) * freq.length * 0.85));
          amp = Math.max(0.04, (freq[idx] / 255) * 0.95);
        } else if (state === 'speaking' || state === 'thinking' || state === 'connecting') {
          amp = Math.max(
            0.05,
            energy * envelope * (0.65 + 0.35 * Math.sin(phase * 2.2 + i * 0.45))
          );
        } else {
          amp = 0.045 + 0.02 * Math.sin(phase + i * 0.3);
        }

        const barH = Math.max(3, Math.min(h - 6, amp * (h - 6)));
        const x = i * (barW + gap);
        const y = (h - barH) / 2;

        ctx.fillStyle = state === 'idle' ? baseColor : accentColor;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 2);
        ctx.fill();
      }

      phase += state === 'speaking' ? 0.14 : state === 'thinking' ? 0.09 : 0.03;
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [state, analyserRef, darkMode]);

  return (
    <div className="flex items-center gap-3 w-full">
      <canvas
        ref={canvasRef}
        width={300}
        height={36}
        className="h-9 flex-1 min-w-0"
        aria-label="Live audio waveform visualizer"
      />
      <span
        className={`text-xs font-medium whitespace-nowrap shrink-0 ${
          state === 'error'
            ? 'text-red-700 dark:text-red-400'
            : state === 'listening' || state === 'speaking'
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        {STATE_LABELS[state]}
      </span>
    </div>
  );
}
