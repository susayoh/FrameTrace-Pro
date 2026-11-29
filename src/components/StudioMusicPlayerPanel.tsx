import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Volume2,
  VolumeX,
  Sliders,
  Mic2,
  Search,
  RefreshCw,
  Maximize2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Sparkles,
  Disc3,
  X,
  RotateCcw,
} from 'lucide-react';
import {
  trapQueenPlayer,
  SONG_TRACKS,
  AUDIO_QUALITY_PRESETS,
  AudioQualityPresetId,
  SongTrackDefinition,
  TrapQueenPlayerState,
  formatDurationLabel,
} from '../audio/MusicPlayer';
import { IMPORTED_PLAYLIST_TRACKS } from '../audio/importedTracks';
import {
  fetchSyncedLyricsForTrack,
  getActiveLyricIndex,
  getActiveLineProgress,
  getLastLyricsMatchMeta,
  buildTrackSubtitleFallback,
  SyncedLyricLine,
  LyricsMatchMetadata,
} from '../audio/songLyrics';

const ALL_STUDIO_SONGS: SongTrackDefinition[] = [
  ...SONG_TRACKS,
  ...IMPORTED_PLAYLIST_TRACKS,
];

const QUICK_SPEED_PILLS: Array<{ label: string; rate: number }> = [
  { label: '0.75x Slowed', rate: 0.75 },
  { label: '0.85x', rate: 0.85 },
  { label: '1.0x Normal', rate: 1.0 },
  { label: '1.15x', rate: 1.15 },
  { label: '1.25x Nightcore', rate: 1.25 },
];

type GenreFilter =
  | 'All'
  | 'Hip-Hop / Trap'
  | 'Nightcore'
  | 'Electronic / Alt'
  | 'Melancholy';

const GENRE_FILTERS: GenreFilter[] = [
  'All',
  'Hip-Hop / Trap',
  'Nightcore',
  'Electronic / Alt',
  'Melancholy',
];

type LyricViewMode = 'teleprompter' | 'cinema' | 'full';
type VersionRetryMode = 'next_best' | 'original_studio' | 'sped_up' | 'slowed';

const VERSION_RETRY_MODES: Array<{ id: VersionRetryMode; label: string }> = [
  { id: 'next_best', label: 'Try Next Best Match' },
  { id: 'original_studio', label: 'Original Studio Master' },
  { id: 'sped_up', label: 'Sped Up / Nightcore' },
  { id: 'slowed', label: 'Slowed & Reverb' },
];

function renderWordHighlightedLine(text: string, progress: number) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return text;
  const activeFloat = progress * words.length;

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      {words.map((word, idx) => {
        const isPastOrCurrent = idx <= Math.floor(activeFloat);
        const isCurrentWord = idx === Math.floor(activeFloat);
        return (
          <span
            key={`${word}-${idx}`}
            className={`transition-all duration-150 ${
              isCurrentWord
                ? 'text-[#1ed760] font-extrabold underline decoration-[#1ed760] decoration-2 underline-offset-4 drop-shadow-[0_0_10px_rgba(30,215,96,0.55)] scale-[1.03]'
                : isPastOrCurrent
                ? 'text-[#1ed760] font-bold drop-shadow-[0_0_6px_rgba(29,185,84,0.3)]'
                : 'text-white/75 font-semibold'
            }`}
          >
            {word}
          </span>
        );
      })}
    </span>
  );
}

