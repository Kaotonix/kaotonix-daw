"use client";

import { useState } from "react";
import type { CSSProperties } from "react";

type TrackRowProps = {
  name: string;
  muted: boolean;
  solo: boolean;
  audible: boolean;
  peaks: number[];
  waveColor: string;
  onSeek: (ratio: number) => void;
  onToggleMute: () => void;
  onToggleSolo: () => void;
};

function buildPath(peaks: number[]): string {
  if (peaks.length === 0) {
    return "";
  }

  const scaled = peaks.map((value) => Math.min(1, Math.pow(value, 0.68) * 1.45));

  const topPoints = scaled.map((value, index) => {
    const x = (index / (peaks.length - 1)) * 100;
    const y = 50 - value * 50;
    return `${x},${y}`;
  });

  const bottomPoints = [...scaled].reverse().map((value, index) => {
    const x = ((peaks.length - 1 - index) / (peaks.length - 1)) * 100;
    const y = 50 + value * 50;
    return `${x},${y}`;
  });

  return `M ${topPoints[0]} L ${topPoints.join(" L ")} L ${bottomPoints.join(
    " L ",
  )} Z`;
}

export function TrackRow({
  name,
  muted,
  solo,
  audible,
  peaks,
  waveColor,
  onSeek,
  onToggleMute,
  onToggleSolo,
}: TrackRowProps) {
  const [isScrubbing, setIsScrubbing] = useState(false);
  const waveformPath = buildPath(peaks);

  const seekFromClientX = (clientX: number, element: HTMLButtonElement) => {
    const rect = element.getBoundingClientRect();
    const ratio = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
    onSeek(Math.min(1, Math.max(0, ratio)));
  };

  return (
    <div
      className={`track-row ${audible ? "is-audible" : "is-muted"}`}
      style={{ "--track-wave": waveColor } as CSSProperties}
    >
      <div className="track-controls">
        <p className="track-name">{name}</p>
        <div className="track-buttons">
          <button
            type="button"
            className={`mini-button ${muted ? "is-active-mute" : ""}`}
            onClick={onToggleMute}
          >
            Mute
          </button>
          <button
            type="button"
            className={`mini-button ${solo ? "is-active-solo" : ""}`}
            onClick={onToggleSolo}
          >
            Solo
          </button>
        </div>
      </div>
      <button
        type="button"
        className="wave-slot"
        onClick={(event) => {
          seekFromClientX(event.clientX, event.currentTarget);
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          setIsScrubbing(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          seekFromClientX(event.clientX, event.currentTarget);
        }}
        onPointerMove={(event) => {
          if (!isScrubbing) {
            return;
          }
          seekFromClientX(event.clientX, event.currentTarget);
        }}
        onPointerUp={(event) => {
          setIsScrubbing(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={(event) => {
          setIsScrubbing(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        aria-label={`Seek playback using ${name} waveform`}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {waveformPath ? <path d={waveformPath} className="waveform-shape" /> : null}
        </svg>
      </button>
    </div>
  );
}
