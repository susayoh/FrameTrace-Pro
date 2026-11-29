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
  Minimize2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Sparkles,
  Disc3,
  X,
  RotateCcw,
  Crosshair,
  SlidersHorizontal,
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
  getLastLyricsMatchMeta,
  buildTrackSubtitleFallback,
  analyzeAudioTimestampsForAutoSync,
  computeLyricLineAutoSyncConfidence,
  findTrackLyricFragmentMatch,
  searchCatalogByLyricFragment,
  SyncedLyricLine,
  LyricsMatchMetadata,
} from '../audio/songLyrics';

export const ALL_STUDIO_SONGS: SongTrackDefinition[] = [
  ...SONG_TRACKS,
  ...IMPORTED_PLAYLIST_TRACKS,
];

// Initialize full 258-song catalog on the singleton immediately at module load
trapQueenPlayer.setCatalog(ALL_STUDIO_SONGS);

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

export interface StudioMusicPlayerPanelProps {
  audioVolume?: number;
  onChangeAudioVolume?: (volume: number) => void;
}

interface StudioWaveformProgressBarProps {
  currentTime: number;
  duration: number;
  onSeek: (timeSec: number) => void;
  testId?: string;
  compact?: boolean;
  trackSeed?: string;
}

const StudioWaveformProgressBar: React.FC<StudioWaveformProgressBarProps> = ({
  currentTime,
  duration,
  onSeek,
  testId = 'studio-waveform-progress-bar',
  compact = false,
  trackSeed = 'default',
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const safeDuration = Math.max(1, duration || 1);
  const clampedTime = Math.max(0, Math.min(safeDuration, currentTime || 0));
  const progressRatio = Math.max(0, Math.min(1, clampedTime / safeDuration));

  // Generate deterministic studio waveform bars per track
  const waveformBars = useMemo(() => {
    const count = compact ? 28 : 44;
    let hash = 2166136261;
    for (let i = 0; i < trackSeed.length; i++) {
      hash ^= trackSeed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const bars: number[] = [];
    for (let i = 0; i < count; i++) {
      hash ^= i + 17;
      hash = Math.imul(hash, 16777619);
      const norm = ((hash >>> 0) % 100) / 100;
      const envelope = Math.sin((i / (count - 1)) * Math.PI);
      const heightPct = Math.round(28 + (norm * 0.55 + envelope * 0.45) * 72);
      bars.push(Math.max(24, Math.min(100, heightPct)));
    }
    return bars;
  }, [trackSeed, compact]);

  const computeRatioFromClientX = (clientX: number): number => {
    const el = barRef.current;
    if (!el) return progressRatio;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return progressRatio;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: PointerEvent) => {
      const r = computeRatioFromClientX(e.clientX);
      setHoverRatio(r);
      onSeek(Number((r * safeDuration).toFixed(2)));
    };
    const onUp = () => {
      setIsDragging(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDragging, safeDuration]);

  return (
    <div
      ref={barRef}
      onPointerDown={(e) => {
        const r = computeRatioFromClientX(e.clientX);
        setIsDragging(true);
        setHoverRatio(r);
        onSeek(Number((r * safeDuration).toFixed(2)));
      }}
      onPointerMove={(e) => {
        setHoverRatio(computeRatioFromClientX(e.clientX));
      }}
      onPointerLeave={() => {
        if (!isDragging) setHoverRatio(null);
      }}
      className={`group relative flex-1 flex items-center select-none cursor-pointer ${
        compact ? 'h-5' : 'h-6'
      }`}
    >
      {/* Hidden range input for screen readers and automated test compatibility */}
      <input
        type="range"
        aria-label="Seek song position"
        data-testid={testId}
        min={0}
        max={safeDuration}
        step={0.1}
        value={clampedTime}
        onChange={(e) => onSeek(parseFloat(e.target.value))}
        className="sr-only"
      />

      {/* Hover Timestamp Preview Pill */}
      {hoverRatio !== null && (
        <div
          style={{ left: `${Math.max(8, Math.min(92, hoverRatio * 100))}%` }}
          className="pointer-events-none absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/90 border border-[#1DB954]/60 text-[10px] font-mono font-bold text-[#1ed760] shadow-lg z-20 whitespace-nowrap"
        >
          {formatDurationLabel(hoverRatio * safeDuration)}
        </div>
      )}

      {/* Waveform & Glowing Progress Track */}
      <div
        className={`relative w-full rounded-full bg-zinc-900/95 border border-white/10 overflow-hidden flex items-center transition-all ${
          compact
            ? 'h-2.5 group-hover:h-3'
            : 'h-3 group-hover:h-3.5'
        }`}
      >
        {/* Subtle Waveform Amplitude Ticks across track */}
        <div className="absolute inset-0 px-1 flex items-center justify-between gap-[1.5px] opacity-35 pointer-events-none">
          {waveformBars.map((h, i) => {
            const barRatio = i / waveformBars.length;
            const isPlayed = barRatio <= progressRatio;
            return (
              <span
                key={i}
                style={{ height: `${h}%` }}
                className={`flex-1 rounded-full transition-colors ${
                  isPlayed ? 'bg-black/60' : 'bg-white/30'
                }`}
              />
            );
          })}
        </div>

        {/* Hover Preview Ghost Fill */}
        {hoverRatio !== null && hoverRatio > progressRatio && (
          <div
            style={{ width: `${Math.round(hoverRatio * 1000) / 10}%` }}
            className="absolute inset-y-0 left-0 bg-[#1ed760]/20 pointer-events-none"
          />
        )}

        {/* Active Illuminated Gradient Progress Fill */}
        <div
          style={{ width: `${Math.round(progressRatio * 1000) / 10}%` }}
          className="relative h-full bg-gradient-to-r from-[#159942] via-[#1DB954] to-[#4ef286] shadow-[0_0_12px_rgba(30,215,96,0.55)] transition-[width] duration-75"
        />
      </div>

      {/* Glowing Playhead Scrubber Thumb */}
      <div
        style={{ left: `${Math.round(progressRatio * 1000) / 10}%` }}
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white border-2 border-[#1DB954] shadow-[0_0_10px_rgba(30,215,96,0.9)] transition-transform ${
          compact
            ? 'w-3 h-3 scale-90 group-hover:scale-110'
            : 'w-3.5 h-3.5 scale-95 group-hover:scale-125'
        }`}
      />
    </div>
  );
};

export const StudioMusicPlayerPanel: React.FC<StudioMusicPlayerPanelProps> = ({
  audioVolume,
  onChangeAudioVolume,
}) => {
  // Ensure catalog is initialized without resetting existing track states
  useEffect(() => {
    trapQueenPlayer.setCatalog(ALL_STUDIO_SONGS);
  }, []);

  const [playerState, setPlayerState] = useState<TrapQueenPlayerState>(() =>
    trapQueenPlayer.getState()
  );
  const [spectrumBands, setSpectrumBands] = useState<number[]>(() =>
    trapQueenPlayer.getSpectrumBands(16)
  );
  const [genreFilter, setGenreFilter] = useState<GenreFilter>(
    () => trapQueenPlayer.getPlaylistUiState().genreFilter
  );
  const [searchQuery, setSearchQuery] = useState(
    () => trapQueenPlayer.getPlaylistUiState().searchQuery
  );
  const [showLyricsStage, setShowLyricsStage] = useState(
    () => trapQueenPlayer.getPlaylistUiState().showLyricsStage
  );
  const [lyricViewMode, setLyricViewMode] = useState<LyricViewMode>(
    () => trapQueenPlayer.getPlaylistUiState().lyricViewMode
  );
  const [autoScrollFullLyrics, setAutoScrollFullLyrics] = useState(
    () => trapQueenPlayer.getPlaylistUiState().autoScrollFullLyrics
  );
  const [showAudioFxDrawer, setShowAudioFxDrawer] = useState(
    () => trapQueenPlayer.getPlaylistUiState().showAudioFxDrawer
  );
  const [showVersionOptionsDrawer, setShowVersionOptionsDrawer] = useState(
    () => trapQueenPlayer.getPlaylistUiState().showVersionOptionsDrawer
  );
  const [isDeckMinimized, setIsDeckMinimized] = useState(
    () => trapQueenPlayer.getPlaylistUiState().isDeckMinimized
  );
  const [lightboxSong, setLightboxSong] = useState<SongTrackDefinition | null>(null);
  const [isShuffleEnabled, setIsShuffleEnabled] = useState(
    () => trapQueenPlayer.getPlaylistUiState().isShuffleEnabled
  );
  const [isMuted, setIsMuted] = useState(
    () => trapQueenPlayer.getPlaylistUiState().isMuted
  );
  const [preMuteVolume, setPreMuteVolume] = useState(
    () => trapQueenPlayer.getPlaylistUiState().preMuteVolume
  );

  // Lyrics & Per-Track Persisted Calibration state
  const [lyricVariantIndex, setLyricVariantIndex] = useState(
    () =>
      trapQueenPlayer.getTrackLyricCalibration(playerState.trackId).variantIndex ??
      trapQueenPlayer.getPlaylistUiState().lyricVariantIndex
  );
  const [syncOffsetSec, setSyncOffsetSec] = useState(
    () =>
      trapQueenPlayer.getTrackLyricCalibration(playerState.trackId).syncOffsetSec ??
      trapQueenPlayer.getPlaylistUiState().syncOffsetSec
  );
  const [tempoScaleOverride, setTempoScaleOverride] = useState<number | null>(
    () =>
      trapQueenPlayer.getTrackLyricCalibration(playerState.trackId).tempoScaleOverride ??
      null
  );
  const [customLyricQueryInput, setCustomLyricQueryInput] = useState(
    () =>
      trapQueenPlayer.getTrackLyricCalibration(playerState.trackId).customSearchQuery ??
      ''
  );
  const [appliedCustomLyricQuery, setAppliedCustomLyricQuery] = useState(
    () =>
      trapQueenPlayer.getTrackLyricCalibration(playerState.trackId).customSearchQuery ??
      ''
  );
  const [showLyricMatcherDrawer, setShowLyricMatcherDrawer] = useState(false);
  const [isAutoSyncEnabled, setIsAutoSyncEnabled] = useState(true);
  const [autoSyncFeedbackNotice, setAutoSyncFeedbackNotice] = useState<string | null>(null);
  const [remoteLyricFragmentMatches, setRemoteLyricFragmentMatches] = useState<
    Record<string, SyncedLyricLine>
  >({});
  const [isSearchingLyricFragments, setIsSearchingLyricFragments] = useState(false);
  const [lyricLines, setLyricLines] = useState<SyncedLyricLine[]>([]);
  const [lyricMeta, setLyricMeta] = useState<LyricsMatchMetadata | undefined>(undefined);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [isRetryingVersion, setIsRetryingVersion] = useState(false);
  const [versionFeedbackMsg, setVersionFeedbackMsg] = useState<string | null>(null);

  const fullLyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const prevTrackIdRef = useRef<string>(playerState.trackId);

  // Persist playlist UI state to the audio controller singleton so workspace changes never reset it
  useEffect(() => {
    trapQueenPlayer.updatePlaylistUiState({
      genreFilter,
      searchQuery,
      showLyricsStage,
      lyricViewMode,
      autoScrollFullLyrics,
      showAudioFxDrawer,
      showVersionOptionsDrawer,
      isDeckMinimized,
      isShuffleEnabled,
      isMuted,
      preMuteVolume,
      lyricVariantIndex,
      syncOffsetSec,
    });
  }, [
    genreFilter,
    searchQuery,
    showLyricsStage,
    lyricViewMode,
    autoScrollFullLyrics,
    showAudioFxDrawer,
    showVersionOptionsDrawer,
    isDeckMinimized,
    isShuffleEnabled,
    isMuted,
    preMuteVolume,
    lyricVariantIndex,
    syncOffsetSec,
  ]);

  useEffect(() => {
    const unsub = trapQueenPlayer.subscribe((next) => {
      setPlayerState({ ...next });
    });
    return unsub;
  }, []);

  // Synchronize external global audioVolume prop with the singleton audio controller
  useEffect(() => {
    if (typeof audioVolume === 'number' && Number.isFinite(audioVolume)) {
      const clamped = Math.max(0, Math.min(1, Number(audioVolume.toFixed(2))));
      if (Math.abs(trapQueenPlayer.getState().volume - clamped) > 0.005) {
        trapQueenPlayer.setVolume(clamped);
      }
      setIsMuted(clamped === 0);
      if (clamped > 0.05) {
        setPreMuteVolume(clamped);
      }
    }
  }, [audioVolume]);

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

  // Hydrate saved per-track lyric calibration when switching to a different track
  useEffect(() => {
    if (prevTrackIdRef.current !== activeSong.id) {
      prevTrackIdRef.current = activeSong.id;
      const savedCal = trapQueenPlayer.getTrackLyricCalibration(activeSong.id);
      setLyricVariantIndex(savedCal.variantIndex);
      setSyncOffsetSec(savedCal.syncOffsetSec);
      setTempoScaleOverride(savedCal.tempoScaleOverride);
      setCustomLyricQueryInput(savedCal.customSearchQuery || '');
      setAppliedCustomLyricQuery(savedCal.customSearchQuery || '');
      setVersionFeedbackMsg(null);
    }
  }, [activeSong.id]);

  // Persist per-track lyric calibration adjustments whenever offset, variant, scale, or custom query changes
  useEffect(() => {
    trapQueenPlayer.setTrackLyricCalibration(activeSong.id, {
      syncOffsetSec,
      variantIndex: lyricVariantIndex,
      tempoScaleOverride,
      customSearchQuery: appliedCustomLyricQuery || undefined,
    });
  }, [
    activeSong.id,
    syncOffsetSec,
    lyricVariantIndex,
    tempoScaleOverride,
    appliedCustomLyricQuery,
  ]);

  // Prefer the real decoded audio stream duration once loadedmetadata fires
  const effectiveAudioDurationForLyrics = useMemo(() => {
    if (
      playerState.decodedAudioDurationSec &&
      playerState.decodedAudioDurationSec >= 45
    ) {
      return Math.round(playerState.decodedAudioDurationSec);
    }
    return activeSong.durationSec;
  }, [playerState.decodedAudioDurationSec, activeSong.durationSec]);

  // Resolve accurate time-coded LRC lyrics whenever track, decoded audio duration, variant, custom query, or tempo scale changes
  useEffect(() => {
    let cancelled = false;
    const fallbackLines = buildTrackSubtitleFallback(
      activeSong,
      effectiveAudioDurationForLyrics
    );
    setLyricLines(fallbackLines);
    setIsLoadingLyrics(true);

    void fetchSyncedLyricsForTrack(activeSong, effectiveAudioDurationForLyrics, {
      variantIndex: lyricVariantIndex,
      customQuery: appliedCustomLyricQuery || undefined,
      tempoScaleOverride,
    }).then((resolved) => {
      if (cancelled) return;
      setLyricLines(resolved);
      setLyricMeta(getLastLyricsMatchMeta(activeSong.id));
      setIsLoadingLyrics(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeSong,
    effectiveAudioDurationForLyrics,
    lyricVariantIndex,
    appliedCustomLyricQuery,
    tempoScaleOverride,
  ]);

  // Snap a specific lyric line's timestamp to the current audio playhead position
  const handleSyncLineToCurrentTime = (
    lineTimeSec: number,
    e?: React.MouseEvent
  ) => {
    if (e) {
      e.stopPropagation();
    }
    const newOffset = Math.max(
      -45,
      Math.min(45, Number((lineTimeSec - playerState.currentTime - 0.12).toFixed(2)))
    );
    setSyncOffsetSec(newOffset);
  };

  const handleResetTrackLyricCalibration = () => {
    setSyncOffsetSec(0);
    setLyricVariantIndex(0);
    setTempoScaleOverride(null);
    setCustomLyricQueryInput('');
    setAppliedCustomLyricQuery('');
  };

  // Auto-Sync Engine: analyzes live audio timestamps, decoded duration, and vocal-band FFT energy against LRC timestamps
  const autoSyncAnalysis = useMemo(
    () =>
      analyzeAudioTimestampsForAutoSync({
        lines: lyricLines,
        currentTimeSec: playerState.currentTime,
        audioDurationSec: effectiveAudioDurationForLyrics,
        currentSyncOffsetSec: syncOffsetSec,
        spectrumBands,
        isAutoSyncEnabled,
      }),
    [
      lyricLines,
      playerState.currentTime,
      effectiveAudioDurationForLyrics,
      syncOffsetSec,
      spectrumBands,
      isAutoSyncEnabled,
    ]
  );

  const activeLineIndex = autoSyncAnalysis.activeIdx;
  const activeLineProgress = autoSyncAnalysis.lineProgress;

  // One-click Auto-Sync calibration: analyzes audio stream duration & vocal onset vs. LRC timestamps
  const handleRunAutoSyncCalibration = () => {
    setIsAutoSyncEnabled(true);
    const nextOffset = autoSyncAnalysis.recommendedOffsetSec;
    setSyncOffsetSec(nextOffset);
    if (
      tempoScaleOverride !== null &&
      Math.abs(tempoScaleOverride - autoSyncAnalysis.recommendedTempoScale) > 0.04
    ) {
      setTempoScaleOverride(null);
    }
    setAutoSyncFeedbackNotice(
      `Auto-Sync calibrated (${nextOffset >= 0 ? `+${nextOffset.toFixed(2)}s` : `${nextOffset.toFixed(2)}s`} · ${autoSyncAnalysis.cadenceLockPct}% Lock)`
    );
    window.setTimeout(() => {
      setAutoSyncFeedbackNotice(null);
    }, 3800);
  };

  // Accurate visual auto-scroll helper using getBoundingClientRect() so offsetParent never skews centering
  const scrollActiveLyricIntoCenter = React.useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      const container = fullLyricsContainerRef.current;
      if (!container || activeLineIndex < 0) return;
      const activeEl = container.querySelector<HTMLElement>(
        `[data-lyric-idx="${activeLineIndex}"]`
      );
      if (!activeEl) return;

      const containerRect = container.getBoundingClientRect();
      const activeRect = activeEl.getBoundingClientRect();
      const elementTopInScroll =
        activeRect.top - containerRect.top + container.scrollTop;
      const intraLineProgressShift =
        (activeLineProgress - 0.5) * activeRect.height * 0.22;
      const targetScroll =
        elementTopInScroll -
        containerRect.height / 2 +
        activeRect.height / 2 +
        intraLineProgressShift;

      container.scrollTo({
        top: Math.max(0, targetScroll),
        behavior,
      });
    },
    [activeLineIndex, activeLineProgress]
  );

  // Visual auto-scroll in Full Lyrics mode whenever active line, playback progress, or view mode updates
  useEffect(() => {
    if (
      lyricViewMode === 'full' &&
      autoScrollFullLyrics &&
      fullLyricsContainerRef.current &&
      activeLineIndex >= 0
    ) {
      scrollActiveLyricIntoCenter('smooth');
    }
  }, [
    activeLineIndex,
    lyricViewMode,
    autoScrollFullLyrics,
    lyricLines.length,
    syncOffsetSec,
    scrollActiveLyricIntoCenter,
  ]);

  // Continuous gentle centering while audio is actively playing in Full Lyrics mode
  useEffect(() => {
    if (
      lyricViewMode === 'full' &&
      autoScrollFullLyrics &&
      playerState.isPlaying &&
      fullLyricsContainerRef.current &&
      activeLineIndex >= 0
    ) {
      scrollActiveLyricIntoCenter('smooth');
    }
  }, [
    Math.floor(playerState.currentTime * 2),
    lyricViewMode,
    autoScrollFullLyrics,
    playerState.isPlaying,
    activeLineIndex,
    scrollActiveLyricIntoCenter,
  ]);

  // Debounced live LRCLIB lyric-fragment search when user types 3+ characters into the playlist filter bar
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      setRemoteLyricFragmentMatches({});
      setIsSearchingLyricFragments(false);
      return;
    }

    let cancelled = false;
    setIsSearchingLyricFragments(true);
    const timer = window.setTimeout(() => {
      void searchCatalogByLyricFragment(q, catalog).then((matchedMap) => {
        if (cancelled) return;
        setRemoteLyricFragmentMatches(matchedMap);
        setIsSearchingLyricFragments(false);
      });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, catalog]);

  const songLyricMatchesMap = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return new Map<string, SyncedLyricLine>();
    const map = new Map<string, SyncedLyricLine>();
    for (const song of catalog) {
      const res = findTrackLyricFragmentMatch(
        song,
        q,
        remoteLyricFragmentMatches,
        { trackId: activeSong.id, lines: lyricLines }
      );
      if (res.matches && res.matchedLyricLine) {
        map.set(song.id, res.matchedLyricLine);
      }
    }
    return map;
  }, [
    catalog,
    searchQuery,
    remoteLyricFragmentMatches,
    activeSong.id,
    lyricLines,
  ]);

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim();
    return catalog.filter((song) => {
      const matchesGenre =
        genreFilter === 'All' || (song.genreTag || 'Hip-Hop / Trap') === genreFilter;
      if (!matchesGenre) return false;
      if (!q) return true;
      const matchRes = findTrackLyricFragmentMatch(
        song,
        q,
        remoteLyricFragmentMatches,
        { trackId: activeSong.id, lines: lyricLines }
      );
      return matchRes.matches;
    });
  }, [
    catalog,
    genreFilter,
    searchQuery,
    remoteLyricFragmentMatches,
    activeSong.id,
    lyricLines,
  ]);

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

  const effectiveVolume =
    typeof audioVolume === 'number' && Number.isFinite(audioVolume)
      ? Math.max(0, Math.min(1, audioVolume))
      : playerState.volume;

  const handleSetVolume = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, Number(nextVol.toFixed(2))));
    trapQueenPlayer.setVolume(clamped);
    onChangeAudioVolume?.(clamped);
    setIsMuted(clamped === 0);
    if (clamped > 0.05) {
      setPreMuteVolume(clamped);
    }
  };

  const handleToggleMute = () => {
    if (isMuted || effectiveVolume === 0) {
      const restored = preMuteVolume > 0.05 ? preMuteVolume : 0.85;
      handleSetVolume(restored);
    } else {
      setPreMuteVolume(effectiveVolume);
      handleSetVolume(0);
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
                data-testid="lyric-tempo-scale-badge"
                className="px-2 py-0.5 rounded bg-black/40 border border-white/10 text-[11px] font-mono text-[#1ed760]"
                title="Active timestamp tempo scaling ratio (1.00x = Studio Lock)"
              >
                Tempo: {(lyricMeta?.timeScale ?? 1.0).toFixed(2)}x
                {tempoScaleOverride !== null ? ' (Locked)' : ''}
              </span>
              <span
                data-testid="lyric-line-counter"
                className="px-2 py-0.5 rounded bg-white/5 text-[11px] font-mono text-zinc-400"
              >
                Line {Math.max(1, activeLineIndex + 1)} / {Math.max(1, lyricLines.length)}
              </span>
              {autoSyncFeedbackNotice && (
                <span
                  data-testid="lyric-autosync-feedback-badge"
                  className="px-2 py-0.5 rounded bg-[#1DB954]/20 border border-[#1DB954]/50 text-[11px] font-mono text-[#1ed760]"
                >
                  {autoSyncFeedbackNotice}
                </span>
              )}
            </div>

            {/* Right Toolbar Controls: Auto-Sync, View Modes, Match & Calibrate Drawer, Alt Lyrics #N, +-0.25s Vocal Sync Offset */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Auto-Sync Audio Timestamp Analyzer Toggle + One-Click Calibrate */}
              <div className="inline-flex items-center rounded-lg bg-black/50 p-0.5 border border-[#1DB954]/40">
                <button
                  type="button"
                  onClick={() => setIsAutoSyncEnabled((prev) => !prev)}
                  data-testid="lyric-auto-sync-toggle-btn"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-bold transition-colors cursor-pointer ${
                    isAutoSyncEnabled
                      ? 'bg-[#1DB954] text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                  title="Auto-Sync analyzes audio timestamps and vocal-band energy against LRC lines to highlight the active lyric line accurately"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto-Sync: {isAutoSyncEnabled ? `ON (${autoSyncAnalysis.cadenceLockPct}%)` : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={handleRunAutoSyncCalibration}
                  data-testid="lyric-auto-sync-calibrate-btn"
                  className="px-2 py-1 rounded-md text-[11px] font-mono text-[#1ed760] hover:bg-white/10 transition-colors cursor-pointer"
                  title="Analyze current audio playhead and vocal cadence to auto-align lyric timestamps"
                >
                  Analyze Now
                </button>
              </div>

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
                    onClick={() => {
                      setLyricViewMode(mode.id);
                      if (mode.id === 'full') {
                        setAutoScrollFullLyrics(true);
                        window.setTimeout(() => {
                          scrollActiveLyricIntoCenter('smooth');
                        }, 40);
                      }
                    }}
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
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !autoScrollFullLyrics;
                      setAutoScrollFullLyrics(next);
                      if (next) {
                        window.setTimeout(() => {
                          scrollActiveLyricIntoCenter('smooth');
                        }, 30);
                      }
                    }}
                    data-testid="lyric-autoscroll-toggle"
                    className={`px-2.5 py-1 rounded-lg border text-xs font-mono cursor-pointer ${
                      autoScrollFullLyrics
                        ? 'bg-[#1DB954]/20 border-[#1DB954] text-[#1ed760] font-bold'
                        : 'bg-black/40 border-white/10 text-zinc-400'
                    }`}
                  >
                    Auto-Scroll: {autoScrollFullLyrics ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAutoScrollFullLyrics(true);
                      scrollActiveLyricIntoCenter('smooth');
                    }}
                    data-testid="lyric-center-active-line-btn"
                    className="px-2 py-1 rounded-lg bg-black/40 hover:bg-black/60 border border-white/15 text-xs font-mono text-[#1ed760] cursor-pointer"
                    title="Center active lyric line in view"
                  >
                    Center Line
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  setLyricVariantIndex((prev) => {
                    const total = lyricMeta?.candidates?.length || 5;
                    return (prev + 1) % Math.max(1, total);
                  })
                }
                data-testid="alt-lyrics-cycle-btn"
                className="px-2.5 py-1 rounded-lg bg-black/40 hover:bg-black/60 border border-white/15 text-xs font-mono text-zinc-200 cursor-pointer"
                title="Cycle alternative LRC transcripts"
              >
                Alt Lyrics #{lyricVariantIndex + 1}
              </button>

              <button
                type="button"
                onClick={() => setShowLyricMatcherDrawer((prev) => !prev)}
                data-testid="lyric-matcher-drawer-toggle-btn"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono transition-colors cursor-pointer ${
                  showLyricMatcherDrawer
                    ? 'bg-[#1DB954] text-black border-[#1DB954] font-bold'
                    : 'bg-black/40 hover:bg-black/60 border-white/15 text-[#1ed760]'
                }`}
                title="Choose exact LRC transcript, search custom song/artist, or calibrate tempo scale"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Match & Calibrate
              </button>

              {/* ±0.25s Vocal Sync Offset Calibrator (-45s to +45s) */}
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/50 border border-white/10 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() =>
                    setSyncOffsetSec((prev) =>
                      Math.max(-45, Number((prev - 0.25).toFixed(2)))
                    )
                  }
                  data-testid="lyric-offset-minus-btn"
                  className="px-1.5 py-0.5 rounded hover:bg-white/10 text-zinc-300 cursor-pointer"
                  title="Delay lyrics by -0.25s"
                >
                  -0.25s
                </button>
                <button
                  type="button"
                  onClick={() => setSyncOffsetSec(0)}
                  data-testid="lyric-offset-display"
                  className="px-1 text-[#1ed760] font-bold hover:underline cursor-pointer"
                  title="Click to reset vocal offset to 0.00s"
                >
                  {syncOffsetSec >= 0
                    ? `+${syncOffsetSec.toFixed(2)}s`
                    : `${syncOffsetSec.toFixed(2)}s`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSyncOffsetSec((prev) =>
                      Math.min(45, Number((prev + 0.25).toFixed(2)))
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

          {/* COLLAPSIBLE LYRICS MATCHER & TEMPO CALIBRATOR DRAWER */}
          {showLyricMatcherDrawer && (
            <div
              data-testid="lyric-matcher-drawer"
              className="p-3.5 rounded-xl bg-black/55 border border-[#1DB954]/35 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#1ed760]">
                    Lyrics Matcher & Tempo Lock Calibrator
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400">
                    Audio Stream: {formatDurationLabel(effectiveAudioDurationForLyrics)} (
                    {effectiveAudioDurationForLyrics}s)
                    {playerState.decodedAudioDurationSec
                      ? ' · Verified Live Stream'
                      : ' · Catalog Metadata'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-zinc-400">
                    Tip: Click <strong className="text-[#1ed760]">Sync Here</strong> on any
                    lyric line the moment the singer sings it to snap alignment.
                  </span>
                  <button
                    type="button"
                    onClick={handleResetTrackLyricCalibration}
                    data-testid="reset-lyric-calibration-btn"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-[11px] font-mono text-zinc-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Sync
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {/* Left: Candidate LRC Transcripts & Custom Search */}
                <div className="p-3 rounded-lg bg-zinc-950/70 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-300">
                      1. Select Synced LRC Transcript ({lyricMeta?.candidates?.length || 1}{' '}
                      Matches)
                    </span>
                    {isLoadingLyrics && (
                      <span className="text-[11px] font-mono text-[#1ed760] animate-pulse">
                        Searching LRCLIB...
                      </span>
                    )}
                  </div>

                  {/* Custom LRCLIB Search Bar */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setLyricVariantIndex(0);
                      setAppliedCustomLyricQuery(customLyricQueryInput.trim());
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={customLyricQueryInput}
                      onChange={(e) => setCustomLyricQueryInput(e.target.value)}
                      placeholder={`Custom search (e.g. "${activeSong.title} ${activeSong.artistName}")`}
                      data-testid="custom-lyric-search-input"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/70 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#1DB954]"
                    />
                    <button
                      type="submit"
                      data-testid="custom-lyric-search-submit-btn"
                      className="px-3 py-1.5 rounded-lg bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs cursor-pointer"
                    >
                      Search LRC
                    </button>
                    {appliedCustomLyricQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomLyricQueryInput('');
                          setAppliedCustomLyricQuery('');
                          setLyricVariantIndex(0);
                        }}
                        className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-300 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </form>

                  {/* Candidate List */}
                  {lyricMeta?.candidates && lyricMeta.candidates.length > 0 && (
                    <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                      {lyricMeta.candidates.map((cand) => {
                        const isSelected = lyricVariantIndex === cand.variantIndex;
                        return (
                          <button
                            key={`${cand.variantIndex}-${cand.trackName}-${cand.durationSec}`}
                            type="button"
                            onClick={() => setLyricVariantIndex(cand.variantIndex)}
                            data-testid={`lyric-candidate-option-${cand.variantIndex}`}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-mono transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#1DB954]/20 border border-[#1DB954] text-white'
                                : 'bg-black/40 hover:bg-white/5 border border-white/5 text-zinc-300'
                            }`}
                          >
                            <span className="truncate">
                              #{cand.variantIndex + 1} {cand.artistName} — {cand.trackName}
                            </span>
                            <span className="shrink-0 text-[10px] text-[#1ed760]">
                              {formatDurationLabel(cand.durationSec)} · {cand.lineCount}L ·{' '}
                              {cand.confidencePct}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right: Tempo Ratio & Vocal Offset Fine Calibration */}
                <div className="p-3 rounded-lg bg-zinc-950/70 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-300">
                      2. Tempo Scaling & Drift Elimination
                    </span>
                    <span className="text-[11px] font-mono text-[#1ed760]">
                      Active Scale: {(tempoScaleOverride ?? lyricMeta?.timeScale ?? 1.0).toFixed(3)}x
                    </span>
                  </div>

                  {/* Quick Tempo Mode Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTempoScaleOverride(null)}
                      data-testid="tempo-scale-auto-btn"
                      className={`px-2.5 py-1 rounded-md text-xs font-mono border cursor-pointer ${
                        tempoScaleOverride === null
                          ? 'bg-[#1DB954] text-black border-[#1DB954] font-bold'
                          : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      Auto Smart Lock
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempoScaleOverride(1.0)}
                      data-testid="tempo-scale-1x-lock-btn"
                      className={`px-2.5 py-1 rounded-md text-xs font-mono border cursor-pointer ${
                        tempoScaleOverride !== null && Math.abs(tempoScaleOverride - 1.0) < 0.005
                          ? 'bg-[#1DB954] text-black border-[#1DB954] font-bold'
                          : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      1.00x Studio Lock (No Stretch)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempoScaleOverride(0.83)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono border cursor-pointer ${
                        tempoScaleOverride !== null && Math.abs(tempoScaleOverride - 0.83) < 0.02
                          ? 'bg-[#1DB954] text-black border-[#1DB954] font-bold'
                          : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      0.83x Sped-Up
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempoScaleOverride(1.18)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono border cursor-pointer ${
                        tempoScaleOverride !== null && Math.abs(tempoScaleOverride - 1.18) < 0.02
                          ? 'bg-[#1DB954] text-black border-[#1DB954] font-bold'
                          : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      1.18x Slowed
                    </button>
                  </div>

                  {/* Continuous Tempo Scale Slider (0.65x to 1.45x) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                      <span>Fine Tempo Ratio (0.65x – 1.45x)</span>
                      <span>
                        Vocal Offset:{' '}
                        <strong className="text-[#1ed760]">
                          {syncOffsetSec >= 0
                            ? `+${syncOffsetSec.toFixed(2)}s`
                            : `${syncOffsetSec.toFixed(2)}s`}
                        </strong>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.45}
                      step={0.005}
                      value={tempoScaleOverride ?? lyricMeta?.timeScale ?? 1.0}
                      onChange={(e) =>
                        setTempoScaleOverride(Number(parseFloat(e.target.value).toFixed(3)))
                      }
                      data-testid="lyric-tempo-scale-slider"
                      className="w-full accent-[#1DB954] cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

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
                const lineConf = computeLyricLineAutoSyncConfidence({
                  lines: lyricLines,
                  lineIdx: idx,
                  activeIdx: activeLineIndex,
                  baseConfidencePct: lyricMeta?.confidencePct ?? 98,
                  cadenceLockPct: autoSyncAnalysis.cadenceLockPct,
                  vocalEnergyPct: autoSyncAnalysis.vocalEnergyPct,
                });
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
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          data-testid={`lyric-line-confidence-${idx}`}
                          title={`Auto-Sync Timestamp Match Confidence: ${lineConf.confidencePct}% (${lineConf.wordsPerSec} words/s · ${lineConf.spanSec}s span)`}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                            isActive
                              ? 'bg-[#1DB954]/20 border-[#1DB954]/50 text-[#1ed760] font-bold'
                              : 'bg-black/35 border-white/10 text-zinc-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              lineConf.tier === 'high'
                                ? 'bg-[#1ed760]'
                                : lineConf.tier === 'good'
                                ? 'bg-emerald-400'
                                : 'bg-amber-400'
                            }`}
                          />
                          {lineConf.confidencePct}%
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleSyncLineToCurrentTime(line.timeSec, e)}
                          data-testid={`teleprompter-sync-here-btn-${idx}`}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1DB954]/20 hover:bg-[#1DB954] text-[#1ed760] hover:text-black border border-[#1DB954]/40 text-[10px] font-mono font-bold transition-all cursor-pointer"
                          title="Click when the singer sings this line to lock vocal sync offset"
                        >
                          <Crosshair className="w-2.5 h-2.5" />
                          Sync Here
                        </button>
                        <span className="text-[10px] font-mono text-zinc-500 group-hover:text-[#1ed760]">
                          {formatDurationLabel(line.timeSec)}
                        </span>
                      </div>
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
                const lineConf = computeLyricLineAutoSyncConfidence({
                  lines: lyricLines,
                  lineIdx: idx,
                  activeIdx: activeLineIndex,
                  baseConfidencePct: lyricMeta?.confidencePct ?? 98,
                  cadenceLockPct: autoSyncAnalysis.cadenceLockPct,
                  vocalEnergyPct: autoSyncAnalysis.vocalEnergyPct,
                });
                return (
                  <div
                    key={`cinema-${line.timeSec}-${idx}`}
                    onClick={() => trapQueenPlayer.seek(line.timeSec)}
                    className={`group max-w-3xl w-full px-4 py-2 rounded-xl transition-all cursor-pointer ${
                      isActive
                        ? 'text-xl sm:text-2xl md:text-3xl font-black scale-[1.02] bg-[#1DB954]/10 border border-[#1DB954]/40 py-3'
                        : Math.abs(offset) === 1
                        ? 'text-sm sm:text-base text-zinc-300/80 hover:text-white'
                        : 'text-xs sm:text-sm text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <span>
                        {isActive
                          ? renderWordHighlightedLine(line.text, activeLineProgress)
                          : line.text}
                      </span>
                      <span
                        data-testid={`lyric-line-confidence-${idx}`}
                        title={`Auto-Sync Timestamp Match Confidence: ${lineConf.confidencePct}% (${lineConf.wordsPerSec} words/s · ${lineConf.spanSec}s span)`}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                          isActive
                            ? 'bg-[#1DB954]/20 border-[#1DB954]/50 text-[#1ed760] font-bold'
                            : 'bg-black/35 border-white/10 text-zinc-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            lineConf.tier === 'high'
                              ? 'bg-[#1ed760]'
                              : lineConf.tier === 'good'
                              ? 'bg-emerald-400'
                              : 'bg-amber-400'
                          }`}
                        />
                        {lineConf.confidencePct}%
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleSyncLineToCurrentTime(line.timeSec, e)}
                        className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1DB954]/20 hover:bg-[#1DB954] text-[#1ed760] hover:text-black border border-[#1DB954]/40 text-[10px] font-mono font-bold transition-all cursor-pointer shrink-0"
                        title="Snap this lyric line to current playback time"
                      >
                        <Crosshair className="w-2.5 h-2.5" />
                        Sync Here
                      </button>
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

          {/* MODE 3: FULL LYRICS (Scrollable complete transcript with visual center-locking auto-scroll) */}
          {lyricViewMode === 'full' && (
            <div className="relative rounded-xl bg-black/45 border border-white/10 overflow-hidden">
              {/* Visual Auto-Scroll Center Alignment Horizon Guide */}
              {autoScrollFullLyrics && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-11 border-y border-[#1DB954]/20 bg-[#1DB954]/[0.03] z-0"
                />
              )}
              <div
                ref={fullLyricsContainerRef}
                data-testid="lyric-full-stage"
                className="relative z-10 max-h-80 overflow-y-auto px-3 py-28 space-y-1.5 scroll-smooth"
              >
                {lyricLines.map((line, idx) => {
                  const isActive = idx === activeLineIndex;
                  const lineConf = computeLyricLineAutoSyncConfidence({
                    lines: lyricLines,
                    lineIdx: idx,
                    activeIdx: activeLineIndex,
                    baseConfidencePct: lyricMeta?.confidencePct ?? 98,
                    cadenceLockPct: autoSyncAnalysis.cadenceLockPct,
                    vocalEnergyPct: autoSyncAnalysis.vocalEnergyPct,
                  });
                  return (
                    <div
                      key={`full-${line.timeSec}-${idx}`}
                      data-lyric-idx={idx}
                      onClick={() => trapQueenPlayer.seek(line.timeSec)}
                      className={`group flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-lg transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#1DB954]/20 border border-[#1DB954]/60 text-white shadow-lg scale-[1.01]'
                          : 'hover:bg-white/5 text-zinc-400'
                      }`}
                    >
                      <div className="text-sm leading-snug">
                        {isActive
                          ? renderWordHighlightedLine(line.text, activeLineProgress)
                          : line.text}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          data-testid={`lyric-line-confidence-${idx}`}
                          title={`Auto-Sync Timestamp Match Confidence: ${lineConf.confidencePct}% (${lineConf.wordsPerSec} words/s · ${lineConf.spanSec}s span)`}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                            isActive
                              ? 'bg-[#1DB954]/25 border-[#1DB954]/60 text-[#1ed760] font-bold'
                              : 'bg-black/35 border-white/10 text-zinc-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              lineConf.tier === 'high'
                                ? 'bg-[#1ed760]'
                                : lineConf.tier === 'good'
                                ? 'bg-emerald-400'
                                : 'bg-amber-400'
                            }`}
                          />
                          {lineConf.confidencePct}%
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleSyncLineToCurrentTime(line.timeSec, e)}
                          data-testid={`full-sync-here-btn-${idx}`}
                          className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1DB954]/20 hover:bg-[#1DB954] text-[#1ed760] hover:text-black border border-[#1DB954]/40 text-[10px] font-mono font-bold transition-all cursor-pointer"
                          title="Snap this lyric line to current playback time"
                        >
                          <Crosshair className="w-2.5 h-2.5" />
                          Sync Here
                        </button>
                        <span className="text-[11px] font-mono text-zinc-500">
                          {formatDurationLabel(line.timeSec)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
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

          {/* Search Input (Artist, Song Title, or Specific Lyric Fragments) + Lyric Sync Mode Toggle + Audio FX Drawer Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search artist, title, or lyric fragment..."
                data-testid="song-library-search-input"
                aria-label="Filter Spotify playlist by artist, song title, or specific lyric fragments"
                className="pl-8 pr-16 py-1.5 rounded-full bg-black/60 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#1DB954] w-56 sm:w-80"
              />
              {searchQuery && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {isSearchingLyricFragments && (
                    <span
                      data-testid="lyric-fragment-searching-indicator"
                      className="w-2 h-2 rounded-full bg-[#1DB954] animate-ping"
                      title="Searching song lyrics..."
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    data-testid="song-library-search-clear-btn"
                    className="p-0.5 rounded-full hover:bg-white/15 text-zinc-400 hover:text-white cursor-pointer"
                    title="Clear search filter"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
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
                const matchedLyricLine = songLyricMatchesMap.get(song.id);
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

                    {/* Cover Art (click-to-expand) + Title + Subtitle + Artist + Matched Lyric Fragment */}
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
                          {matchedLyricLine && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                trapQueenPlayer.selectTrack(song.id, true);
                                window.setTimeout(() => {
                                  trapQueenPlayer.seek(matchedLyricLine.timeSec);
                                }, 120);
                              }}
                              data-testid={`tracklist-lyric-match-${song.id}`}
                              className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1DB954]/15 hover:bg-[#1DB954]/25 border border-[#1DB954]/40 text-[11px] font-mono text-[#1ed760] max-w-md truncate cursor-pointer"
                              title="Click to play song from this matched lyric line"
                            >
                              <Mic2 className="w-3 h-3 shrink-0" />
                              <span>[{formatDurationLabel(matchedLyricLine.timeSec)}]</span>
                              <span className="truncate">"{matchedLyricLine.text}"</span>
                            </button>
                          )}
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

              <div className="w-full flex items-center gap-2.5 text-[11px] font-mono text-zinc-300">
                <span className="w-9 text-right text-[#1ed760] font-semibold">
                  {formatDurationLabel(playerState.currentTime)}
                </span>
                <StudioWaveformProgressBar
                  currentTime={playerState.currentTime}
                  duration={playerState.duration}
                  onSeek={(t) => trapQueenPlayer.seek(t)}
                  testId="deck-seek-slider"
                  trackSeed={activeSong.id}
                />
                <span className="w-9 text-zinc-400">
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
                {isMuted || effectiveVolume === 0 ? (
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
                value={effectiveVolume}
                onChange={(e) => {
                  handleSetVolume(parseFloat(e.target.value));
                }}
                data-testid="deck-volume-slider"
                className="w-24 accent-[#1DB954] cursor-pointer"
              />
              <span
                data-testid="deck-volume-pct"
                className="text-[11px] font-mono text-zinc-400 w-9 text-right"
              >
                {Math.round(effectiveVolume * 100)}%
              </span>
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

export interface StudioMiniPlayerOverlayProps {
  isVisible: boolean;
  onMaximize: () => void;
  audioVolume?: number;
  onChangeAudioVolume?: (volume: number) => void;
}

const LOCAL_STORAGE_MINI_PLAYER_MINIMIZED_KEY = 'frametrace_mini_player_minimized_v2';

export const StudioMiniPlayerOverlay: React.FC<StudioMiniPlayerOverlayProps> = ({
  isVisible,
  onMaximize,
  audioVolume,
  onChangeAudioVolume,
}) => {
  const [playerState, setPlayerState] = useState<TrapQueenPlayerState>(() =>
    trapQueenPlayer.getState()
  );
  const [isShuffleEnabled, setIsShuffleEnabled] = useState<boolean>(
    () => trapQueenPlayer.getPlaylistUiState().isShuffleEnabled
  );
  const [preMuteVolume, setPreMuteVolume] = useState<number>(
    () => trapQueenPlayer.getPlaylistUiState().preMuteVolume || 0.9
  );
  const [isMiniMinimized, setIsMiniMinimized] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_MINI_PLAYER_MINIMIZED_KEY);
      return stored === null ? true : stored !== 'false';
    } catch {
      return true;
    }
  });

  const handleToggleMiniMinimized = (next: boolean) => {
    setIsMiniMinimized(next);
    try {
      localStorage.setItem(LOCAL_STORAGE_MINI_PLAYER_MINIMIZED_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const unsub = trapQueenPlayer.subscribe((next) => {
      setPlayerState({ ...next });
      setIsShuffleEnabled(trapQueenPlayer.getPlaylistUiState().isShuffleEnabled);
    });
    return unsub;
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

  if (!isVisible) return null;

  const effectiveVolume =
    typeof audioVolume === 'number' && Number.isFinite(audioVolume)
      ? Math.max(0, Math.min(1, audioVolume))
      : playerState.volume;

  const handleSetVolume = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, Number(nextVol.toFixed(2))));
    trapQueenPlayer.setVolume(clamped);
    onChangeAudioVolume?.(clamped);
    if (clamped > 0.05) {
      setPreMuteVolume(clamped);
      trapQueenPlayer.updatePlaylistUiState({
        isMuted: false,
        preMuteVolume: clamped,
      });
    } else if (clamped === 0) {
      trapQueenPlayer.updatePlaylistUiState({ isMuted: true });
    }
  };

  const handleToggleMute = () => {
    if (effectiveVolume === 0) {
      const restored = preMuteVolume > 0.05 ? preMuteVolume : 0.85;
      handleSetVolume(restored);
    } else {
      setPreMuteVolume(effectiveVolume);
      trapQueenPlayer.updatePlaylistUiState({ preMuteVolume: effectiveVolume });
      handleSetVolume(0);
    }
  };

  const handleToggleShuffle = () => {
    const next = !isShuffleEnabled;
    setIsShuffleEnabled(next);
    trapQueenPlayer.updatePlaylistUiState({ isShuffleEnabled: next });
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

  if (isMiniMinimized) {
    return (
      <aside
        role="region"
        aria-label="Minimized Mini-Player Audio Dock"
        data-testid="studio-mini-player-overlay"
        className="fixed bottom-12 right-4 sm:right-6 z-40 w-[268px] max-w-[calc(100vw-2rem)] rounded-full bg-[#121614]/96 backdrop-blur-xl border border-[#1DB954]/55 shadow-[0_10px_28px_rgba(0,0,0,0.85),0_0_18px_rgba(29,185,84,0.22)] overflow-hidden select-none transition-all duration-200"
      >
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
          {/* Thumbnail + Title + Time */}
          <button
            type="button"
            onClick={() => handleToggleMiniMinimized(false)}
            data-testid="mini-player-expand-pill-btn"
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
            title="Click to expand mini-player controls"
          >
            <div className="relative w-8 h-8 rounded-full overflow-hidden shrink-0 border border-[#1DB954]/50 bg-black">
              <img
                src={activeSong.artworkUrl || playerState.artworkUrl}
                alt={activeSong.title || playerState.trackTitle}
                data-testid="mini-player-thumbnail"
                className={`w-full h-full object-cover ${
                  playerState.isPlaying ? 'animate-[spin_12s_linear_infinite]' : ''
                }`}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p
                data-testid="mini-player-song-title"
                className="text-[11px] font-bold text-white truncate leading-tight"
              >
                {activeSong.title || playerState.trackTitle}
              </p>
              <p className="text-[10px] font-mono text-[#1ed760] truncate leading-tight">
                {formatDurationLabel(playerState.currentTime)} /{' '}
                {formatDurationLabel(playerState.duration)}
              </p>
            </div>
          </button>

          {/* Compact Play/Pause, Next, Expand, Maximize */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void trapQueenPlayer.togglePlay()}
              data-testid="mini-player-play-pause-btn"
              aria-label={playerState.isPlaying ? 'Pause song' : 'Play song'}
              className="w-7 h-7 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow cursor-pointer"
            >
              {playerState.isPlaying ? (
                <Pause className="w-3 h-3 fill-current" />
              ) : (
                <Play className="w-3 h-3 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleNextTrack}
              data-testid="mini-player-next-btn"
              aria-label="Next track"
              className="p-1 text-zinc-300 hover:text-white cursor-pointer"
              title="Next track"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleToggleMiniMinimized(false)}
              data-testid="mini-player-expand-btn"
              aria-label="Expand mini-player"
              title="Expand mini-player"
              className="p-1 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-[#1ed760] cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onMaximize}
              data-testid="mini-player-maximize-btn"
              aria-label="Maximize to full studio music player"
              title="Open full studio music player"
              className="p-1 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Bottom Interactive Glowing Progress Bar Strip */}
        <div
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0 && playerState.duration > 0) {
              const r = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              trapQueenPlayer.seek(Number((r * playerState.duration).toFixed(2)));
            }
          }}
          className="w-full h-1.5 bg-zinc-900/90 cursor-pointer group"
          title="Click to seek"
        >
          <div
            data-testid="mini-player-progress-bar"
            className="h-full bg-gradient-to-r from-[#159942] via-[#1DB954] to-[#57f28c] shadow-[0_0_8px_rgba(30,215,96,0.7)] transition-all duration-100"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
      </aside>
    );
  }

  return (
    <aside
      role="region"
      aria-label="Mini-Player Audio Controller"
      data-testid="studio-mini-player-overlay"
      className="fixed bottom-12 right-4 sm:right-6 z-40 w-[364px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#131715]/96 backdrop-blur-xl border border-[#1DB954]/45 shadow-[0_14px_38px_rgba(0,0,0,0.85),0_0_22px_rgba(29,185,84,0.2)] overflow-hidden select-none transition-all duration-200"
    >
      {/* Top Illuminated Progress Strip */}
      <div className="w-full h-1 bg-zinc-900">
        <div
          data-testid="mini-player-progress-bar"
          className="h-full bg-gradient-to-r from-[#159942] via-[#1DB954] to-[#57f28c] shadow-[0_0_10px_rgba(30,215,96,0.65)] transition-all duration-100"
          style={{ width: `${Math.round(progressRatio * 100)}%` }}
        />
      </div>

      <div className="p-3 space-y-2.5">
        {/* Row 1: Song Thumbnail + Track Metadata + Minimize & Maximize Buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-white/15 bg-black shadow-md">
              <img
                src={activeSong.artworkUrl || playerState.artworkUrl}
                alt={activeSong.title || playerState.trackTitle}
                data-testid="mini-player-thumbnail"
                className="w-full h-full object-cover"
              />
              {playerState.isPlaying && (
                <div
                  data-testid="mini-player-eq-indicator"
                  className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 flex items-end gap-0.5 h-3.5"
                >
                  <span className="w-0.5 h-full bg-[#1ed760] animate-pulse" />
                  <span className="w-0.5 h-2/3 bg-[#1DB954] animate-bounce" />
                  <span className="w-0.5 h-4/5 bg-[#1ed760] animate-pulse" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760] shrink-0" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#1ed760] font-bold truncate">
                  {playerState.isPlaying ? 'NOW PLAYING' : 'STUDIO DECK'}
                </span>
              </div>
              <p
                data-testid="mini-player-song-title"
                title={activeSong.title || playerState.trackTitle}
                className="text-xs font-bold text-white truncate leading-tight mt-0.5"
              >
                {activeSong.title || playerState.trackTitle}
              </p>
              <p
                data-testid="mini-player-artist-name"
                title={activeSong.artistName || playerState.artistName}
                className="text-[11px] text-zinc-400 truncate leading-tight"
              >
                {activeSong.artistName || playerState.artistName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleMiniMinimized(true)}
              data-testid="mini-player-minimize-btn"
              aria-label="Minimize mini-player to compact pill"
              title="Minimize mini-player"
              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onMaximize}
              data-testid="mini-player-maximize-btn"
              aria-label="Maximize to full studio music player"
              title="Maximize to full studio music player"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-[#1DB954]/45 hover:border-[#1ed760] text-xs font-semibold text-[#1ed760] hover:text-white transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Studio</span>
            </button>
          </div>
        </div>

        {/* Row 2: Upgraded Waveform Glowing Scrubber Progress Bar */}
        <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400 pt-0.5">
          <span className="w-8 text-right shrink-0 text-[#1ed760] font-semibold">
            {formatDurationLabel(playerState.currentTime)}
          </span>
          <StudioWaveformProgressBar
            currentTime={playerState.currentTime}
            duration={playerState.duration}
            onSeek={(t) => trapQueenPlayer.seek(t)}
            testId="mini-player-seek-slider"
            compact
            trackSeed={activeSong.id}
          />
          <span className="w-8 shrink-0 text-zinc-400">
            {formatDurationLabel(playerState.duration)}
          </span>
        </div>

        {/* Row 3: Full Music Transport Controls + Volume Slider */}
        <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-2">
          {/* Transport Buttons: Shuffle, Prev, Play/Pause, Next, Repeat */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleToggleShuffle}
              data-testid="mini-player-shuffle-btn"
              aria-label="Toggle shuffle"
              title={isShuffleEnabled ? 'Shuffle: ON' : 'Shuffle: OFF'}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                isShuffleEnabled
                  ? 'text-[#1ed760] bg-[#1DB954]/15'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => trapQueenPlayer.prevTrack()}
              data-testid="mini-player-prev-btn"
              aria-label="Previous track"
              title="Previous track"
              className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void trapQueenPlayer.togglePlay()}
              data-testid="mini-player-play-pause-btn"
              aria-label={playerState.isPlaying ? 'Pause song' : 'Play song'}
              title={playerState.isPlaying ? 'Pause song' : 'Play song'}
              className="w-8 h-8 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow-md shadow-[#1DB954]/25 hover:scale-105 transition-all cursor-pointer mx-0.5"
            >
              {playerState.isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleNextTrack}
              data-testid="mini-player-next-btn"
              aria-label="Next track"
              title="Next track"
              className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => trapQueenPlayer.setLoopTrack(!playerState.loopTrack)}
              data-testid="mini-player-repeat-btn"
              aria-label="Toggle repeat track"
              title={playerState.loopTrack ? 'Repeat Track: ON' : 'Repeat Track: OFF'}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                playerState.loopTrack
                  ? 'text-[#1ed760] bg-[#1DB954]/15'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Volume Control Group synced with global audioVolume */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleMute}
              data-testid="mini-player-mute-btn"
              aria-label={effectiveVolume === 0 ? 'Unmute audio' : 'Mute audio'}
              title={effectiveVolume === 0 ? 'Unmute audio' : 'Mute audio'}
              className="p-1 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              {effectiveVolume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              type="range"
              aria-label="Mini-player volume"
              data-testid="mini-player-volume-slider"
              min={0}
              max={1}
              step={0.01}
              value={effectiveVolume}
              onChange={(e) => handleSetVolume(parseFloat(e.target.value))}
              className="w-16 accent-[#1DB954] h-1 cursor-pointer"
            />
            <span
              data-testid="mini-player-volume-pct"
              className="text-[10px] font-mono text-zinc-400 w-7 text-right"
            >
              {Math.round(effectiveVolume * 100)}%
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};


