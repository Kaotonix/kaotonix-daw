"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioEngine,
  type StemManifestTrack,
  type TrackMixState,
} from "@/lib/audioEngine";
import { TrackRow } from "@/components/TrackRow";

type StemDisplayTrack = StemManifestTrack & {
  waveColor: string;
};

const STEMS: StemDisplayTrack[] = [
  {
    id: "drums",
    name: "Drums",
    file: "/audio-stems/drums.wav",
    waveColor: "rgba(255, 184, 110, 0.72)",
  },
  {
    id: "bass",
    name: "Bass",
    file: "/audio-stems/bass.wav",
    waveColor: "rgba(145, 182, 255, 0.72)",
  },
  {
    id: "chords",
    name: "Chords",
    file: "/audio-stems/chords.wav",
    waveColor: "rgba(146, 214, 153, 0.72)",
  },
  {
    id: "vox-chops",
    name: "Vox Chops",
    file: "/audio-stems/vox_chops.wav",
    waveColor: "rgba(249, 164, 213, 0.72)",
  },
  {
    id: "vox-fx",
    name: "Vox FX",
    file: "/audio-stems/vox_fx.wav",
    waveColor: "rgba(252, 198, 232, 0.74)",
  },
  {
    id: "bells-flutes",
    name: "Bells and Flutes",
    file: "/audio-stems/bells_and_flutes.wav",
    waveColor: "rgba(249, 232, 148, 0.74)",
  },
  {
    id: "synths-violins",
    name: "Synths and Violins",
    file: "/audio-stems/synths_and_violins.wav",
    waveColor: "rgba(195, 156, 123, 0.72)",
  },
  {
    id: "textures-effects",
    name: "Textures and Effects",
    file: "/audio-stems/textures_and_effects.wav",
    waveColor: "rgba(247, 173, 173, 0.72)",
  },
  {
    id: "verb",
    name: "Verb",
    file: "/audio-stems/verb.wav",
    waveColor: "rgba(128, 219, 211, 0.74)",
  },
];

const INITIAL_STATES: TrackMixState[] = STEMS.map((track) => ({
  id: track.id,
  muted: false,
  solo: false,
}));

function formatClock(seconds: number): string {
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function StemMixer() {
  const engineRef = useRef<AudioEngine | null>(null);
  const rafRef = useRef<number | null>(null);

  const [mixStates, setMixStates] = useState<TrackMixState[]>(INITIAL_STATES);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [peaksMap, setPeaksMap] = useState<Record<string, number[]>>({});

  useEffect(() => {
    const engine = new AudioEngine(STEMS);
    engineRef.current = engine;

    const bootstrap = async () => {
      setLoading(true);
      setError(null);

      try {
        await engine.load();

        const nextPeaks = STEMS.reduce<Record<string, number[]>>((acc, track) => {
          acc[track.id] = engine.getWavePeaks(track.id);
          return acc;
        }, {});

        setPeaksMap(nextPeaks);
        setDuration(engine.getDuration());
        setReady(engine.getReady());
      } catch {
        setError("Unable to load one or more audio stems.");
      } finally {
        setLoading(false);
      }
    };

    void bootstrap();

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      engine.stop();
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) {
      return;
    }

    engine.applyMixStates(mixStates);
  }, [mixStates]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !playing) {
      return;
    }

    const update = () => {
      const nextTime = engine.getCurrentTime();
      setCurrentTime(nextTime);
      rafRef.current = requestAnimationFrame(update);
    };

    rafRef.current = requestAnimationFrame(update);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [playing, duration]);

  const hasSolo = useMemo(() => mixStates.some((state) => state.solo), [mixStates]);

  const progressPercent = duration > 0 ? Math.min(currentTime / duration, 1) : 0;

  const togglePlay = async () => {
    const engine = engineRef.current;
    if (!engine || !ready) {
      return;
    }

    if (!playing) {
      await engine.play(mixStates);
      setPlaying(true);
      return;
    }

    engine.pause();
    setPlaying(false);
  };

  const resetSong = () => {
    const engine = engineRef.current;
    if (!engine) {
      return;
    }

    engine.stop();
    setPlaying(false);
    setCurrentTime(0);
  };

  const toggleMute = (id: string) => {
    setMixStates((states) =>
      states.map((state) =>
        state.id === id ? { ...state, muted: !state.muted } : state,
      ),
    );
  };

  const toggleSolo = (id: string) => {
    setMixStates((states) =>
      states.map((state) =>
        state.id === id ? { ...state, solo: !state.solo } : state,
      ),
    );
  };

  const seekToRatio = (ratio: number) => {
    const engine = engineRef.current;
    if (!engine || !ready || duration <= 0) {
      return;
    }

    const nextTime = Math.min(duration, Math.max(0, ratio * duration));
    void engine.seek(nextTime, mixStates);
    setCurrentTime(nextTime);
  };

  return (
    <section className="mixer-shell">
      <button
        type="button"
        onClick={togglePlay}
        className="play-button"
        disabled={!ready || loading}
      >
        {playing ? "Pause" : "Play"}
      </button>

      <div className="player-card">
        <div className="transport-row">
          <p className="transport-time">
            {formatClock(currentTime)} / {formatClock(duration)}
          </p>
          <button type="button" className="reset-button" onClick={resetSong}>
            Reset
          </button>
        </div>

        {loading ? (
          <div className="status-text is-loading" role="status" aria-live="polite">
            <p>Loading stems...</p>
            <p className="status-hint">Usually takes about 15 seconds!</p>
          </div>
        ) : null}
        {error ? <p className="status-text is-error">{error}</p> : null}

        <div className="tracks-panel">
          <div className="playhead-lane" aria-hidden="true">
            <div
              className="playhead"
              style={{ left: `${(progressPercent * 100).toFixed(3)}%` }}
            />
          </div>
          {STEMS.map((track) => {
            const state = mixStates.find((item) => item.id === track.id)!;
            const audible = hasSolo ? state.solo : !state.muted;

            return (
              <TrackRow
                key={track.id}
                name={track.name}
                muted={state.muted}
                solo={state.solo}
                audible={audible}
                peaks={peaksMap[track.id] ?? []}
                waveColor={track.waveColor}
                onSeek={seekToRatio}
                onToggleMute={() => toggleMute(track.id)}
                onToggleSolo={() => toggleSolo(track.id)}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
