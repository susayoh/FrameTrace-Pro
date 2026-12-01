import React from 'react';
import {
  Sparkles,
  Search,
  Check,
  Quote,
  Calendar,
  Eye,
  Compass,
  ShieldCheck,
  Video,
  AlertTriangle,
  Wand2,
  Filter,
} from 'lucide-react';
import { DescriptionSubjectCategory } from '../../types/frametrace';
import {
  CATEGORY_OPTIONS,
  DescriptionProviderOption,
  DescriptionSearchEngineMode,
  DescriptionSerpApiStatusTelemetry,
  detectClientPreviewCategory,
  ENGINE_OPTIONS,
  EXAMPLE_SUBJECT_PRESETS,
  formatResolvedCategoryDisplayLabel,
  INTENT_CATEGORY_OPTIONS,
  PROVIDER_SELECTOR_OPTIONS,
  SearchDepthMode,
  SearchIntentCategory,
} from './descriptionSearchUtils';

export interface SearchFilterToolbarProps {
  description: string;
  setDescription: (val: string) => void;
  subjectCategory: DescriptionSubjectCategory;
  setSubjectCategory: (val: DescriptionSubjectCategory) => void;
  eraOrYearHint: string;
  setEraOrYearHint: (val: string) => void;
  quoteOrDialogueHint: string;
  setQuoteOrDialogueHint: (val: string) => void;
  visualDetailsHint: string;
  setVisualDetailsHint: (val: string) => void;
  engineMode: DescriptionSearchEngineMode;
  setEngineMode: (val: DescriptionSearchEngineMode) => void;
  safeSearchOff: boolean;
  onToggleSafeSearchOff: () => void;
  excludeEncyclopedia: boolean;
  setExcludeEncyclopedia: React.Dispatch<React.SetStateAction<boolean>>;
  smartQueryMode: boolean;
  setSmartQueryMode: React.Dispatch<React.SetStateAction<boolean>>;
  smartQueryBoost: boolean;
  setSmartQueryBoost: React.Dispatch<React.SetStateAction<boolean>>;
  intentCategory: SearchIntentCategory;
  onSelectIntentCategory: (cat: SearchIntentCategory) => void;
  strictRelevance: boolean;
  setStrictRelevance: React.Dispatch<React.SetStateAction<boolean>>;
  hasThumbnailOnly: boolean;
  setHasThumbnailOnly: React.Dispatch<React.SetStateAction<boolean>>;
  searchDepth: SearchDepthMode;
  onSelectSearchDepth: (depth: SearchDepthMode) => void;
  activeProviderPref: DescriptionProviderOption;
  onSelectProvider: (provider: DescriptionProviderOption) => void;
  searxngUrl: string;
  setSearxngUrl: (url: string) => void;
  isTestingSearxng: boolean;
  searxngTestResult: { ok: boolean; message: string } | null;
  setSearxngTestResult: (res: { ok: boolean; message: string } | null) => void;
  onSaveAndTestSearxngInline: () => Promise<void> | void;
  serpapiStatus: DescriptionSerpApiStatusTelemetry | null;
  isSerpApiMissing: boolean;
  isSearching: boolean;
  onSearch: (e?: React.FormEvent) => void;
  onClearForm: () => void;
  onApplyExampleSubjectPreset: (preset: (typeof EXAMPLE_SUBJECT_PRESETS)[number]) => void;
}

