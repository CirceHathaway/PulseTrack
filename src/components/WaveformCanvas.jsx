/*Play/Pausa/Stop, progreso, velocidad y transposición */
import { useEffect, useRef } from 'react';
import { formatTime } from '../utils/textUtils';

export function WaveformCanvas({
  peaks = [],
  duration = 0,
  currentTime = 0,
  loopEnabled = false,
  loopA = 0,
  loopB = 0,
  sections = [],
  onSeek,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(100, rect.width);
    const h = Math.max(60, rect.height);
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Fondo sutil de rejilla
    ctx.fillStyle = '#060a10';
    ctx.fillRect(0, 0, w, h);

    if (loopEnabled && duration > 0 && loopB > loopA) {
      const x1 = (loopA / duration) * w;
      const x2 = (loopB / duration) * w;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
      ctx.fillRect(x1, 0, 2, h);
      ctx.fillRect(x2 - 2, 0, 2, h);
    }

    const bars = peaks.length ? peaks : new Array(100).fill(0.18);
    const step = w / bars.length;
    const playRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const playX = playRatio * w;
    const midY = h / 2;

    bars.forEach((amp, i) => {
      const x = i * step + step * 0.18;
      const bw = Math.max(1.5, step * 0.64);
      const bh = Math.max(4, amp * (h * 0.72));
      const played = x <= playX;
      ctx.fillStyle = played ? '#22d3ee' : 'rgba(226, 232, 240, 0.25)';
      ctx.fillRect(x, midY - bh / 2, bw, bh);
    });

    // Cursor
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(playX - 1, 0, 2, h);
  }, [peaks, duration, currentTime, loopEnabled, loopA, loopB]);

  const handleClick = (e) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek?.(ratio * duration);
  };

  return (
    <div className="waveform-wrap">
      {sections.length > 0 && duration > 0 && (
        <div className="section-markers">
          {sections.map((sec) => {
            const leftPct = Math.max(0, Math.min(96, (sec.time / duration) * 100));
            return (
              <button
                key={sec.id}
                className="marker-pill"
                style={{ left: `${leftPct}%` }}
                onClick={() => onSeek?.(sec.time)}
                title={`${sec.label} (${formatTime(sec.time)})`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>
      )}

      <canvas
        ref={canvasRef}
        className="waveform-canvas"
        onClick={handleClick}
        title="Hacé clic para saltar a cualquier punto"
      />

      <div className="waveform-scale">
        <span>{formatTime(currentTime)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}