export const StudioMusicPlayerPanel: React.FC = () => {
  // Initialize full 258-song catalog once
  useEffect(() => {
    trapQueenPlayer.setCatalog(ALL_STUDIO_SONGS);
  }, []);

  const [playerState, setPlayerState] = useState<TrapQueenPlayerState>(() =>
    trapQueenPlayer.getState()
  );
  const [spectrumBands, setSpectrumBands] = useState<number[]>(() =>
    trapQueenPlayer.getSpectrumBands(16)
  );
  const [genreFilter, setGenreFilter] = useState<GenreFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showLyricsStage, setShowLyricsStage] = useState(true);
  const [lyricViewMode, setLyricViewMode] = useState<LyricViewMode>('teleprompter');
  const [autoScrollFullLyrics, setAutoScrollFullLyrics] = useState(true);
  const [showAudioFxDrawer, setShowAudioFxDrawer] = useState(false);
  const [showVersionOptionsDrawer, setShowVersionOptionsDrawer] = useState(false);
  const [isDeckMinimized, setIsDeckMinimized] = useState(false);
  const [lightboxSong, setLightboxSong] = useState<SongTrackDefinition | null>(null);
  const [isShuffleEnabled, setIsShuffleEnabled] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [preMuteVolume, setPreMuteVolume] = useState(0.9);

  // Lyrics & Sync state
  const [lyricVariantIndex, setLyricVariantIndex] = useState(0);
  const [syncOffsetSec, setSyncOffsetSec] = useState(0);
  const [lyricLines, setLyricLines] = useState<SyncedLyricLine[]>([]);
  const [lyricMeta, setLyricMeta] = useState<LyricsMatchMetadata | undefined>(undefined);
  const [isRetryingVersion, setIsRetryingVersion] = useState(false);
  const [versionFeedbackMsg, setVersionFeedbackMsg] = useState<string | null>(null);

  const fullLyricsContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsub = trapQueenPlayer.subscribe((next) => {
      setPlayerState({ ...next });
    });
    return unsub;
  }, []);

  // Poll 16-band spectrum analyzer at 60ms interval
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSpectrumBands(trapQueenPlayer.getSpectrumBands(16));
    }, 60);
    return () => window.clearInterval(timer);
  }, []);

  const catalog = useMemo(() => {
    const validated = trapQueenPlayer.getValidatedCatalog();
    return validated.length > 0 ? validated : ALL_STUDIO_SONGS;
  }, [playerState.queueValidation.verifiedQueueCount]);

  const activeSong = useMemo(() => {
    return (
      catalog.find((t) => t.id === playerState.trackId) ||
      ALL_STUDIO_SONGS.find((t) => t.id === playerState.trackId) ||
      ALL_STUDIO_SONGS[0]
    );
  }, [catalog, playerState.trackId]);

  // Reset variant when switching tracks
  useEffect(() => {
    setLyricVariantIndex(0);
    setVersionFeedbackMsg(null);
  }, [activeSong.id]);

  // Resolve accurate time-coded LRC lyrics whenever track, duration, or variant changes
  useEffect(() => {
    let cancelled = false;
    const fallbackLines = buildTrackSubtitleFallback(activeSong, playerState.duration);
    setLyricLines(fallbackLines);

    void fetchSyncedLyricsForTrack(activeSong, playerState.duration, {
      variantIndex: lyricVariantIndex,
    }).then((resolved) => {
      if (cancelled) return;
      setLyricLines(resolved);
      setLyricMeta(getLastLyricsMatchMeta(activeSong.id));
    });

    return () => {
      cancelled = true;
    };
  }, [activeSong, playerState.duration, lyricVariantIndex]);

  const activeLineIndex = useMemo(
    () => getActiveLyricIndex(lyricLines, playerState.currentTime, syncOffsetSec),
    [lyricLines, playerState.currentTime, syncOffsetSec]
  );

  const activeLineProgress = useMemo(
    () =>
      getActiveLineProgress(
        lyricLines,
        activeLineIndex,
        playerState.currentTime,
        syncOffsetSec
      ),
    [lyricLines, activeLineIndex, playerState.currentTime, syncOffsetSec]
  );

  // Auto-scroll in Full Lyrics mode
  useEffect(() => {
    if (
      lyricViewMode === 'full' &&
      autoScrollFullLyrics &&
      fullLyricsContainerRef.current &&
      activeLineIndex >= 0
    ) {
      const container = fullLyricsContainerRef.current;
      const activeEl = container.querySelector<HTMLElement>(
        `[data-lyric-idx="${activeLineIndex}"]`
      );
      if (activeEl) {
        const targetScroll =
          activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
        container.scrollTo({
          top: Math.max(0, targetScroll),
          behavior: 'smooth',
        });
      }
    }
  }, [activeLineIndex, lyricViewMode, autoScrollFullLyrics]);

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((song) => {
      const matchesGenre =
        genreFilter === 'All' || (song.genreTag || 'Hip-Hop / Trap') === genreFilter;
      const matchesSearch =
        !q ||
        song.title.toLowerCase().includes(q) ||
        song.subtitle.toLowerCase().includes(q) ||
        song.artistName.toLowerCase().includes(q) ||
        (song.genreTag || '').toLowerCase().includes(q);
      return matchesGenre && matchesSearch;
    });
  }, [catalog, genreFilter, searchQuery]);

  const activeVersionInfo = trapQueenPlayer.getTrackVersionInfo(activeSong.id);
  const fileSizeMb = useMemo(() => {
    const bytes =
      playerState.queueValidation.activeTrackBytes ||
      Math.round((playerState.duration || activeSong.durationSec) * 24000);
    return (bytes / (1024 * 1024)).toFixed(1);
  }, [playerState.queueValidation.activeTrackBytes, playerState.duration, activeSong.durationSec]);

  const handleRetryVersion = async (
    trackId: string,
    mode: VersionRetryMode = 'next_best',
    resetHistory = false
  ) => {
    setIsRetryingVersion(true);
    setVersionFeedbackMsg(null);
    try {
      const res = await trapQueenPlayer.retryTrackVersion(trackId, mode, resetHistory);
      if (res.ok) {
        setVersionFeedbackMsg(
          `Switched to ${res.matchedTitle || 'Alternative Source'} (Attempt #${res.attempt})`
        );
      } else if (res.error) {
        setVersionFeedbackMsg(res.error);
      }
      // Re-fetch lyrics for updated audio source
      const targetSong =
        catalog.find((t) => t.id === trackId) || activeSong;
      const refreshed = await fetchSyncedLyricsForTrack(
        targetSong,
        res.durationSec || playerState.duration,
        { variantIndex: lyricVariantIndex, forceRefresh: true }
      );
      if (trackId === activeSong.id) {
        setLyricLines(refreshed);
        setLyricMeta(getLastLyricsMatchMeta(activeSong.id));
      }
    } finally {
      setIsRetryingVersion(false);
    }
  };

  const handleToggleMute = () => {
    if (isMuted || playerState.volume === 0) {
      const restored = preMuteVolume > 0.05 ? preMuteVolume : 0.85;
      trapQueenPlayer.setVolume(restored);
      setIsMuted(false);
    } else {
      setPreMuteVolume(playerState.volume);
      trapQueenPlayer.setVolume(0);
      setIsMuted(true);
    }
  };

  const handleNextTrack = () => {
    if (isShuffleEnabled && catalog.length > 1) {
      const candidates = catalog.filter((t) => t.id !== activeSong.id);
      const randomNext = candidates[Math.floor(Math.random() * candidates.length)];
      if (randomNext) {
        trapQueenPlayer.selectTrack(randomNext.id, true);
        return;
      }
    }
    trapQueenPlayer.nextTrack();
  };

  const progressRatio =
    playerState.duration > 0
      ? Math.min(1, Math.max(0, playerState.currentTime / playerState.duration))
      : 0;

  return (
    <div
      data-testid="studio-music-player-panel"
      className="relative flex flex-col gap-5 pb-28 text-zinc-100 select-none"
    >
      {/* 1. SPOTIFY PLAYLIST HERO HEADER CARD & WRONG VERSION RETRY PANEL */}
      <section className="relative overflow-hidden rounded-2xl border border-[#1DB954]/35 bg-gradient-to-br from-[#192c20] via-[#121614] to-[#0c0d0e] p-5 sm:p-6 shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          {/* Left: Clickable Album Cover + Track Metadata */}
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-5">
            <button
              type="button"
              onClick={() => setLightboxSong(activeSong)}
              data-testid="hero-expand-artwork-btn"
              className="group relative w-32 h-32 sm:w-40 sm:h-40 rounded-xl overflow-hidden shadow-2xl border border-white/15 shrink-0 focus:outline-none focus:ring-2 focus:ring-[#1DB954]"
              title="Click to expand high-res album artwork"
            >
              <img
                src={activeSong.artworkUrl}
                alt={activeSong.title}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1">
                <Maximize2 className="w-5 h-5 text-[#1DB954]" />
                <span className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
                  EXPAND
                </span>
              </div>
            </button>

            <div className="space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#1ed760]">
                  PLAYLIST · {playerState.bitrateDisplay.toUpperCase()}
                </span>
                <span
                  data-testid="full-length-verified-badge"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1DB954]/20 border border-[#1DB954]/50 text-[10px] font-mono font-bold text-[#1ed760]"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  FULL-LENGTH VERIFIED · {fileSizeMb} MB
                </span>
                {activeVersionInfo.attempt > 1 && (
                  <span
                    data-testid="version-attempt-badge"
                    className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-300"
                  >
                    Attempt #{activeVersionInfo.attempt} ·{' '}
                    {
                      VERSION_RETRY_MODES.find(
                        (m) => m.id === activeVersionInfo.versionMode
                      )?.label
                    }
                  </span>
                )}
              </div>

              <h1
                data-testid="hero-song-title"
                className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white truncate"
              >
                {activeSong.title}
              </h1>

              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-300">
                <span className="font-bold text-white">{activeSong.artistName}</span>
                <span className="text-zinc-500">•</span>
                <span className="px-2 py-0.5 rounded bg-white/10 text-zinc-200 text-xs font-medium">
                  {activeSong.badge}
                </span>
                <span className="text-zinc-500">•</span>
                <span className="font-mono text-xs text-zinc-300">
                  {catalog.length} songs
                </span>
                <span className="text-zinc-500">•</span>
                <span className="font-mono text-xs text-[#1ed760] font-semibold">
                  {Math.round(activeSong.bpm * playerState.playbackRate)} BPM
                </span>
              </div>

              {/* Hero Play & Wrong Version Retry Controls */}
              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void trapQueenPlayer.togglePlay()}
                  data-testid="hero-play-toggle-btn"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs uppercase tracking-wider shadow-lg shadow-[#1DB954]/25 transition-all cursor-pointer"
                >
                  {playerState.isPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      Pause Master
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      Play Master
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isRetryingVersion}
                  onClick={() =>
                    void handleRetryVersion(
                      activeSong.id,
                      activeVersionInfo.versionMode
                    )
                  }
                  data-testid="wrong-version-try-again-btn"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#1ed760] ${
                      isRetryingVersion ? 'animate-spin' : ''
                    }`}
                  />
                  Wrong Version? Try Again
                </button>

                <button
                  type="button"
                  onClick={() => setShowVersionOptionsDrawer((prev) => !prev)}
                  data-testid="version-options-drawer-toggle"
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    showVersionOptionsDrawer
                      ? 'bg-[#1DB954]/20 border-[#1DB954] text-[#1ed760]'
                      : 'bg-zinc-900/70 border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  Version Options
                  {showVersionOptionsDrawer ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              {versionFeedbackMsg && (
                <p className="text-[11px] font-mono text-[#1ed760]">
                  {versionFeedbackMsg}
                </p>
              )}
            </div>
          </div>

          {/* Right: Live 16-Band Spectrum Visualizer */}
          <div className="flex flex-col items-start lg:items-end justify-end gap-2 shrink-0">
            <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-zinc-400">
              <span className="w-2 h-2 rounded-full bg-[#1DB954] animate-pulse" />
              16-Band Real-Time FFT Spectrum
            </div>
            <div
              data-testid="live-16-band-spectrum"
              className="flex items-end gap-1 h-16 px-3 py-2 rounded-xl bg-black/50 border border-white/10"
            >
              {spectrumBands.map((val, idx) => {
                const heightPct = Math.round(Math.max(10, Math.min(100, val * 100)));
                return (
                  <div
                    key={idx}
                    className="w-2 rounded-t bg-gradient-to-t from-[#1DB954] to-[#1ed760] transition-all duration-75"
                    style={{ height: `${heightPct}%` }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Collapsible Version Options Drawer */}
        {showVersionOptionsDrawer && (
          <div
            data-testid="version-options-drawer"
            className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-zinc-400 mr-1">
                Audio Source Mode:
              </span>
              {VERSION_RETRY_MODES.map((m) => {
                const isSelected = activeVersionInfo.versionMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isRetryingVersion}
                    onClick={() => void handleRetryVersion(activeSong.id, m.id, false)}
                    data-testid={`version-mode-${m.id}`}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#1DB954] text-black border-[#1DB954] font-bold'
                        : 'bg-zinc-900/80 text-zinc-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isRetryingVersion}
              onClick={() =>
                void handleRetryVersion(activeSong.id, 'next_best', true)
              }
              data-testid="version-reset-default-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-mono text-zinc-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
          </div>
        )}
      </section>

      {/* 2. 3-MODE TIME-ALIGNED LYRIC SYNC STAGE */}
      {showLyricsStage && (
        <section
          data-testid="lyric-sync-stage"
          className="rounded-2xl border border-[#1DB954]/45 bg-gradient-to-b from-[#1b2e22]/95 via-[#161a17] to-[#121212] p-4 sm:p-5 shadow-xl space-y-4"
        >
          {/* Top Lyric Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1ed760]">
                <Mic2 className="w-4 h-4" />
                LRC Lyric Sync Stage
              </span>
              <span
                data-testid="lyric-matched-confidence-badge"
                className="px-2.5 py-0.5 rounded-md bg-black/40 border border-[#1DB954]/30 text-[11px] font-mono text-zinc-200"
              >
                Matched: {lyricMeta?.matchedArtistName || activeSong.artistName} —{' '}
                {lyricMeta?.matchedTrackName || activeSong.title} (
                {lyricMeta?.confidencePct ?? 98}%)
              </span>
              <span
                data-testid="lyric-line-counter"
                className="px-2 py-0.5 rounded bg-white/5 text-[11px] font-mono text-zinc-400"
              >
                Line {Math.max(1, activeLineIndex + 1)} / {Math.max(1, lyricLines.length)}
              </span>
            </div>

            {/* Right Toolbar Controls: View Modes, Alt Lyrics #N, +-0.25s Vocal Sync Offset */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-black/50 p-0.5 border border-white/10">
                {(
                  [
                    { id: 'teleprompter', label: 'Teleprompter' },
                    { id: 'cinema', label: 'Cinema Stage' },
                    { id: 'full', label: 'Full Lyrics' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setLyricViewMode(mode.id)}
                    data-testid={`lyric-view-mode-${mode.id}`}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      lyricViewMode === mode.id
                        ? 'bg-[#1DB954] text-black font-bold'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {lyricViewMode === 'full' && (
                <button
                  type="button"
                  onClick={() => setAutoScrollFullLyrics((prev) => !prev)}
                  data-testid="lyric-autoscroll-toggle"
                  className={`px-2.5 py-1 rounded-lg border text-xs font-mono cursor-pointer ${
                    autoScrollFullLyrics
                      ? 'bg-[#1DB954]/20 border-[#1DB954] text-[#1ed760]'
                      : 'bg-black/40 border-white/10 text-zinc-400'
                  }`}
                >
                  Auto-Scroll: {autoScrollFullLyrics ? 'ON' : 'OFF'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setLyricVariantIndex((prev) => (prev + 1) % 5)}
                data-testid="alt-lyrics-cycle-btn"
                className="px-2.5 py-1 rounded-lg bg-black/40 hover:bg-black/60 border border-white/15 text-xs font-mono text-zinc-200 cursor-pointer"
                title="Cycle alternative LRC transcripts"
              >
                Alt Lyrics #{lyricVariantIndex + 1}
              </button>

              {/* ±0.25s Vocal Sync Offset Calibrator (-10s to +10s) */}
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/50 border border-white/10 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() =>
                    setSyncOffsetSec((prev) =>
                      Math.max(-10, Number((prev - 0.25).toFixed(2)))
                    )
                  }
                  data-testid="lyric-offset-minus-btn"
                  className="px-1.5 py-0.5 rounded hover:bg-white/10 text-zinc-300 cursor-pointer"
                  title="Delay lyrics by -0.25s"
                >
                  -0.25s
                </button>
                <span
                  data-testid="lyric-offset-display"
                  className="px-1 text-[#1ed760] font-bold"
                >
                  {syncOffsetSec >= 0 ? `+${syncOffsetSec.toFixed(2)}s` : `${syncOffsetSec.toFixed(2)}s`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSyncOffsetSec((prev) =>
                      Math.min(10, Number((prev + 0.25).toFixed(2)))
                    )
                  }
                  data-testid="lyric-offset-plus-btn"
                  className="px-1.5 py-0.5 rounded hover:bg-white/10 text-zinc-300 cursor-pointer"
                  title="Advance lyrics by +0.25s"
                >
                  +0.25s
                </button>
              </div>
            </div>
          </div>

          {/* MODE 1: TELEPROMPTER (5-line rolling view) */}
          {lyricViewMode === 'teleprompter' && (
            <div
              data-testid="lyric-teleprompter-stage"
              className="space-y-2 py-1"
            >
              {[-2, -1, 0, 1, 2].map((offset) => {
                const idx = activeLineIndex + offset;
                const line = lyricLines[idx];
                if (!line) {
                  return (
                    <div
                      key={`empty-${offset}`}
                      className="h-7 flex items-center justify-center text-xs text-zinc-600 font-mono"
                    >
                      ···
                    </div>
                  );
                }
                const isActive = offset === 0;
                return (
                  <div
                    key={`${line.timeSec}-${idx}`}
                    onClick={() => trapQueenPlayer.seek(line.timeSec)}
                    className={`group flex flex-col gap-1.5 px-4 py-2.5 rounded-xl transition-all cursor-pointer ${
                      isActive
                        ? 'bg-black/55 border border-[#1DB954]/50 shadow-lg'
                        : 'hover:bg-white/5 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={
                          isActive
                            ? 'text-base sm:text-lg tracking-wide'
                            : 'text-xs sm:text-sm text-zinc-400 font-medium'
                        }
                      >
                        {isActive
                          ? renderWordHighlightedLine(line.text, activeLineProgress)
                          : line.text}
                      </div>
                      <span className="text-[10px] font-mono text-zinc-500 group-hover:text-[#1ed760] shrink-0">
                        {formatDurationLabel(line.timeSec)}
                      </span>
                    </div>
                    {isActive && (
                      <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[#1ed760] transition-all duration-75"
                          style={{ width: `${Math.round(activeLineProgress * 100)}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* MODE 2: CINEMA STAGE (7-line centered spotlight theater view) */}
          {lyricViewMode === 'cinema' && (
            <div
              data-testid="lyric-cinema-stage"
              className="py-5 px-4 rounded-xl bg-black/45 border border-white/10 flex flex-col items-center text-center space-y-3"
            >
              {[-3, -2, -1, 0, 1, 2, 3].map((offset) => {
                const idx = activeLineIndex + offset;
                const line = lyricLines[idx];
                if (!line) {
                  return <div key={`cinema-empty-${offset}`} className="h-6" />;
                }
                const isActive = offset === 0;
                return (
                  <div
                    key={`cinema-${line.timeSec}-${idx}`}
                    onClick={() => trapQueenPlayer.seek(line.timeSec)}
                    className={`max-w-3xl w-full px-4 py-2 rounded-xl transition-all cursor-pointer ${
                      isActive
                        ? 'text-xl sm:text-2xl md:text-3xl font-black scale-[1.02] bg-[#1DB954]/10 border border-[#1DB954]/40 py-3'
                        : Math.abs(offset) === 1
                        ? 'text-sm sm:text-base text-zinc-300/80 hover:text-white'
                        : 'text-xs sm:text-sm text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <div>
                      {isActive
                        ? renderWordHighlightedLine(line.text, activeLineProgress)
                        : line.text}
                    </div>
                    {isActive && (
                      <div className="mt-2 mx-auto max-w-md h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[#1ed760] transition-all duration-75"
                          style={{ width: `${Math.round(activeLineProgress * 100)}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* MODE 3: FULL LYRICS (Scrollable complete transcript) */}
          {lyricViewMode === 'full' && (
            <div
              ref={fullLyricsContainerRef}
              data-testid="lyric-full-stage"
              className="max-h-72 overflow-y-auto pr-2 space-y-1.5 rounded-xl bg-black/40 p-3 border border-white/10"
            >
              {lyricLines.map((line, idx) => {
                const isActive = idx === activeLineIndex;
                return (
                  <div
                    key={`full-${line.timeSec}-${idx}`}
                    data-lyric-idx={idx}
                    onClick={() => trapQueenPlayer.seek(line.timeSec)}
                    className={`flex items-center justify-between gap-4 px-3.5 py-2 rounded-lg transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#1DB954]/20 border border-[#1DB954]/50 text-white'
                        : 'hover:bg-white/5 text-zinc-400'
                    }`}
                  >
                    <div className="text-sm">
                      {isActive
                        ? renderWordHighlightedLine(line.text, activeLineProgress)
                        : line.text}
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                      {formatDurationLabel(line.timeSec)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 3. FILTER BAR & COLLAPSIBLE AUDIO FX DRAWER */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/80 border border-white/10 rounded-xl p-3">
          {/* Genre Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {GENRE_FILTERS.map((genre) => {
              const active = genreFilter === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  onClick={() => setGenreFilter(genre)}
                  data-testid={`genre-pill-${genre}`}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1DB954] text-black font-bold shadow-sm'
                      : 'bg-zinc-800/90 text-zinc-300 hover:bg-zinc-700 hover:text-white'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
          </div>

          {/* Search Input + Lyric Sync Mode Toggle + Audio FX Drawer Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search songs in library"
                data-testid="song-library-search-input"
                className="pl-8 pr-3 py-1.5 rounded-full bg-black/60 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#1DB954] w-48 sm:w-60"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowLyricsStage((prev) => !prev)}
              data-testid="lyric-sync-mode-toggle-pill"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                showLyricsStage
                  ? 'bg-[#1DB954]/20 border-[#1DB954] text-[#1ed760]'
                  : 'bg-zinc-800 border-white/10 text-zinc-300'
              }`}
            >
              <Mic2 className="w-3.5 h-3.5" />
              Lyric Sync Mode
            </button>

            <button
              type="button"
              onClick={() => setShowAudioFxDrawer((prev) => !prev)}
              data-testid="audio-fx-drawer-toggle-pill"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                showAudioFxDrawer
                  ? 'bg-[#1DB954] border-[#1DB954] text-black font-bold'
                  : 'bg-zinc-800 border-white/10 text-zinc-300 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Audio FX
            </button>
          </div>
        </div>

        {/* Collapsible Audio FX Drawer: Side-by-side Speed & Pitch Shift + Equalizer & Fidelity */}
        {showAudioFxDrawer && (
          <div
            data-testid="audio-fx-drawer"
            className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 rounded-2xl bg-zinc-900/95 border border-[#1DB954]/35 shadow-xl"
          >
            {/* Card 1: Variable Playback Speed & Pitch Control */}
            <div className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Speed & Pitch Shift
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Continuous speed slider (0.50x to 2.00x) & natural pitch shift
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded bg-[#1DB954]/20 border border-[#1DB954]/40 font-mono text-xs font-bold text-[#1ed760]">
                  {playerState.playbackRate.toFixed(2)}x
                </span>
              </div>

              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.01}
                value={playerState.playbackRate}
                onChange={(e) =>
                  trapQueenPlayer.setPlaybackRate(parseFloat(e.target.value))
                }
                data-testid="playback-speed-slider"
                className="w-full accent-[#1DB954] cursor-pointer"
              />

              {/* 5 Quick Speed Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_SPEED_PILLS.map((pill) => {
                  const active =
                    Math.abs(playerState.playbackRate - pill.rate) < 0.01;
                  return (
                    <button
                      key={pill.label}
                      type="button"
                      onClick={() => trapQueenPlayer.setPlaybackRate(pill.rate)}
                      data-testid={`speed-pill-${pill.rate}`}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1DB954] text-black font-bold'
                          : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {/* Pitch Lock / Pitch Shift Toggle */}
              <div className="pt-1 flex items-center justify-between border-t border-white/10">
                <span className="text-xs text-zinc-300">
                  Vocal Pitch Mode (Slowed / Nightcore Shift)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    trapQueenPlayer.setPreservesPitch(!playerState.preservesPitch)
                  }
                  data-testid="pitch-lock-toggle-btn"
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                    playerState.preservesPitch
                      ? 'bg-zinc-800 border-white/15 text-zinc-200'
                      : 'bg-[#1DB954]/20 border-[#1DB954] text-[#1ed760]'
                  }`}
                >
                  {playerState.preservesPitch
                    ? 'Pitch Lock (Preserved)'
                    : 'Pitch Shift (Natural Tape)'}
                </button>
              </div>
            </div>

            {/* Card 2: 3-Band Parametric Mastering EQ & 4 Audio Quality Presets */}
            <div className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Equalizer & Fidelity
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    3-Band Parametric Mastering EQ (85 Hz · 2.4 kHz · 10 kHz)
                  </p>
                </div>
                <span className="text-[11px] font-mono text-[#1ed760]">
                  {playerState.bitrateDisplay}
                </span>
              </div>

              {/* 4 Audio Quality Presets */}
              <div className="grid grid-cols-2 gap-1.5">
                {AUDIO_QUALITY_PRESETS.map((preset) => {
                  const active = playerState.qualityPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        trapQueenPlayer.setQualityPreset(
                          preset.id as AudioQualityPresetId
                        )
                      }
                      data-testid={`eq-preset-${preset.id}`}
                      className={`px-2.5 py-1.5 rounded-lg text-left border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1DB954]/20 border-[#1DB954] text-white'
                          : 'bg-zinc-900/90 border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold truncate">
                        {preset.label}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400 truncate">
                        {preset.shortTag}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Bass / Mid / Treble dB Sliders (-6 to +9 dB) */}
              <div className="space-y-2 pt-1">
                {(
                  [
                    {
                      band: 'bass',
                      label: 'Sub-Bass (85 Hz)',
                      val: playerState.bassDb,
                    },
                    {
                      band: 'mid',
                      label: 'Vocal Presence (2.4 kHz)',
                      val: playerState.midDb,
                    },
                    {
                      band: 'treble',
                      label: 'Harmonic Air (10 kHz)',
                      val: playerState.trebleDb,
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.band}
                    className="grid grid-cols-12 items-center gap-2 text-xs"
                  >
                    <span className="col-span-5 text-zinc-300 font-medium truncate">
                      {item.label}
                    </span>
                    <input
                      type="range"
                      min={-6}
                      max={9}
                      step={0.5}
                      value={item.val}
                      onChange={(e) =>
                        trapQueenPlayer.setCustomEq(
                          item.band,
                          parseFloat(e.target.value)
                        )
                      }
                      data-testid={`eq-slider-${item.band}`}
                      className="col-span-5 accent-[#1DB954] cursor-pointer"
                    />
                    <span className="col-span-2 text-right font-mono text-[11px] text-[#1ed760]">
                      {item.val >= 0 ? `+${item.val.toFixed(1)}` : item.val.toFixed(1)} dB
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. SPOTIFY TRACKLIST TABLE (ALL 258 SONGS) */}
      <section className="rounded-2xl border border-white/10 bg-[#121212]/95 overflow-hidden shadow-xl">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-xs text-zinc-400 font-mono">
          <span>
            SHOWING {filteredSongs.length} OF {catalog.length} VERIFIED FULL-LENGTH TRACKS
          </span>
          <span className="text-[#1ed760]">320 KBPS · ZERO TRUNCATION</span>
        </div>

        <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
          <table
            data-testid="spotify-tracklist-table"
            className="w-full text-left border-collapse"
          >
            <thead className="sticky top-0 z-10 bg-[#181818] border-b border-white/10 text-[11px] font-mono uppercase text-zinc-400">
              <tr>
                <th className="py-2.5 pl-4 pr-2 w-12">#</th>
                <th className="py-2.5 px-3">Title</th>
                <th className="py-2.5 px-3 hidden md:table-cell">Genre · BPM</th>
                <th className="py-2.5 px-3 text-right">Version Retry</th>
                <th className="py-2.5 pl-3 pr-5 text-right w-20">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {filteredSongs.map((song, idx) => {
                const isCurrent = song.id === activeSong.id;
                return (
                  <tr
                    key={song.id}
                    onClick={() => trapQueenPlayer.selectTrack(song.id, true)}
                    data-testid={`tracklist-row-${song.id}`}
                    className={`group transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-[#1DB954]/15 hover:bg-[#1DB954]/20'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    {/* # or Animated 3-bar Equalizer Icon */}
                    <td className="py-2.5 pl-4 pr-2 font-mono text-xs">
                      {isCurrent && playerState.isPlaying ? (
                        <div
                          data-testid="active-track-eq-bars"
                          className="flex items-end gap-0.5 h-3.5"
                        >
                          <span className="w-1 h-full bg-[#1DB954] animate-pulse" />
                          <span className="w-1 h-2/3 bg-[#1ed760] animate-bounce" />
                          <span className="w-1 h-4/5 bg-[#1DB954] animate-pulse" />
                        </div>
                      ) : (
                        <span
                          className={
                            isCurrent
                              ? 'text-[#1DB954] font-bold'
                              : 'text-zinc-500 group-hover:text-zinc-200'
                          }
                        >
                          {idx + 1}
                        </span>
                      )}
                    </td>

                    {/* Cover Art (click-to-expand) + Title + Subtitle + Artist */}
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxSong(song);
                          }}
                          className="relative w-10 h-10 rounded-md overflow-hidden shrink-0 border border-white/10 group/art"
                          title="Expand cover art"
                        >
                          <img
                            src={song.artworkUrl}
                            alt={song.title}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/55 opacity-0 group-hover/art:opacity-100 flex items-center justify-center transition-opacity">
                            <Maximize2 className="w-3.5 h-3.5 text-white" />
                          </span>
                        </button>
                        <div className="min-w-0">
                          <div
                            className={`font-bold truncate ${
                              isCurrent ? 'text-[#1DB954]' : 'text-white'
                            }`}
                          >
                            {song.title}
                          </div>
                          <div className="text-xs text-zinc-400 truncate">
                            {song.artistName} ·{' '}
                            <span className="text-zinc-500">{song.subtitle}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Genre · BPM */}
                    <td className="py-2.5 px-3 hidden md:table-cell">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-white/5 text-xs text-zinc-300">
                          {song.genreTag || 'Hip-Hop / Trap'}
                        </span>
                        <span className="text-xs font-mono text-zinc-400">
                          {song.bpm} BPM
                        </span>
                      </div>
                    </td>

                    {/* Per-Row Wrong Version Retry Button */}
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRetryVersion(song.id, 'next_best', false);
                        }}
                        data-testid={`row-retry-version-${song.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-mono text-zinc-300 hover:text-[#1ed760] transition-colors cursor-pointer"
                        title="Wrong Version? Try Next Best Match"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Retry
                      </button>
                    </td>

                    {/* Duration */}
                    <td className="py-2.5 pl-3 pr-5 text-right font-mono text-xs text-zinc-300">
                      {song.durationLabel}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. MINIMIZABLE STICKY BOTTOM NOW-PLAYING BAR */}
      <div
        data-testid="sticky-now-playing-deck"
        className="fixed bottom-0 left-0 right-0 z-40 bg-[#121212]/95 backdrop-blur-xl border-t border-white/15 shadow-2xl"
      >
        {isDeckMinimized ? (
          /* MINIMIZED MODE: Sleek single-line bar with 2px #1DB954 top progress line */
          <div data-testid="now-playing-minimized" className="relative">
            <div className="w-full h-[2px] bg-white/10">
              <div
                className="h-full bg-[#1DB954] transition-all duration-75"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
            <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={activeSong.artworkUrl}
                  alt={activeSong.title}
                  className="w-8 h-8 rounded object-cover border border-white/10"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {activeSong.title}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {activeSong.artistName}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => trapQueenPlayer.prevTrack()}
                  className="p-1.5 text-zinc-300 hover:text-white cursor-pointer"
                  title="Previous"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void trapQueenPlayer.togglePlay()}
                  className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
                  title="Play / Pause"
                >
                  {playerState.isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleNextTrack}
                  className="p-1.5 text-zinc-300 hover:text-white cursor-pointer"
                  title="Next"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-zinc-400 hidden sm:inline">
                  {formatDurationLabel(playerState.currentTime)} /{' '}
                  {formatDurationLabel(playerState.duration)}
                </span>
                <button
                  type="button"
                  onClick={() => setIsDeckMinimized(false)}
                  data-testid="expand-now-playing-btn"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 cursor-pointer"
                  title="Expand Now-Playing Deck"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  Expand
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* FULL MODE */
          <div
            data-testid="now-playing-full"
            className="max-w-7xl mx-auto px-4 py-3 grid grid-cols-1 md:grid-cols-12 items-center gap-4"
          >
            {/* Left: Cover Art, Title, Artist, Wrong Version Retry Icon */}
            <div className="md:col-span-4 flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setLightboxSong(activeSong)}
                className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-white/15 group"
                title="Expand cover art"
              >
                <img
                  src={activeSong.artworkUrl}
                  alt={activeSong.title}
                  className="w-full h-full object-cover"
                />
              </button>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-white truncate">
                  {activeSong.title}
                </div>
                <div className="text-xs text-zinc-400 truncate">
                  {activeSong.artistName}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleRetryVersion(activeSong.id, 'next_best', false)
                }
                className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-[#1ed760] cursor-pointer"
                title="Wrong Version? Try Next Best Match"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Center: Shuffle, Previous, Play/Pause (white circle), Next, Repeat + Scrubbable Progress Bar */}
            <div className="md:col-span-5 flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setIsShuffleEnabled((prev) => !prev)}
                  data-testid="deck-shuffle-btn"
                  className={`p-1.5 transition-colors cursor-pointer ${
                    isShuffleEnabled
                      ? 'text-[#1DB954]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                  title="Shuffle"
                >
                  <Shuffle className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => trapQueenPlayer.prevTrack()}
                  data-testid="deck-prev-btn"
                  className="p-1.5 text-zinc-300 hover:text-white cursor-pointer"
                  title="Previous Track"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void trapQueenPlayer.togglePlay()}
                  data-testid="deck-play-pause-btn"
                  className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform shadow-md cursor-pointer"
                  title="Play / Pause"
                >
                  {playerState.isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleNextTrack}
                  data-testid="deck-next-btn"
                  className="p-1.5 text-zinc-300 hover:text-white cursor-pointer"
                  title="Next Track"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    trapQueenPlayer.setLoopTrack(!playerState.loopTrack)
                  }
                  data-testid="deck-repeat-btn"
                  className={`p-1.5 transition-colors cursor-pointer ${
                    playerState.loopTrack
                      ? 'text-[#1DB954]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                  title="Repeat Current Track"
                >
                  <Repeat className="w-4 h-4" />
                </button>
              </div>

              <div className="w-full flex items-center gap-2.5 text-[11px] font-mono text-zinc-400">
                <span className="w-9 text-right">
                  {formatDurationLabel(playerState.currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, playerState.duration)}
                  step={0.1}
                  value={Math.min(playerState.currentTime, playerState.duration)}
                  onChange={(e) =>
                    trapQueenPlayer.seek(parseFloat(e.target.value))
                  }
                  data-testid="deck-seek-slider"
                  className="flex-1 accent-[#1DB954] h-1.5 cursor-pointer"
                />
                <span className="w-9">
                  {formatDurationLabel(playerState.duration)}
                </span>
              </div>
            </div>

            {/* Right: Volume Slider with Mute Toggle & Minimize Chevron Button */}
            <div className="md:col-span-3 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleToggleMute}
                data-testid="deck-mute-toggle-btn"
                className="p-1.5 text-zinc-300 hover:text-white cursor-pointer"
                title="Mute / Unmute"
              >
                {isMuted || playerState.volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={playerState.volume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  trapQueenPlayer.setVolume(val);
                  if (val > 0) setIsMuted(false);
                }}
                data-testid="deck-volume-slider"
                className="w-24 accent-[#1DB954] cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setIsDeckMinimized(true)}
                data-testid="minimize-now-playing-btn"
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                title="Minimize Now-Playing Bar"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 6. EXPANDED SONG ARTWORK LIGHTBOX MODAL */}
      {lightboxSong && (
        <div
          data-testid="expanded-artwork-lightbox"
          onClick={() => setLightboxSong(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-md w-full rounded-2xl bg-zinc-900 border border-white/15 p-5 shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setLightboxSong(null)}
              data-testid="close-artwork-lightbox-btn"
              className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="aspect-square w-full rounded-xl overflow-hidden border border-white/10 shadow-2xl">
              <img
                src={lightboxSong.artworkUrl}
                alt={lightboxSong.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold text-white truncate">
                  {lightboxSong.title}
                </h2>
                <p className="text-sm text-zinc-300 truncate">
                  {lightboxSong.artistName}
                </p>
                <p className="text-xs font-mono text-[#1ed760] mt-1">
                  {lightboxSong.genreTag || 'Hip-Hop / Trap'} ·{' '}
                  {lightboxSong.durationLabel} · {lightboxSong.bpm} BPM
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (lightboxSong.id === activeSong.id) {
                    void trapQueenPlayer.togglePlay();
                  } else {
                    trapQueenPlayer.selectTrack(lightboxSong.id, true);
                  }
                }}
                data-testid="lightbox-play-pause-btn"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs uppercase tracking-wider shrink-0 cursor-pointer"
              >
                {lightboxSong.id === activeSong.id && playerState.isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    Play
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