export const SearchFilterToolbar: React.FC<SearchFilterToolbarProps> = ({
  description,
  setDescription,
  subjectCategory,
  setSubjectCategory,
  eraOrYearHint,
  setEraOrYearHint,
  quoteOrDialogueHint,
  setQuoteOrDialogueHint,
  visualDetailsHint,
  setVisualDetailsHint,
  engineMode,
  setEngineMode,
  safeSearchOff,
  onToggleSafeSearchOff,
  excludeEncyclopedia,
  setExcludeEncyclopedia,
  smartQueryMode,
  setSmartQueryMode,
  smartQueryBoost,
  setSmartQueryBoost,
  intentCategory,
  onSelectIntentCategory,
  strictRelevance,
  setStrictRelevance,
  hasThumbnailOnly,
  setHasThumbnailOnly,
  searchDepth,
  onSelectSearchDepth,
  activeProviderPref,
  onSelectProvider,
  searxngUrl,
  setSearxngUrl,
  isTestingSearxng,
  searxngTestResult,
  setSearxngTestResult,
  onSaveAndTestSearxngInline,
  serpapiStatus,
  isSerpApiMissing,
  isSearching,
  onSearch,
  onClearForm,
  onApplyExampleSubjectPreset,
}) => {
  const wordCount = description
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const formatProviderBadgeLabel = (status: DescriptionSerpApiStatusTelemetry) => {
    const used = status.providerUsed || status.providerMode || activeProviderPref;
    if (used === 'searxng') return 'SearXNG (0 credits)';
    if (used === 'serper') return 'Serper.dev';
    if (used === 'serpapi') return 'SerpApi';
    if (used === 'hybrid') return 'Multi-Provider Hybrid';
    return String(used);
  };

  const combinedPreviewText = [
    description,
    visualDetailsHint,
    quoteOrDialogueHint,
    eraOrYearHint,
  ]
    .filter(Boolean)
    .join(' ');
  const livePreviewDetected = detectClientPreviewCategory(
    combinedPreviewText,
    subjectCategory
  );
  const activeDetectedCategory =
    intentCategory === 'auto'
      ? livePreviewDetected ||
        (serpapiStatus?.resolvedCategory &&
        serpapiStatus.resolvedCategory !== 'general'
          ? serpapiStatus.resolvedCategory
          : null)
      : null;
  const detectedLabel = formatResolvedCategoryDisplayLabel(activeDetectedCategory);

  const getCleanEngineDisplay = (opt: (typeof ENGINE_OPTIONS)[number]) => {
    switch (opt.id) {
      case 'google_videos':
        return { label: 'Videos', badge: 'Direct Video Index' };
      case 'google':
        return { label: 'Web', badge: 'Deep Web & Articles' };
      case 'yandex':
        return { label: 'Global Index', badge: 'International & Mirrors' };
      case 'all':
        return { label: 'All Sources', badge: 'FrameTrace Omni' };
      default:
        return { label: opt.label, badge: opt.badge };
    }
  };

  return (
    <>
      {/* Header Bar with FrameTrace Engine Live Status Badge */}
      <div className="px-4 py-3 border-b border-[#33312E] bg-[#181715]/95 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center">
            <Compass className="w-3.5 h-3.5 text-[#D97757]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                Search Engine
              </h2>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30">
                FrameTrace Engine · Multi-Source Video &amp; Web Finder
              </span>
            </div>
            <p className="text-[11px] text-[#A6A29A] mt-0.5">
              Unified video, web &amp; global discovery engine with multi-source QA consensus verification.
            </p>
          </div>
        </div>

        {/* FrameTrace Engine Status Telemetry Badge */}
        <div
          data-testid="describe-serpapi-status-badge"
          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono flex flex-wrap items-center gap-2 ${
            (serpapiStatus?.error || serpapiStatus?.searxngError) && (serpapiStatus?.totalResults ?? 0) === 0
              ? 'bg-[#C85A5A]/15 border-[#C85A5A]/40 text-[#F2B8B8]'
              : serpapiStatus?.called && serpapiStatus.totalResults > 0
                ? 'bg-[#6B9E78]/15 border-[#6B9E78]/40 text-[#CBE3D0]'
                : 'bg-[#22211E] border-[#383632] text-[#C7C4BC]'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              (serpapiStatus?.error || serpapiStatus?.searxngError) && (serpapiStatus?.totalResults ?? 0) === 0
                ? 'bg-[#C85A5A]'
                : serpapiStatus?.called
                  ? 'bg-[#6B9E78]'
                  : 'bg-[#D97757]'
            }`}
          />
          {serpapiStatus && serpapiStatus.called ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold" data-testid="describe-status-provider-label">
                FrameTrace Engine
              </span>
              <span>·</span>
              <span className="font-semibold" data-testid="describe-status-engines-label">
                Active
              </span>
              <span>·</span>
              <span className="font-semibold text-[#ECEAE4]" data-testid="describe-status-results-count">
                {serpapiStatus.totalResults} verified {serpapiStatus.totalResults === 1 ? 'match' : 'matches'}
              </span>
              {(serpapiStatus.error || serpapiStatus.searxngError) && serpapiStatus.totalResults === 0 && (
                <span className="text-[#F2B8B8] font-semibold" data-testid="describe-status-error-text">
                  · Notice: {serpapiStatus.error || serpapiStatus.searxngError}
                </span>
              )}
            </div>
          ) : (
            <span>
              FrameTrace Engine · Active
            </span>
          )}
        </div>
      </div>

      <div className="px-4 pt-4 space-y-4">
        {/* Form Area */}
        <form onSubmit={(e) => onSearch(e)} className="space-y-4">
          {/* Engine Selector Pills + Compact Toggles Bar */}
          <div className="bg-[#181715] border border-[#2E2C29] rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-[#D97757]" />
                1. Select Search Mode
              </label>
              <span className="text-[10px] font-mono text-[#78756E]">
                Direct FrameTrace video &amp; web indexing — never defaults to Wikipedia bios
              </span>
            </div>

            {/* Engine Selector Pills: Videos | Web | Global Index | All Sources */}
            <div
              data-testid="describe-engine-selector"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {ENGINE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = engineMode === opt.id;
                const cleanMeta = getCleanEngineDisplay(opt);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`describe-engine-${opt.id}`}
                    onClick={() => setEngineMode(opt.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs border transition-all cursor-pointer text-left ${
                      active
                        ? 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-sm'
                        : 'bg-[#121110] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{cleanMeta.label}</span>
                      </div>
                      <span
                        className={`block text-[10px] font-mono truncate mt-0.5 ${
                          active ? 'text-[#1A1917]/80' : 'text-[#78756E]'
                        }`}
                      >
                        {cleanMeta.badge}
                      </span>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Subtle Tip when Web alone is selected on Unfiltered */}
            {engineMode === 'google' &&
              (intentCategory === 'unfiltered' ||
                serpapiStatus?.resolvedCategory === 'unfiltered' ||
                livePreviewDetected === 'unfiltered') && (
                <div
                  data-testid="describe-google-web-unfiltered-tip"
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#D97757]/10 border border-[#D97757]/30 text-[11px] font-mono text-[#E6C7BA]"
                >
                  <span>Tip: Switch to All Sources for more video thumbnails</span>
                  <button
                    type="button"
                    onClick={() => setEngineMode('all')}
                    className="px-2 py-0.5 rounded bg-[#D97757]/20 hover:bg-[#D97757]/35 text-[#F4E3DC] border border-[#D97757]/45 text-[10px] font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    Switch to All Sources
                  </button>
                </div>
              )}

            {/* Compact Search Filter Toggles */}
            <div className="pt-2 border-t border-[#262421] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {/* Hide Wikipedia / Bios Toggle (ON by default) */}
                <button
                  type="button"
                  data-testid="describe-exclude-encyclopedia-toggle"
                  onClick={() => setExcludeEncyclopedia((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    excludeEncyclopedia
                      ? 'bg-[#6B9E78]/15 text-[#CBE3D0] border-[#6B9E78]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Filters out Wikipedia, Wikimedia, and IMDb biography pages in post-processing without appending -site: operators"
                >
                  <Filter className="w-3 h-3" />
                  <span>Hide Wikipedia/Bios: {excludeEncyclopedia ? 'ON' : 'OFF'}</span>
                </button>

                {/* SafeSearch Off Toggle */}
                <button
                  type="button"
                  data-testid="describe-safesearch-off-toggle"
                  onClick={onToggleSafeSearchOff}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    safeSearchOff
                      ? 'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Enables unfiltered search results across FrameTrace Engine"
                >
                  <span>SafeSearch Off: {safeSearchOff ? 'ON' : 'OFF'}</span>
                </button>

                {/* Smart Query Mode Toggle */}
                <button
                  type="button"
                  data-testid="describe-smart-query-toggle"
                  onClick={() => setSmartQueryMode((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    smartQueryMode
                      ? 'bg-[#252422] text-[#ECEAE4] border-[#4A4742]'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29]'
                  }`}
                  title="When description is > 6 words, uses Gemini 2.5 Flash only to rewrite it into 1–2 crisp search queries"
                >
                  <Wand2 className="w-3 h-3 text-[#D97757]" />
                  <span>
                    Smart Query Rewrite (&gt;6 words): {smartQueryMode ? 'ON' : 'OFF'}
                  </span>
                </button>

                {/* Smart Query Boost Toggle (ON by default) */}
                <button
                  type="button"
                  data-testid="describe-smart-query-boost-toggle"
                  onClick={() => setSmartQueryBoost((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    smartQueryBoost
                      ? 'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/45'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Lightly appends a category suffix (e.g. 'anime clip', 'scene clip', 'gameplay clip') in video mode when your query is a short name without video keywords"
                >
                  <Sparkles className="w-3 h-3 text-[#D97757]" />
                  <span>Smart Query Boost: {smartQueryBoost ? 'ON' : 'OFF'}</span>
                </button>

                {/* Strict Relevance Toggle (ON by default) */}
                <button
                  type="button"
                  data-testid="describe-strict-relevance-toggle"
                  onClick={() => setStrictRelevance((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    strictRelevance
                      ? 'bg-[#6B9E78]/15 text-[#CBE3D0] border-[#6B9E78]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Requires >= 50% keyword coverage when enabled (or >= 40% when off) so off-topic 1-word junk disappears"
                >
                  <Filter className="w-3 h-3 text-[#6B9E78]" />
                  <span>Strict Relevance: {strictRelevance ? 'ON' : 'OFF'}</span>
                </button>

                {/* Has Thumbnail Only Toggle (OFF by default) */}
                <button
                  type="button"
                  data-testid="describe-has-thumbnail-only-toggle"
                  onClick={() => setHasThumbnailOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                    hasThumbnailOnly
                      ? 'bg-[#D97757]/15 text-[#F4E3DC] border-[#D97757]/40'
                      : 'bg-[#141311] text-[#8E8A82] border-[#2E2C29] hover:text-[#ECEAE4]'
                  }`}
                  title="Shows only results that have a valid, non-failed visual thumbnail"
                >
                  <Eye className="w-3 h-3 text-[#D97757]" />
                  <span>Has Thumbnail Only: {hasThumbnailOnly ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              {wordCount > 6 && smartQueryMode && (
                <span className="text-[10px] font-mono text-[#D97757]">
                  Long description ({wordCount} words) — Smart Query will distill 1–2 crisp search queries
                </span>
              )}
            </div>
          </div>

          {/* Subject Category Selector */}
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1.5">
              2. Subject Category (Optional Context)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_OPTIONS.map((cat) => {
                const Icon = cat.icon;
                const active = subjectCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`describe-category-${cat.id}`}
                    onClick={() => setSubjectCategory(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-sm'
                        : 'bg-[#1A1917] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Description Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="describe-search-textarea"
                className="text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]"
              >
                3. Describe the Video, Scene, Clip, or Subject
              </label>
              <span className="text-[10px] font-mono text-[#78756E]">
                Type keywords or a natural-language scene description
              </span>
            </div>
            <textarea
              id="describe-search-textarea"
              data-testid="describe-search-textarea"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Interstellar docking scene spinning station No Time for Caution clip, or guy explaining retro CRT monitors on YouTube, or stainless-steel DeLorean time machine test drive..."
              className="w-full rounded-xl bg-[#161513] border border-[#383632] focus:border-[#D97757] focus:outline-none px-3.5 py-2.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] leading-relaxed"
            />

            {/* Sleek Horizontal Intent Category Selector Bar right below the search input */}
            <div
              data-testid="describe-intent-category-bar"
              className="mt-2.5 p-2 rounded-lg bg-[#161513] border border-[#2E2C29] flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8E8A82] mr-1">
                  Search Profile:
                </span>
                {INTENT_CATEGORY_OPTIONS.map((opt) => {
                  const isSelected = intentCategory === opt.id;
                  const isUnfiltered = opt.id === 'unfiltered';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`describe-intent-cat-${opt.id}`}
                      onClick={() => onSelectIntentCategory(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-all cursor-pointer ${
                        isSelected
                          ? isUnfiltered
                            ? 'bg-rose-500/20 text-rose-200 border-rose-400/60 font-semibold shadow-xs'
                            : 'bg-[#D97757] text-[#1A1917] border-[#D97757] font-semibold shadow-xs'
                          : 'bg-[#1D1C19] text-[#C7C4BC] hover:text-[#ECEAE4] border-[#33312E] hover:border-[#4A4742]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {intentCategory === 'general' && (
                  <button
                    type="button"
                    data-testid="describe-intent-cat-general"
                    onClick={() => onSelectIntentCategory('auto')}
                    className="px-2.5 py-1 rounded-md text-xs font-semibold border bg-[#6B9E78]/20 text-[#CBE3D0] border-[#6B9E78]/50 cursor-pointer"
                    title="Click to return to Auto intent detection"
                  >
                    🌐 General (Pinned)
                  </button>
                )}
              </div>

              {/* Detected Category Badge with 1-Click Reset to General */}
              {intentCategory === 'auto' && activeDetectedCategory && detectedLabel && (
                <button
                  type="button"
                  data-testid="describe-detected-category-badge"
                  onClick={() => onSelectIntentCategory('general')}
                  title={
                    serpapiStatus?.intentReason
                      ? `${serpapiStatus.intentReason} — Click to reset to General`
                      : `Auto-detected ${detectedLabel} profile — Click to reset to General`
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-[#6B9E78]/15 hover:bg-[#6B9E78]/25 text-[#CBE3D0] border border-[#6B9E78]/40 transition-colors cursor-pointer"
                >
                  <span>Detected: {detectedLabel}</span>
                  <span className="text-[10px] text-[#A6A29A] underline decoration-dotted">
                    (Reset to General)
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Optional Clue Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Eye className="w-3 h-3 text-[#D97757]" />
                Distinctive Visual Trait (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-visual-hint-input"
                value={visualDetailsHint}
                onChange={(e) => setVisualDetailsHint(e.target.value)}
                placeholder="e.g., Gull-wing doors, red cheeks, green hood..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>

            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Quote className="w-3 h-3 text-[#6B9E78]" />
                Remembered Quote / Lyric / Text (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-quote-hint-input"
                value={quoteOrDialogueHint}
                onChange={(e) => setQuoteOrDialogueHint(e.target.value)}
                placeholder="e.g., Remembered line of dialogue, lyric, or caption..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>

            <div className="bg-[#181715] border border-[#2E2C29] rounded-lg p-2.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1">
                <Calendar className="w-3 h-3 text-[#E5A93C]" />
                Approximate Era or Year (Optional)
              </label>
              <input
                type="text"
                data-testid="describe-era-hint-input"
                value={eraOrYearHint}
                onChange={(e) => setEraOrYearHint(e.target.value)}
                placeholder="e.g., 1980s, 1999, 2023..."
                className="w-full bg-[#121110] border border-[#2E2C29] focus:border-[#D97757] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] focus:outline-none"
              />
            </div>
          </div>

          {/* Submit Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-[11px] text-[#A6A29A]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6B9E78]" />
              <span>
                Queries real video &amp; web indexes directly ({engineMode}) and builds a complete Subject Forensic Dossier.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Standard | Deep Search Toggle right next to Find Matches */}
              <div
                role="radiogroup"
                aria-label="Search Depth Mode"
                data-testid="describe-depth-toggle"
                className="inline-flex items-center p-0.5 rounded-lg bg-[#141311] border border-[#383632]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={searchDepth === 'standard'}
                  data-testid="describe-depth-standard-btn"
                  onClick={() => onSelectSearchDepth('standard')}
                  title="Standard Search (2–3 sub-query angles, up to 25 top matches)"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                    searchDepth === 'standard'
                      ? 'bg-[#2C2A26] text-[#ECEAE4] font-semibold border border-[#4A4742]'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={searchDepth === 'deep'}
                  data-testid="describe-depth-deep-btn"
                  onClick={() => onSelectSearchDepth('deep')}
                  title="Deep Multi-Angle Fan-Out (4–5 sub-queries across pages & angles on SearXNG for 0 credits, up to 55 matches)"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                    searchDepth === 'deep'
                      ? 'bg-[#D97757]/25 text-[#F4E3DC] font-semibold border border-[#D97757]/60'
                      : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  Deep Search
                </button>
              </div>

              <button
                type="button"
                data-testid="describe-clear-btn"
                onClick={onClearForm}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#252422] hover:bg-[#2E2C29] text-[#A6A29A] hover:text-[#ECEAE4] border border-[#383632] transition-colors cursor-pointer"
              >
                Clear
              </button>
              <button
                type="submit"
                data-testid="run-description-search-btn"
                disabled={isSearching || !description.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D97757] hover:bg-[#C46547] disabled:opacity-45 text-[#1A1917] transition-all shadow-md cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                {isSearching ? 'Searching & Building Dossier...' : 'Find Matches'}
              </button>
            </div>
          </div>

          {/* 1-Click Example Subject Dossier Presets */}
          <div className="pt-2.5 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-[#E5A93C]/15 border border-[#E5A93C]/35 text-[#E5A93C] text-[10px] font-semibold">
                Example Subject Dossiers (1-Click):
              </span>
              {EXAMPLE_SUBJECT_PRESETS.map((preset, idx) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`describe-preset-btn-${preset.id}`}
                  onClick={() => onApplyExampleSubjectPreset(preset)}
                  className={`px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                    description.trim() === preset.description
                      ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4] font-semibold'
                      : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                  }`}
                >
                  Example #{idx + 1}: {preset.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-[#6E6A63]">
              Full Subject Dossier + Live Web Intelligence
            </span>
          </div>
        </form>
      </div>
    </>
  );
};
