import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Search,
  User,
  Film,
  Box,
  Gamepad2,
  Flame,
  Layers,
  ExternalLink,
  Check,
  Quote,
  Calendar,
  Eye,
  Compass,
  ShieldCheck,
  Globe,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  DescriptionCandidateEntity,
  DescriptionQueryHistorySnapshot,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
} from '../types/frametrace';
import {
  buildDeterministicDescriptionSearchResult,
  computeSearchProgressStepInfo,
} from '../utils/frameMath';

interface DescriptionSearchPanelProps {
  restoredSnapshot?: {
    token: number;
    snapshot: DescriptionQueryHistorySnapshot;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
  } | null;
  onRecordHistoryTrace?: (payload: {
    queryTitle: string;
    geminiReport: GeminiDetectiveReport | null;
    lensMatches: AggregatedLensMatch[];
    descriptionSnapshot: DescriptionQueryHistorySnapshot;
  }) => void;
}

const CATEGORY_OPTIONS: Array<{
  id: DescriptionSubjectCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'any', label: 'All / Any Subject', icon: Layers },
  { id: 'person_character', label: 'Person or Character', icon: User },
  { id: 'object_product', label: 'Thing / Object / Product', icon: Box },
  { id: 'movie_tv_scene', label: 'Movie / TV Scene', icon: Film },
  { id: 'anime_gaming', label: 'Anime / Game', icon: Gamepad2 },
  { id: 'viral_clip_meme', label: 'Viral Clip / Meme', icon: Flame },
];

const clientDescriptionCache = new Map<
  string,
  {
    report: GeminiDetectiveReport;
    candidateEntities: DescriptionCandidateEntity[];
    matches: AggregatedLensMatch[];
  }
>();

