import { useEffect, useRef } from 'react';
import type { AssistantStatus } from '../types/nova';

interface VoiceWaveformProps {
  status: AssistantStatus;
  theme: 'dark' | 'light';
  sampleWaveform: () => { bars: number[]; level: number };
}

export function VoiceWaveform({
  status,
  theme,
  sampleWaveform,
}: VoiceWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;

    const barCount = 36;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const centerY = height / 2;
      const gap = width / (barCount - 1);
      const barWidth = Math.max(2, Math.min(4, gap * 0.44));

      const { bars, level } =
        status === 'listening' ? sampleWaveform() : { bars: [], level: 0 };

      const accent =
        status === 'listening'
          ? theme === 'dark'
            ? '#38BDF8'
            : '#0284C7'
          : status === 'responding'
            ? theme === 'dark'
              ? '#60A5FA'
              : '#2563EB'
            : status === 'error' || status === 'permission-needed'
              ? theme === 'dark'
                ? '#F87171'
                : '#DC2626'
              : theme === 'dark'
                ? '#334155'
                : '#CBD5E1';

      for (let i = 0; i < barCount; i++) {
        const distFromCenter = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const envelope = Math.cos(distFromCenter * Math.PI * 0.5);

        let amp = 0.08;
        if (status === 'listening') {
          const sampleIdx = Math.min(
            bars.length - 1,
            Math.floor(distFromCenter * Math.max(0, bars.length - 1)),
          );
          const sampleVal = bars.length ? bars[sampleIdx] ?? 0 : 0;
          const wave = prefersReducedMotion
            ? 0.45
            : Math.sin(phase * 1.8 + i * 0.45) * 0.14 + 0.18;
          amp = Math.max(0.12, (sampleVal * 0.9 + level * 0.35 + wave) * envelope);
        } else if (status === 'responding') {
          const wave = prefersReducedMotion
            ? 0.5
            : Math.sin(phase * 2.2 + i * 0.38) * 0.35 + 0.42;
          amp = Math.max(0.12, wave * envelope);
        } else if (status === 'processing') {
          const wave = prefersReducedMotion
            ? 0.25
            : Math.sin(phase * 3.1 + i * 0.55) * 0.22 + 0.26;
          amp = Math.max(0.1, wave * envelope);
        } else {
          amp = 0.08 + 0.06 * envelope;
        }

        const barHeight = Math.max(3, Math.min(height - 10, amp * height * 0.88));
        const x = i * gap - barWidth / 2;
        const y = centerY - barHeight / 2;

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, barWidth / 2);
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        phase += status === 'listening' ? 0.09 : 0.05;
        rafId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [sampleWaveform, status, theme]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-16 sm:h-20 block"
      aria-hidden="true"
    />
  );
}
