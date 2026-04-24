export type StemManifestTrack = {
  id: string;
  name: string;
  file: string;
};

export type TrackMixState = {
  id: string;
  muted: boolean;
  solo: boolean;
};

type LoadedTrack = StemManifestTrack & {
  buffer: AudioBuffer;
  gainNode: GainNode;
  peaks: number[];
};

export class AudioEngine {
  private context: AudioContext | null = null;
  private destination: GainNode | null = null;
  private loadedTracks: LoadedTrack[] = [];
  private sources = new Map<string, AudioBufferSourceNode>();
  private isReady = false;
  private isPlaying = false;
  private startAt = 0;
  private pauseOffset = 0;
  private duration = 0;
  private readonly tracks: StemManifestTrack[];

  constructor(tracks: StemManifestTrack[]) {
    this.tracks = tracks;
  }

  private normalizeOffset(time: number): number {
    if (this.duration <= 0) {
      return Math.max(0, time);
    }

    const wrapped = ((time % this.duration) + this.duration) % this.duration;
    // Avoid exact duration-edge starts for source.start offset.
    return Math.min(wrapped, Math.max(0, this.duration - 0.001));
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new window.AudioContext();
      this.destination = this.context.createGain();
      this.destination.connect(this.context.destination);
    }

    return this.context;
  }

  async load(): Promise<void> {
    if (this.isReady) {
      return;
    }

    const context = this.ensureContext();

    const loaded = await Promise.all(
      this.tracks.map(async (track) => {
        const response = await fetch(track.file);
        if (!response.ok) {
          throw new Error(`Failed loading ${track.file}`);
        }

        const data = await response.arrayBuffer();
        const decoded = await context.decodeAudioData(data.slice(0));
        const gainNode = context.createGain();
        gainNode.connect(this.destination!);

        return {
          ...track,
          buffer: decoded,
          gainNode,
          peaks: this.createPeaks(decoded),
        };
      }),
    );

    this.loadedTracks = loaded;
    this.duration = loaded.reduce(
      (longest, track) => Math.max(longest, track.buffer.duration),
      0,
    );
    this.isReady = true;
  }

  private createPeaks(buffer: AudioBuffer, samples = 160): number[] {
    const channel = buffer.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channel.length / samples));
    const peaks: number[] = [];

    for (let i = 0; i < samples; i += 1) {
      const start = i * blockSize;
      const end = Math.min(channel.length, start + blockSize);
      let max = 0;

      for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
        const value = Math.abs(channel[sampleIndex] ?? 0);
        if (value > max) {
          max = value;
        }
      }

      peaks.push(max);
    }

    return peaks;
  }

  private clearSources(): void {
    this.sources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // Source may already be stopped.
      }
      source.disconnect();
    });
    this.sources.clear();
  }

  private effectiveTime(): number {
    if (!this.context) {
      return this.pauseOffset;
    }

    if (this.isPlaying) {
      const elapsed = this.context.currentTime - this.startAt;
      if (this.duration <= 0) {
        return elapsed;
      }
      return ((elapsed % this.duration) + this.duration) % this.duration;
    }

    return this.pauseOffset;
  }

  async play(mixStates: TrackMixState[]): Promise<void> {
    if (!this.isReady) {
      await this.load();
    }

    if (!this.context) {
      return;
    }

    if (this.context.state === "suspended") {
      await this.context.resume();
    }

    this.clearSources();
    this.pauseOffset = this.normalizeOffset(this.pauseOffset);
    this.startAt = this.context.currentTime - this.pauseOffset;

    this.loadedTracks.forEach((track) => {
      const source = this.context!.createBufferSource();
      source.buffer = track.buffer;
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = track.buffer.duration;
      source.connect(track.gainNode);
      source.start(0, this.pauseOffset);
      this.sources.set(track.id, source);
    });

    this.isPlaying = true;
    this.applyMixStates(mixStates);
  }

  pause(): void {
    if (!this.isPlaying) {
      return;
    }

    if (this.duration > 0) {
      this.pauseOffset = this.effectiveTime() % this.duration;
    } else {
      this.pauseOffset = this.effectiveTime();
    }
    this.clearSources();
    this.isPlaying = false;
  }

  stop(): void {
    this.clearSources();
    this.pauseOffset = 0;
    this.isPlaying = false;
  }

  async seek(time: number, mixStates: TrackMixState[]): Promise<void> {
    this.pauseOffset = this.normalizeOffset(time);

    if (this.isPlaying) {
      await this.play(mixStates);
    }
  }

  applyMixStates(mixStates: TrackMixState[]): void {
    if (!this.isReady) {
      return;
    }

    const stateById = new Map(mixStates.map((state) => [state.id, state]));
    const hasSolo = mixStates.some((state) => state.solo);

    this.loadedTracks.forEach((track) => {
      const state = stateById.get(track.id);
      if (!state) {
        track.gainNode.gain.value = 1;
        return;
      }

      const shouldBeAudible = hasSolo ? state.solo : !state.muted;
      track.gainNode.gain.value = shouldBeAudible ? 1 : 0;
    });
  }

  getWavePeaks(trackId: string): number[] {
    return this.loadedTracks.find((track) => track.id === trackId)?.peaks ?? [];
  }

  getCurrentTime(): number {
    return this.effectiveTime();
  }

  getDuration(): number {
    return this.duration;
  }

  getReady(): boolean {
    return this.isReady;
  }

  getPlaying(): boolean {
    return this.isPlaying;
  }
}