export const DescriptionSearchPanel: React.FC<DescriptionSearchPanelProps> = ({
  restoredSnapshot,
  onRecordHistoryTrace,
}) => {
  // Clean slate on load — no preloaded video example or pre-populated results
  const [subjectCategory, setSubjectCategory] = useState<DescriptionSubjectCategory>('any');
  const [description, setDescription] = useState<string>('');
  const [eraOrYearHint, setEraOrYearHint] = useState<string>('');
  const [quoteOrDialogueHint, setQuoteOrDialogueHint] = useState<string>('');
  const [visualDetailsHint, setVisualDetailsHint] = useState<string>('');

  const [isSearching, setIsSearching] = useState(false);
  const [searchStepText, setSearchStepText] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [geminiReport, setGeminiReport] = useState<GeminiDetectiveReport | null>(null);
  const [candidateEntities, setCandidateEntities] = useState<DescriptionCandidateEntity[]>([]);
  const [lensMatches, setLensMatches] = useState<AggregatedLensMatch[]>([]);
  const [activePhotoIndexByCard, setActivePhotoIndexByCard] = useState<Record<string, number>>({});
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title: string;
    subtitle: string;
    primaryUrl: string;
  } | null>(null);

  useEffect(() => {
    if (!restoredSnapshot) return;
    const snap = restoredSnapshot.snapshot;
    setDescription(snap.description);
    setSubjectCategory(snap.subjectCategory);
    setEraOrYearHint(snap.eraOrYearHint || '');
    setQuoteOrDialogueHint(snap.quoteOrDialogueHint || '');
    setVisualDetailsHint(snap.visualDetailsHint || '');
    setCandidateEntities(snap.candidateEntities || []);
    setGeminiReport(restoredSnapshot.geminiReport);
    setLensMatches(restoredSnapshot.lensMatches);
    setActivePhotoIndexByCard({});
  }, [restoredSnapshot]);

  const handleClearForm = () => {
    setDescription('');
    setEraOrYearHint('');
    setQuoteOrDialogueHint('');
    setVisualDetailsHint('');
    setSubjectCategory('any');
    setGeminiReport(null);
    setCandidateEntities([]);
    setLensMatches([]);
    setActivePhotoIndexByCard({});
    setLightboxPhoto(null);
  };

  const handleRunDescriptionSearch = async (e?: React.FormEvent, customDescription?: string) => {
    if (e) e.preventDefault();
    const cleanDesc = (customDescription ?? description).trim();
    if (!cleanDesc) return;
    if (customDescription !== undefined) {
      setDescription(cleanDesc);
    }

    const cleanEra = eraOrYearHint.trim();
    const cleanQuote = quoteOrDialogueHint.trim();
    const cleanVisual = visualDetailsHint.trim();
    const cacheKey = [
      cleanDesc.toLowerCase(),
      subjectCategory,
      cleanEra.toLowerCase(),
      cleanQuote.toLowerCase(),
      cleanVisual.toLowerCase(),
    ].join('||');

    const recordTrace = (
      report: GeminiDetectiveReport,
      entities: DescriptionCandidateEntity[],
      matches: AggregatedLensMatch[]
    ) => {
      if (onRecordHistoryTrace) {
        onRecordHistoryTrace({
          queryTitle: `Search: "${report.likelyTitle.slice(0, 48)}${report.likelyTitle.length > 48 ? '…' : ''}"`,
          geminiReport: report,
          lensMatches: matches,
          descriptionSnapshot: {
            description: cleanDesc,
            subjectCategory,
            eraOrYearHint: cleanEra || undefined,
            quoteOrDialogueHint: cleanQuote || undefined,
            visualDetailsHint: cleanVisual || undefined,
            candidateEntities: entities,
          },
        });
      }
    };

    // 1. Instant client cache hit (<1ms)
    const cached = clientDescriptionCache.get(cacheKey);
    if (cached) {
      setActivePhotoIndexByCard({});
      setGeminiReport(cached.report);
      setCandidateEntities(cached.candidateEntities);
      setLensMatches(cached.matches);
      recordTrace(cached.report, cached.candidateEntities, cached.matches);
      return;
    }

    // 2. Check if it matches a curated high-precision signature profile with pre-verified photos
    const fallback = buildDeterministicDescriptionSearchResult({
      description: cleanDesc,
      subjectCategory,
      eraOrYearHint: cleanEra,
      quoteOrDialogueHint: cleanQuote,
      visualDetailsHint: cleanVisual,
    });

    if (
      fallback.candidateEntities.length > 0 &&
      fallback.candidateEntities[0].id !== 'cand_custom_1'
    ) {
      setActivePhotoIndexByCard({});
      setGeminiReport(fallback.report);
      setCandidateEntities(fallback.candidateEntities);
      setLensMatches(fallback.matches);
      clientDescriptionCache.set(cacheKey, fallback);
      recordTrace(fallback.report, fallback.candidateEntities, fallback.matches);
      return;
    }

    setIsSearching(true);
    setProgressPercent(26);
    setSearchStepText('Identifying matching person, character, or object and retrieving photos...');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6500);

    try {
      const resp = await fetch('/api/search/describe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: cleanDesc,
          subjectCategory,
          eraOrYearHint: cleanEra,
          quoteOrDialogueHint: cleanQuote,
          visualDetailsHint: cleanVisual,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      setProgressPercent(86);
      setSearchStepText('Attaching verified photographs and ranking candidate matches...');

      let report = fallback.report;
      let entities = fallback.candidateEntities;
      let matches = fallback.matches;

      if (resp.ok) {
        const data = await resp.json();
        if (data && data.report) {
          report = data.report;
          entities = Array.isArray(data.candidateEntities) ? data.candidateEntities : entities;
          matches = Array.isArray(data.matches) ? data.matches : matches;
        }
      }

      const finalResult = { report, candidateEntities: entities, matches };
      clientDescriptionCache.set(cacheKey, finalResult);

      setActivePhotoIndexByCard({});
      setProgressPercent(100);
      setGeminiReport(report);
      setCandidateEntities(entities);
      setLensMatches(matches);
      recordTrace(report, entities, matches);
    } catch {
      clearTimeout(timeoutId);
      setActivePhotoIndexByCard({});
      setGeminiReport(fallback.report);
      setCandidateEntities(fallback.candidateEntities);
      setLensMatches(fallback.matches);
      recordTrace(fallback.report, fallback.candidateEntities, fallback.matches);
    } finally {
      setIsSearching(false);
      setSearchStepText('');
      setProgressPercent(0);
    }
  };

  const progressInfo = computeSearchProgressStepInfo({
    progressPercent,
    searchStepText,
    isDescriptionSearch: true,
  });

  const groundedLinks = geminiReport?.groundedLinks || [];
  const visibleClues = [
    ...(geminiReport?.visualClues?.peopleOrCharacters || []),
    ...(geminiReport?.visualClues?.locationsOrSettings || []),
    ...(geminiReport?.visualClues?.mediaOrGameElements || []),
    ...(geminiReport?.visibleTextAndLogos || []),
  ].filter(Boolean);

  // Collect all unique verified photos across candidates for the top visual strip
  const allMatchedPhotos: Array<{
    url: string;
    entityName: string;
    entityType: string;
    confidencePercent: number;
    primaryUrl: string;
  }> = [];
  const seenGalleryUrls = new Set<string>();
  for (const entity of candidateEntities) {
    const urls = [
      ...(entity.thumbnailUrl ? [entity.thumbnailUrl] : []),
      ...(entity.imageGallery || []),
    ];
    for (const url of urls) {
      if (url && !failedImageUrls[url] && !seenGalleryUrls.has(url)) {
        seenGalleryUrls.add(url);
        allMatchedPhotos.push({
          url,
          entityName: entity.name,
          entityType: entity.entityType,
          confidencePercent: entity.confidencePercent,
          primaryUrl: entity.primaryUrl,
        });
      }
    }
  }

  return (
    <section
      data-testid="description-search-panel"
      className="bg-[#22211F] border border-[#D97757]/30 rounded-xl overflow-hidden shadow-xl"
    >
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-[#33312E] bg-[#181715]/95 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center">
            <Compass className="w-3.5 h-3.5 text-[#D97757]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                Search Engine
              </h2>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/30">
                Visual Person &amp; Object Finder
              </span>
            </div>
            <p className="text-[11px] text-[#A6A29A] mt-0.5">
              Describe any person, character, physical object, product, or scene in plain words to find the exact match with real pictures.
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Form Area */}
        <form onSubmit={(e) => void handleRunDescriptionSearch(e)} className="space-y-4">
          {/* Subject Category Selector */}
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A] mb-1.5">
              1. What are you trying to identify?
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
                2. Describe What You Are Looking For
              </label>
              <span className="text-[10px] font-mono text-[#78756E]">
                Include appearance, clothing, colors, setting, or actions
              </span>
            </div>
            <textarea
              id="describe-search-textarea"
              data-testid="describe-search-textarea"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., A yellow electric pokemon with red cheeks and a lightning bolt tail, or the Irish actor with blue eyes who played Oppenheimer, or a stainless-steel car with gull-wing doors..."
              className="w-full rounded-xl bg-[#161513] border border-[#383632] focus:border-[#D97757] focus:outline-none px-3.5 py-2.5 text-xs text-[#ECEAE4] placeholder-[#6E6B64] leading-relaxed"
            />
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
                Finds the exact person, character, or thing and retrieves verified pictures automatically.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="describe-clear-btn"
                onClick={handleClearForm}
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
                {isSearching ? 'Finding Person / Thing & Photos...' : 'Find Matches'}
              </button>
            </div>
          </div>
        </form>

        {/* Sleek Editorial 4-Step Progress Bar */}
        {isSearching && (
          <div
            data-testid="description-search-progress-bar"
            className="bg-[#181715] border border-[#33312E] rounded-xl p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#D97757] animate-ping shrink-0" />
                <span className="text-xs font-medium text-[#ECEAE4] truncate">
                  {progressInfo.detailMessage}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[10px] font-mono text-[#A6A29A]">
                  {progressInfo.stepBadgeText}
                </span>
                <span className="text-xs font-mono font-semibold text-[#D97757] tabular-nums">
                  {Math.round(progressPercent)}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {progressInfo.steps.map((step) => {
                const isDone = step.status === 'completed';
                const isCurrent = step.status === 'active';
                return (
                  <div key={step.stepNumber} className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-[#262421] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isDone
                            ? 'w-full bg-[#6B9E78]'
                            : isCurrent
                              ? 'w-2/3 bg-[#D97757]'
                              : 'w-0 bg-transparent'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span
                        className={
                          isCurrent
                            ? 'text-[#ECEAE4] font-semibold'
                            : isDone
                              ? 'text-[#6B9E78]'
                              : 'text-[#6E6B64]'
                        }
                      >
                        {step.shortLabel}
                      </span>
                      {isDone && <Check className="w-2.5 h-2.5 text-[#6B9E78]" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Clean Empty Slate when no description search has been run yet */}
        {!isSearching && candidateEntities.length === 0 && !geminiReport && (
          <div
            data-testid="describe-clean-slate-empty"
            className="rounded-xl bg-[#181715] border border-[#2E2C29] p-6 text-center space-y-2"
          >
            <p className="text-xs font-semibold text-[#ECEAE4]">
              Ready to Find Your Person or Thing with Pictures
            </p>
            <p className="text-xs text-[#A6A29A] max-w-lg mx-auto leading-relaxed">
              Describe what the person, character, or thing looks like above and click{' '}
              <strong className="text-[#ECEAE4]">Find Matches</strong> to identify it and view real reference pictures.
            </p>
          </div>
        )}

        {/* Ranked Candidate Entities Grid with Prominent Real Pictures */}
        {candidateEntities.length > 0 && (
          <div className="space-y-4" data-testid="description-candidate-matches">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2C29] pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D97757]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                  Identified Matches &amp; Pictures ({candidateEntities.length})
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#A6A29A]">
                Click any picture to enlarge or browse gallery thumbnails
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
              {candidateEntities.map((entity, idx) => {
                const isPrimary = idx === 0;
                const validPhotos = Array.from(
                  new Set(
                    [
                      ...(entity.thumbnailUrl ? [entity.thumbnailUrl] : []),
                      ...(entity.imageGallery || []),
                    ].filter((u) => Boolean(u && !failedImageUrls[u]))
                  )
                );
                const selectedIdx = Math.min(
                  activePhotoIndexByCard[entity.id] ?? 0,
                  Math.max(0, validPhotos.length - 1)
                );
                const activePhotoUrl = validPhotos[selectedIdx];
                const googleImagesSearchUrl = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
                  entity.verificationQueries[0] || entity.name
                )}`;

                return (
                  <div
                    key={entity.id}
                    data-testid={`description-candidate-card-${idx + 1}`}
                    className={`rounded-xl overflow-hidden border flex flex-col justify-between transition-all ${
                      isPrimary
                        ? 'bg-[#1D1B18] border-[#D97757]/60 shadow-lg'
                        : 'bg-[#181715] border-[#2E2C29]'
                    }`}
                  >
                    <div>
                      {/* Visual Picture Showcase Header */}
                      <div className="relative h-52 w-full bg-[#121110] border-b border-[#2A2825] overflow-hidden group">
                        {activePhotoUrl ? (
                          <button
                            type="button"
                            data-testid={`candidate-photo-preview-${idx + 1}`}
                            onClick={() =>
                              setLightboxPhoto({
                                url: activePhotoUrl,
                                title: entity.name,
                                subtitle: `${entity.creatorOrOrigin} · ${entity.releaseYearOrEra}`,
                                primaryUrl: entity.primaryUrl,
                              })
                            }
                            className="w-full h-full relative block cursor-pointer focus:outline-none"
                            title={`Click to enlarge photo of ${entity.name}`}
                          >
                            {/* Subtle blurred backdrop + crisp contained foreground so portraits and product photos are never awkwardly cropped */}
                            <img
                              src={activePhotoUrl}
                              alt=""
                              aria-hidden="true"
                              className="absolute inset-0 w-full h-full object-cover opacity-25 blur-md scale-110"
                            />
                            <img
                              src={activePhotoUrl}
                              alt={entity.name}
                              data-testid={`candidate-photo-img-${idx + 1}`}
                              onError={() =>
                                setFailedImageUrls((prev) => ({
                                  ...prev,
                                  [activePhotoUrl]: true,
                                }))
                              }
                              className="relative z-10 w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-105"
                            />
                            <div className="absolute bottom-2 right-2 z-20 px-2 py-0.5 rounded bg-[#161513]/90 border border-[#383632] text-[10px] font-mono text-[#ECEAE4] opacity-90 group-hover:border-[#D97757]">
                              Click to Enlarge
                            </div>
                          </button>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-[#141311]">
                            <Eye className="w-6 h-6 text-[#D97757]/70" />
                            <span className="text-xs font-medium text-[#ECEAE4]">
                              {entity.name}
                            </span>
                            <a
                              href={googleImagesSearchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#252422] hover:bg-[#2F2D29] border border-[#383632] text-[10px] font-mono text-[#D97757]"
                            >
                              View Photos on Google Images
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        )}

                        {/* Top Rank & Confidence Overlay Badges */}
                        <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold shadow ${
                              isPrimary
                                ? 'bg-[#D97757] text-[#1A1917]'
                                : 'bg-[#181715]/90 text-[#ECEAE4] border border-[#383632]'
                            }`}
                          >
                            #{idx + 1} MATCH
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums shadow ${
                              entity.confidencePercent >= 90
                                ? 'bg-[#161513]/90 text-[#6B9E78] border border-[#6B9E78]/40'
                                : 'bg-[#161513]/90 text-[#E5A93C] border border-[#E5A93C]/40'
                            }`}
                          >
                            {entity.confidencePercent}% Match
                          </span>
                        </div>
                      </div>

                      {/* Multi-Photo Thumbnail Strip (when multiple images are available for this candidate) */}
                      {validPhotos.length > 1 && (
                        <div className="px-3 py-1.5 bg-[#151412] border-b border-[#2A2825] flex items-center gap-1.5 overflow-x-auto">
                          <span className="text-[10px] font-mono text-[#A6A29A] shrink-0 mr-1">
                            Photos ({validPhotos.length}):
                          </span>
                          {validPhotos.map((photoUrl, pIdx) => (
                            <button
                              key={photoUrl}
                              type="button"
                              onClick={() =>
                                setActivePhotoIndexByCard((prev) => ({
                                  ...prev,
                                  [entity.id]: pIdx,
                                }))
                              }
                              className={`w-9 h-9 rounded overflow-hidden border shrink-0 transition-all cursor-pointer ${
                                pIdx === selectedIdx
                                  ? 'border-[#D97757] ring-1 ring-[#D97757]'
                                  : 'border-[#33312E] opacity-70 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={photoUrl}
                                alt={`${entity.name} thumbnail ${pIdx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Card Details */}
                      <div className="p-3.5 space-y-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#252422] text-[#C7C4BC] border border-[#383632]">
                            {entity.entityType}
                          </span>
                        </div>

                        <div>
                          <h4 className="text-sm font-semibold text-[#ECEAE4] leading-snug">
                            {entity.name}
                          </h4>
                          <p className="text-[11px] font-mono text-[#D97757] mt-0.5">
                            {entity.creatorOrOrigin} · {entity.releaseYearOrEra}
                          </p>
                        </div>

                        <p className="text-xs text-[#C7C4BC] leading-relaxed">
                          {entity.whyItMatches}
                        </p>

                        {entity.matchingTraits.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {entity.matchingTraits.map((trait, tIdx) => (
                              <span
                                key={tIdx}
                                className="px-2 py-0.5 rounded bg-[#252422] border border-[#33312E] text-[10px] text-[#A6A29A]"
                              >
                                {trait}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-3.5 py-2.5 border-t border-[#2A2825] bg-[#161513]/60 flex items-center justify-between gap-2 flex-wrap">
                      <a
                        href={entity.primaryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#D97757] hover:underline"
                      >
                        Source Article
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <div className="flex items-center gap-3">
                        <a
                          href={googleImagesSearchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-[#ECEAE4] hover:text-[#D97757]"
                        >
                          More Pictures
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                            entity.verificationQueries[0] || entity.name
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-[#A6A29A] hover:text-[#ECEAE4]"
                        >
                          Videos
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Visual Reference Photo Strip across all matched candidates */}
            {allMatchedPhotos.length > 0 && (
              <div
                data-testid="matched-photos-gallery"
                className="bg-[#181715] border border-[#2E2C29] rounded-xl p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Eye className="w-3.5 h-3.5 text-[#D97757]" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                      Pictures of Matched Person / Thing ({allMatchedPhotos.length})
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono text-[#A6A29A]">
                    Verified Reference Photographs
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {allMatchedPhotos.slice(0, 6).map((item, idx) => (
                    <button
                      key={item.url}
                      type="button"
                      data-testid={`matched-gallery-photo-${idx + 1}`}
                      onClick={() =>
                        setLightboxPhoto({
                          url: item.url,
                          title: item.entityName,
                          subtitle: `${item.entityType} (${item.confidencePercent}% Match)`,
                          primaryUrl: item.primaryUrl,
                        })
                      }
                      className="group rounded-lg overflow-hidden bg-[#121110] border border-[#2E2C29] hover:border-[#D97757] text-left flex flex-col transition-all cursor-pointer"
                    >
                      <div className="h-24 w-full bg-[#100F0E] overflow-hidden flex items-center justify-center">
                        <img
                          src={item.url}
                          alt={item.entityName}
                          onError={() =>
                            setFailedImageUrls((prev) => ({
                              ...prev,
                              [item.url]: true,
                            }))
                          }
                          className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <div className="p-1.5 border-t border-[#252320]">
                        <p className="text-[10px] font-medium text-[#ECEAE4] truncate">
                          {item.entityName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dedicated Summary & Grounded Web Sources */}
        {geminiReport && (
          <div
            data-testid="describe-findings-dossier"
            className="pt-3 border-t border-[#2E2C29] grid grid-cols-1 lg:grid-cols-12 gap-4"
          >
            {/* Primary Attribution & Executive Summary */}
            <div className="lg:col-span-7 bg-[#181715] border border-[#2E2C29] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#D97757] font-semibold">
                  Identified Subject &amp; Origin
                </span>
                <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#6B9E78]/15 text-[#6B9E78] border border-[#6B9E78]/30">
                  {geminiReport.confidenceScore ?? 92}% Confidence ({geminiReport.confidenceLevel})
                </span>
              </div>

              <div>
                <h3 className="text-base font-serif-editorial font-semibold text-[#ECEAE4]">
                  {geminiReport.likelyTitle}
                </h3>
                <p className="text-xs font-mono text-[#A6A29A] mt-0.5">
                  {geminiReport.likelyCreatorOrSource}
                </p>
              </div>

              <p className="text-xs text-[#C7C4BC] leading-relaxed">
                {geminiReport.executiveSummary}
              </p>

              {visibleClues.length > 0 && (
                <div className="pt-2 border-t border-[#262421] space-y-1.5">
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                    Correlated Attributes &amp; Entities
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleClues.slice(0, 8).map((clue, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-[#22211E] border border-[#33312E] text-[11px] text-[#ECEAE4]"
                      >
                        {clue}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {(geminiReport.searchQueriesSuggested || []).length > 0 && (
                <div className="pt-2 border-t border-[#262421] space-y-1.5">
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                    Refine or Pivot Search
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {geminiReport.searchQueriesSuggested.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void handleRunDescriptionSearch(undefined, q)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22211E] hover:bg-[#2C2A26] border border-[#383632] hover:border-[#D97757]/50 text-[11px] font-mono text-[#D97757] transition-colors cursor-pointer"
                      >
                        <Search className="w-3 h-3" />
                        <span>{q}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Verified Grounded Web & Encyclopedia Sources */}
            <div className="lg:col-span-5 bg-[#181715] border border-[#2E2C29] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#D97757]" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#ECEAE4]">
                    Verified Web Sources ({groundedLinks.length || lensMatches.length})
                  </h4>
                </div>
                <span className="text-[10px] font-mono text-[#A6A29A]">
                  Search Grounding
                </span>
              </div>

              <div className="space-y-2">
                {groundedLinks.map((link, idx) => (
                  <a
                    key={idx}
                    href={link.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-2.5 rounded-lg bg-[#1F1E1B] hover:bg-[#282622] border border-[#2E2C29] hover:border-[#D97757]/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#ECEAE4] line-clamp-1">
                        {link.title}
                      </span>
                      <ExternalLink className="w-3 h-3 text-[#D97757] shrink-0" />
                    </div>
                    <span className="block text-[10px] font-mono text-[#A6A29A] mt-0.5 truncate">
                      {link.domain} · {link.uri}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Full-Resolution Photo Lightbox Modal */}
      {lightboxPhoto && (
        <div
          data-testid="describe-photo-lightbox"
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#1A1917] border border-[#383632] rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[#2E2C29] flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[#ECEAE4]">
                  {lightboxPhoto.title}
                </h4>
                <p className="text-[11px] font-mono text-[#A6A29A]">
                  {lightboxPhoto.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="px-2.5 py-1 rounded bg-[#252422] hover:bg-[#33312E] text-xs font-mono text-[#ECEAE4] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="bg-[#100F0E] max-h-[65vh] flex items-center justify-center p-4">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                className="max-h-[58vh] w-auto object-contain rounded"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-[#2E2C29] bg-[#161513] flex items-center justify-between gap-2">
              <a
                href={lightboxPhoto.primaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#D97757] hover:underline"
              >
                Open Source Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={lightboxPhoto.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#A6A29A] hover:text-[#ECEAE4]"
              >
                Open Full-Size Image
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
