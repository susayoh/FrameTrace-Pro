import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  Image as ImageIcon,
  Search,
  ZoomIn,
  Crop,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Link2,
  ClipboardPaste,
  Download,
  Sparkles,
  Film,
  Eye,
  KeyRound,
  Globe,
  Calendar,
  Users,
  Newspaper,
  Tag,
  ChevronDown,
  UserCheck,
  Award,
  AtSign,
  Layers,
} from 'lucide-react';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  GeminiDetectiveReport,
  StandaloneImageHistorySnapshot,
} from '../types/frametrace';
import { CacheHitMetadata, formatRelativeCacheAge } from '../types/cache';
import {
  BatchCropAspectRatio,
  buildEnrichedWebIntelligence,
  buildStandaloneImageForensicMarkdown,
  computeAspectRatioCropRect,
  computeMagnifierLensTransform,
  computeSearchProgressStepInfo,
  evaluateFrameSharpness,
  formatImageAspectRatioLabel,
  getHighContrastVideoFilter,
  resolveLensMatchThumbnail,
} from '../utils/frameMath';
import { compressCanvasToJpegUnder450KB, cropFrameDataUrl } from '../utils/videoExtractor';
import { exportReverseImageDossierPdf } from '../utils/pdfExporter';
import { BrandLogoMark } from './StartupSplashScreen';
import {
  evaluateSafeModeContent,
  FRAMETRACE_RATE_LIMIT_MESSAGE,
  sanitizeFrameTraceErrorMessage,
  useGlobalSafeMode,
} from '../utils/safeModeStore';

export interface SubjectVisualAestheticProfile {
  subjectLabel: string;
  estimatedAgeRange: string;
  genderPresentation: string;
  aestheticArchetype?: string;
  estimatedHeightAndBuild: string;
  eyeColorAndShape?: string;
  estimatedWeightAndFrame?: string;
  figureAndSilhouette?: string;
  complexionAndHeritageTraits: string;
  hairAndFacialFeatures: string;
  attireAndAccessories?: string;
  attireAndCosplayIdentity: string;
  environmentAndProps?: string;
  aestheticScore: number;
  stylingScore?: number;
  lightingAndCompositionScore?: number;
  imageClarityScore?: number;
  aestheticBreakdown?: string;
}

export interface PixelLensDiagnosticStatus {
  active: boolean;
  configured: boolean;
  visualHitsCount: number;
  providerUsed?: string;
  label: string;
}

export interface ImageOriginAnalysis {
  likelyOriginalPlatform: string;
  roomAndBackgroundDetails: string;
  visibleWatermarksOrText: string[];
  onImageText?: string;
  candidateHandles?: string[];
  detectedCreatorHandle?: string;
  attributedCreator?: string;
  earliestPostUrl?: string;
  primaryPostUrl?: string;
  filenameSlugQuery?: string;
  pixelLensStatus?: PixelLensDiagnosticStatus;
}

export interface ExtendedImageForensicReport extends GeminiDetectiveReport {
  subjectProfiles?: SubjectVisualAestheticProfile[];
  originAnalysis?: ImageOriginAnalysis;
  onImageText?: string;
  candidateHandles?: string[];
  detectedCreatorHandle?: string;
  attributedCreator?: string;
  earliestPostUrl?: string;
  primaryPostUrl?: string;
  filenameSlugQuery?: string;
  pixelLensStatus?: PixelLensDiagnosticStatus;
  serpapiStatus?: {
    configured?: boolean;
    serperConfigured?: boolean;
    called?: boolean;
    callsMade?: number;
    lensMatchesCount?: number;
    yandexMatchesCount?: number;
    providerUsed?: string;
    cacheMeta?: CacheHitMetadata;
  };
  cacheMeta?: CacheHitMetadata;
}

export type RankedStillLensMatch = AggregatedLensMatch & {
  matchRankTier?: 1 | 2 | 3;
  matchBadgeLabel?:
    | '★ Identical Visual Match'
    | 'Exact Quoted Post Match'
    | 'Contextual / Similar Match';
  isVisuallyIdenticalMatch?: boolean;
  isExactQuotedSlugMatch?: boolean;
};

function isFakeGenericSearchUrl(rawUrl?: string | null): boolean {
  const clean = String(rawUrl || '').trim().toLowerCase();
  if (!clean || !/^https?:\/\//i.test(clean)) return true;
  return (
    /google\.[a-z.]+\/search\?/i.test(clean) ||
    /youtube\.com\/results\?search_query=/i.test(clean) ||
    /reddit\.com\/search\/?\?q=/i.test(clean) ||
    /tiktok\.com\/search\?q=/i.test(clean) ||
    /(?:x\.com|twitter\.com)\/search\?q=/i.test(clean) ||
    /imdb\.com\/find\/?\?q=/i.test(clean) ||
    /duckduckgo\.com\/\?q=/i.test(clean) ||
    /bing\.com\/search\?q=/i.test(clean) ||
    /pinterest\.[a-z.]+\/search\//i.test(clean)
  );
}

function isEligibleVerifiedPrimaryPostUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || isFakeGenericSearchUrl(rawUrl)) return false;
  const u = String(rawUrl).trim().toLowerCase();
  // Never assign Earliest / Primary Post to a generic YouTube aggregator, news site, or shopping site
  if (
    /youtube\.com|youtu\.be|hottopic\.com|amazon\.|walmart\.com|ebay\.|etsy\.com|aliexpress\.com|shein\.com|target\.com|poshmark\.com|depop\.com|mercari\.com/i.test(
      u
    )
  ) {
    return false;
  }
  return /(?:^|\/\/|(?:www|old|new|np|i|preview|vm|vt|m|mobile|[a-z0-9-]+)\.)?(?:tiktok\.com|instagram\.com|x\.com|twitter\.com|reddit\.com|redd\.it|pinterest\.[a-z.]+|pin\.it|pinimg\.com)\//i.test(
    u
  );
}

function extractSocialHandleBadge(url?: string, title?: string): string | null {
  const u = String(url || '');
  const t = String(title || '');
  const redditUser = u.match(/reddit\.com\/(?:user|u)\/([A-Za-z0-9_-]{2,32})/i);
  if (redditUser?.[1]) return `u/${redditUser[1]}`;
  const tiktokUser = u.match(/tiktok\.com\/@([A-Za-z0-9_.]{2,36})/i);
  if (tiktokUser?.[1]) return `@${tiktokUser[1]}`;
  const xUser = u.match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{2,24})\/status\//i);
  if (xUser?.[1] && !/^(?:i|home|explore|search)$/i.test(xUser[1])) return `@${xUser[1]}`;
  const igUser = u.match(/instagram\.com\/([A-Za-z0-9_.]{2,32})(?:\/|$|\?)/i);
  if (igUser?.[1] && !/^(?:p|reel|reels|tv|explore|stories)$/i.test(igUser[1])) return `@${igUser[1]}`;
  const textU = t.match(/(?:^|\s|\()(u\/[A-Za-z0-9_-]{3,28})\b/);
  if (textU?.[1]) return textU[1];
  const textAt = t.match(/(?:^|\s|\()(@[A-Za-z0-9_.]{3,30})\b/);
  if (textAt?.[1]) return textAt[1];
  const subMatch = u.match(/reddit\.com\/r\/([A-Za-z0-9_]{2,32})/i) || t.match(/(?:^|\s|\()(r\/[A-Za-z0-9_]{2,32})\b/);
  if (subMatch?.[1]) return subMatch[1].startsWith('r/') ? subMatch[1] : `r/${subMatch[1]}`;
  return null;
}

export interface ReverseImageSearchPanelProps {
  serpApiKey: string;
  onOpenSettings: () => void;
  videoFrames?: ExtractedFrame[];
  onRecordHistoryTrace?: (
    filename: string,
    report: GeminiDetectiveReport | null,
    matches: AggregatedLensMatch[],
    imageSnapshot?: StandaloneImageHistorySnapshot
  ) => void;
  restoredHistoryTrace?: {
    id: string;
    filename: string;
    report: GeminiDetectiveReport | null;
    matches: AggregatedLensMatch[];
    imageAsset?: StandaloneImageHistorySnapshot;
    previewImageUrl?: string;
  } | null;
  showDevToolsMode?: boolean;
}

interface StandaloneImageAsset {
  filename: string;
  dataUrl: string;
  originalDataUrl: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  sizeBytes: number;
  sharpnessScore: number;
  isCropped: boolean;
  activeRatio: BatchCropAspectRatio;
}

const SAMPLE_FORENSIC_STILLS: Array<{
  id: string;
  label: string;
  filename: string;
  url: string;
  report: GeminiDetectiveReport;
  matches: AggregatedLensMatch[];
}> = [
  {
    id: 'still_gargantua_horizon',
    label: 'Interstellar Gargantua',
    filename: 'gargantua.jpg',
    url: '/sample/gargantua.jpg',
    report: {
      likelyTitle:
        'Interstellar (2014) — Gargantua Black Hole Relativistic Accretion Disk (IMAX 70mm Still)',
      likelyCreatorOrSource:
        'Paramount Pictures / Warner Bros. · Double Negative Gravitational Renderer (DNGR) & Kip Thorne',
      confidenceLevel: 'High',
      executiveSummary:
        'Standalone reverse image forensic trace identifies the relativistic gravitational lensing accretion disk of the supermassive spinning black hole Gargantua from "Interstellar" (2014), computed using Kip Thorne\'s general-relativistic geodesic equations and exposed onto 15-perf 65mm IMAX film.',
      visibleTextAndLogos: ['IMAX 70MM · DNGR GEODESIC RENDER', 'PARAMOUNT PICTURES / WARNER BROS.'],
      spokenQuotesOrLyrics: [],
      visualClues: {
        peopleOrCharacters: ['Endurance Deep-Space Expedition Craft (silhouette against photon sphere)'],
        locationsOrSettings: ['Gargantua Event Horizon & Relativistic Doppler-Beamed Accretion Disk'],
        mediaOrGameElements: ['15-perf 65mm IMAX Theatrical Reference Still (1280×720 px)'],
      },
      searchQueriesSuggested: [
        'Interstellar Gargantua black hole accretion disk IMAX 70mm reference still',
        'Kip Thorne Double Negative Gravitational Renderer DNGR black hole image',
        'Classical and Quantum Gravity Interstellar gravitational lensing figure',
      ],
      groundedLinks: [
        {
          title: 'Wired — How Building a Black Hole for Interstellar Led to a Scientific Discovery',
          uri: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
          domain: 'wired.com',
        },
        {
          title:
            'Classical and Quantum Gravity — Gravitational Lensing by Spinning Black Holes in Astrophysics, and in the Movie Interstellar',
          uri: 'https://iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
          domain: 'iopscience.iop.org',
        },
      ],
      analyzedWithVideoAudio: false,
      searchMode: 'standard',
      authenticityAssessment:
        'Verified authentic general-relativistic ray-traced IMAX 70mm still with continuous photon-ring caustic geometry and zero generative diffusion or splicing artifacts.',
    },
    matches: [
      {
        url: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
        normalizedUrl: 'wired.com/2014/10/astrophysics-interstellar-black-hole',
        title: 'How Building a Black Hole for Interstellar Led to a Scientific Discovery | WIRED',
        domain: 'wired.com',
        platform: 'News & Web',
        thumbnail: '/sample/gargantua.jpg',
        hits: 1,
        totalFrames: 1,
        matchedTimestamps: ['Still Image'],
        matchedFrameIds: ['standalone_image'],
        bestPosition: 1,
        matchClassification: 'Complete Match',
        similarityScore: 99,
      },
      {
        url: 'https://iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
        normalizedUrl: 'iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
        title: 'Gravitational Lensing by Spinning Black Holes in Astrophysics (IOPscience)',
        domain: 'iopscience.iop.org',
        platform: 'News & Web',
        thumbnail: '/sample/gargantua.jpg',
        hits: 1,
        totalFrames: 1,
        matchedTimestamps: ['Still Image'],
        matchedFrameIds: ['standalone_image'],
        bestPosition: 2,
        matchClassification: 'Complete Match',
        similarityScore: 98,
      },
      {
        url: 'https://www.reddit.com/r/space/comments/interstellar_gargantua_dngr_render_analysis/',
        normalizedUrl: 'reddit.com/r/space/comments/interstellar_gargantua_dngr_render_analysis',
        title: 'High-Resolution IMAX 70mm Scan of Gargantua Photon Ring — r/space',
        domain: 'reddit.com',
        platform: 'Reddit',
        thumbnail: '/assets/aistudio/endurance_photon_slingshot.jpg',
        hits: 1,
        totalFrames: 1,
        matchedTimestamps: ['Still Image'],
        matchedFrameIds: ['standalone_image'],
        bestPosition: 3,
        matchClassification: 'Partial Match',
        similarityScore: 92,
        cacheMeta: {
          cached: true,
          cachedAt: Date.now() - 3 * 60 * 60 * 1000,
          sourceBuildVersion: '1.0.0',
          currentBuildVersion: '1.0.1',
          isLegacyBuild: true,
        },
      },
    ],
  },
  {
    id: 'still_endurance_slingshot',
    label: 'Endurance Photon Ring Slingshot',
    filename: 'endurance_ranger_photon_ring_slingshot.png',
    url: '/assets/aistudio/endurance_photon_slingshot.jpg',
    report: {
      likelyTitle:
        'Endurance Ranger Spacecraft — Relativistic Photon Sphere Orbital Slingshot Plate',
      likelyCreatorOrSource:
        'DNEG VFX / IMAX 70mm Optical Archive · Practical Miniature & DNGR Composite Still',
      confidenceLevel: 'High',
      executiveSummary:
        'Reverse image forensics identifies the high-resolution composite plate of the Endurance ring module and Ranger lander executing a gravitational slingshot maneuver along Gargantua\'s inner photon sphere.',
      visibleTextAndLogos: ['ENDURANCE TELEMETRY · RANGER 02', 'IMAX 70MM ARCHIVE PLATE'],
      spokenQuotesOrLyrics: [],
      visualClues: {
        peopleOrCharacters: ['Joseph Cooper & Amelia Brand (Endurance 12-module ring spacecraft)'],
        locationsOrSettings: ['Inner Photon Ring & Accretion Halo Boundary'],
        mediaOrGameElements: ['Lossless PNG Forensic Plate (1280×720 px)'],
      },
      searchQueriesSuggested: [
        'Endurance spacecraft Gargantua orbital slingshot IMAX plate',
        'Interstellar practical miniature Endurance DNEG composite still',
      ],
      groundedLinks: [
        {
          title: 'IOPscience — Double Negative Gravitational Renderer Optical Plates',
          uri: 'https://iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
          domain: 'iopscience.iop.org',
        },
        {
          title: 'Wired — Astrophysics of Interstellar\'s Spinning Black Hole',
          uri: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
          domain: 'wired.com',
        },
      ],
      analyzedWithVideoAudio: false,
      searchMode: 'standard',
      authenticityAssessment:
        'Verified authentic lossless composite reference plate with natural anamorphic lens flare and unmanipulated edge gradients.',
    },
    matches: [
      {
        url: 'https://iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
        normalizedUrl: 'iopscience.iop.org/article/10.1088/0264-9381/32/6/065001',
        title: 'DNGR Relativistic Camera & Endurance Slingshot Plate — IOPscience',
        domain: 'iopscience.iop.org',
        platform: 'News & Web',
        thumbnail: '/assets/aistudio/endurance_photon_slingshot.jpg',
        hits: 1,
        totalFrames: 1,
        matchedTimestamps: ['Still Image'],
        matchedFrameIds: ['standalone_image'],
        bestPosition: 1,
        matchClassification: 'Complete Match',
        similarityScore: 99,
      },
      {
        url: 'https://www.wired.com/2014/10/astrophysics-interstellar-black-hole/',
        normalizedUrl: 'wired.com/2014/10/astrophysics-interstellar-black-hole',
        title: 'How Building a Black Hole for Interstellar Led to a Scientific Discovery | WIRED',
        domain: 'wired.com',
        platform: 'News & Web',
        thumbnail: '/assets/aistudio/gargantua_accretion_horizon.jpg',
        hits: 1,
        totalFrames: 1,
        matchedTimestamps: ['Still Image'],
        matchedFrameIds: ['standalone_image'],
        bestPosition: 2,
        matchClassification: 'Partial Match',
        similarityScore: 94,
      },
    ],
  },
];

export const ReverseImageSearchPanel: React.FC<ReverseImageSearchPanelProps> = ({
  serpApiKey,
  onOpenSettings,
  videoFrames = [],
  onRecordHistoryTrace,
  restoredHistoryTrace = null,
  showDevToolsMode = false,
}) => {
  const [loadedImage, setLoadedImage] = useState<StandaloneImageAsset | null>(null);

  const [imageUrlInput, setImageUrlInput] = useState<string>('');
  const [isUrlInputOpen, setIsUrlInputOpen] = useState<boolean>(false);
  const [isDraggingImage, setIsDraggingImage] = useState<boolean>(false);
  const [isLoupeActive, setIsLoupeActive] = useState<boolean>(false);
  const [loupeZoomFactor, setLoupeZoomFactor] = useState<2.5 | 4 | 6 | 8>(2.5);
  const [isLoupePixelated, setIsLoupePixelated] = useState<boolean>(false);
  const [loupeSampledHex, setLoupeSampledHex] = useState<string>('#D97757');
  const [loupeSampledCoords, setLoupeSampledCoords] = useState<{ x: number; y: number }>({
    x: 640,
    y: 360,
  });
  const [isHighContrastStill, setIsHighContrastStill] = useState<boolean>(false);
  const [showOpticalReticleGrid, setShowOpticalReticleGrid] = useState<boolean>(true);
  const [loupePointer, setLoupePointer] = useState<{
    normX: number;
    normY: number;
    viewportWidth: number;
    viewportHeight: number;
  }>({
    normX: 0.5,
    normY: 0.5,
    viewportWidth: 560,
    viewportHeight: 320,
  });

  // Standalone Engine Toggles & Search State
  const [enableImageGemini, setEnableImageGemini] = useState<boolean>(true);
  const [enableImageLens, setEnableImageLens] = useState<boolean>(true);
  const [isImageSearching, setIsImageSearching] = useState<boolean>(false);
  const [imageSearchStep, setImageSearchStep] = useState<string>('');
  const [imageProgressPercent, setImageProgressPercent] = useState<number>(0);
  const [imageRemainingSeconds, setImageRemainingSeconds] = useState<number>(0);
  const [imageGeminiReport, setImageGeminiReport] = useState<ExtendedImageForensicReport | null>(null);
  const [imageLensMatches, setImageLensMatches] = useState<AggregatedLensMatch[]>([]);
  const [imageGeminiError, setImageGeminiError] = useState<string | null>(null);
  const [imageLensError, setImageLensError] = useState<string | null>(null);
  void imageLensError;
  const [imageMarkdownCopied, setImageMarkdownCopied] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const previewImgRef = useRef<HTMLImageElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef<number>(0);
  const [globalSafeMode] = useGlobalSafeMode();
  const [rateLimitRetryMessage, setRateLimitRetryMessage] = useState<string | null>(null);
  const [isGeminiCooldownFallback, setIsGeminiCooldownFallback] = useState<boolean>(false);
  const [isImageDemosMenuOpen, setIsImageDemosMenuOpen] = useState<boolean>(false);
  const imageDemosMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isImageDemosMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        imageDemosMenuRef.current &&
        !imageDemosMenuRef.current.contains(event.target as Node)
      ) {
        setIsImageDemosMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsImageDemosMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isImageDemosMenuOpen]);

  useEffect(() => {
    setRateLimitRetryMessage(null);
    setIsGeminiCooldownFallback(false);
  }, [loadedImage]);

  useEffect(() => {
    if (!isImageSearching) return;
    const progressTimer = window.setInterval(() => {
      setImageProgressPercent((prev) => {
        if (prev >= 95) return prev;
        const step = prev < 45 ? 3 : prev < 78 ? 2 : 1;
        return Math.min(95, prev + step);
      });
    }, 480);
    const countdownTimer = window.setInterval(() => {
      setImageRemainingSeconds((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);
    return () => {
      window.clearInterval(progressTimer);
      window.clearInterval(countdownTimer);
    };
  }, [isImageSearching]);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  useEffect(() => {
    if (!restoredHistoryTrace) return;
    setImageGeminiError(null);
    setImageLensError(null);
    if (restoredHistoryTrace.report) {
      setImageGeminiReport(restoredHistoryTrace.report);
    }
    if (Array.isArray(restoredHistoryTrace.matches)) {
      setImageLensMatches(restoredHistoryTrace.matches);
    }
    if (restoredHistoryTrace.imageAsset) {
      const snap = restoredHistoryTrace.imageAsset;
      const resolvedUrl =
        snap.dataUrl ||
        restoredHistoryTrace.previewImageUrl ||
        '/sample/gargantua.jpg';
      setLoadedImage({
        filename: snap.filename || restoredHistoryTrace.filename,
        dataUrl: resolvedUrl,
        originalDataUrl: snap.originalDataUrl || resolvedUrl,
        width: snap.width || 1280,
        height: snap.height || 720,
        originalWidth: snap.originalWidth || snap.width || 1280,
        originalHeight: snap.originalHeight || snap.height || 720,
        sizeBytes: snap.sizeBytes || 48920,
        sharpnessScore: snap.sharpnessScore || 86.4,
        isCropped: Boolean(snap.isCropped),
        activeRatio: (snap.activeRatio as BatchCropAspectRatio) || 'original',
      });
      showNotice(`Restored past trace image: ${snap.filename || restoredHistoryTrace.filename}`);
    } else if (restoredHistoryTrace.previewImageUrl) {
      setLoadedImage((prev) => ({
        filename: restoredHistoryTrace.filename || prev?.filename || 'restored_image.jpg',
        dataUrl: restoredHistoryTrace.previewImageUrl || prev?.dataUrl || '',
        originalDataUrl:
          restoredHistoryTrace.previewImageUrl || prev?.originalDataUrl || '',
        width: prev?.width || 1280,
        height: prev?.height || 720,
        originalWidth: prev?.originalWidth || 1280,
        originalHeight: prev?.originalHeight || 720,
        sizeBytes: prev?.sizeBytes || 48920,
        sharpnessScore: prev?.sharpnessScore || 85,
        isCropped: false,
        activeRatio: 'original',
      }));
      showNotice(`Restored past trace image: ${restoredHistoryTrace.filename}`);
    } else if (restoredHistoryTrace.filename) {
      setLoadedImage((prev) =>
        prev
          ? {
              ...prev,
              filename: restoredHistoryTrace.filename,
            }
          : prev
      );
    }
  }, [restoredHistoryTrace]);

  /**
   * Normalizes any loaded image source (File, Blob, URL, or Data URL) into a JPEG canvas dataUrl
   * under 450 KB and computes its Laplacian edge sharpness score.
   */
  const ingestImageSource = async (sourceUrl: string, filename: string) => {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Could not decode image: ${filename}`));
        el.src = sourceUrl;
      });

      const origW = img.naturalWidth || 1146;
      const origH = img.naturalHeight || 480;
      const canvas = document.createElement('canvas');
      canvas.width = origW;
      canvas.height = origH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, origW, origH);
      }

      const evalW = Math.min(240, origW);
      const evalH = Math.max(16, Math.round((origH / origW) * evalW));
      const evalCanvas = document.createElement('canvas');
      evalCanvas.width = evalW;
      evalCanvas.height = evalH;
      const evalCtx = evalCanvas.getContext('2d');
      let sharpnessScore = 75.0;
      if (evalCtx) {
        evalCtx.drawImage(canvas, 0, 0, evalW, evalH);
        const imgData = evalCtx.getImageData(0, 0, evalW, evalH);
        sharpnessScore = evaluateFrameSharpness(imgData.data, evalW, evalH).sharpnessScore;
      }

      const compressed = compressCanvasToJpegUnder450KB(canvas);
      setLoadedImage({
        filename,
        dataUrl: compressed.dataUrl,
        originalDataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height,
        originalWidth: origW,
        originalHeight: origH,
        sizeBytes: compressed.sizeBytes,
        sharpnessScore,
        isCropped: false,
        activeRatio: 'original',
      });
      setImageGeminiError(null);
      setImageLensError(null);
      setImageGeminiReport(null);
      setImageLensMatches([]);

      showNotice(`Loaded ${filename} (${origW}×${origH} px)`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to decode image file. Try another image.';
      setImageGeminiError(message);
    }
  };

  const handleLoadDemoGargantua = () => {
    void ingestImageSource('/sample/gargantua.jpg', 'gargantua.jpg');
  };

  const handleClearLoadedImage = () => {
    setLoadedImage(null);
    setImageGeminiReport(null);
    setImageLensMatches([]);
    setImageGeminiError(null);
    setImageLensError(null);
    setIsLoupeActive(false);
    setStatusNotice(null);
  };

  const handleImageFileSelected = async (file: File) => {
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(file.name)) {
      setImageGeminiError('Unsupported file format. Please select a JPEG, PNG, WebP, GIF, or AVIF image.');
      return;
    }
    const objUrl = URL.createObjectURL(file);
    try {
      await ingestImageSource(objUrl, file.name);
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const ext = imageType.split('/')[1] || 'png';
            const file = new File([blob], `clipboard_capture_${Date.now()}.${ext}`, {
              type: imageType,
            });
            await handleImageFileSelected(file);
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      if (text && (text.startsWith('http://') || text.startsWith('https://') || text.startsWith('data:image/'))) {
        await ingestImageSource(text.trim(), 'clipboard_url_image.jpg');
        return;
      }
      setImageGeminiError('No image found on clipboard. Copy an image or image URL first, or use Upload Image.');
    } catch {
      setIsUrlInputOpen(true);
      showNotice('Paste an image URL or data URI below');
    }
  };

  const handleApplyAspectCrop = async (ratio: BatchCropAspectRatio) => {
    if (!loadedImage) return;
    if (ratio === 'original') {
      setLoadedImage((prev) =>
        prev
          ? {
              ...prev,
              dataUrl: prev.originalDataUrl,
              width: prev.originalWidth > 1280 ? 1280 : prev.originalWidth,
              height:
                prev.originalWidth > 1280
                  ? Math.round(prev.originalHeight * (1280 / prev.originalWidth))
                  : prev.originalHeight,
              isCropped: false,
              activeRatio: 'original',
            }
          : prev
      );
      showNotice('Restored original image geometry');
      return;
    }

    const spec = computeAspectRatioCropRect({
      sourceWidth: loadedImage.originalWidth,
      sourceHeight: loadedImage.originalHeight,
      aspectRatio: ratio,
    });

    try {
      const cropped = await cropFrameDataUrl(loadedImage.originalDataUrl, spec.rect);
      setLoadedImage((prev) =>
        prev
          ? {
              ...prev,
              dataUrl: cropped.dataUrl,
              width: cropped.width,
              height: cropped.height,
              sizeBytes: cropped.sizeBytes,
              isCropped: true,
              activeRatio: ratio,
            }
          : prev
      );
      showNotice(`Cropped image to ${ratio} (${cropped.width}×${cropped.height} px)`);
    } catch {
      setLoadedImage((prev) =>
        prev
          ? {
              ...prev,
              width: spec.targetWidth,
              height: spec.targetHeight,
              isCropped: true,
              activeRatio: ratio,
            }
          : prev
      );
    }
  };

  const handleImportFromVideoKeyframe = (frame: ExtractedFrame, index: number) => {
    setLoadedImage({
      filename: `video_keyframe_${String(index + 1).padStart(2, '0')}_${frame.formattedTime.replace(/[:.]/g, '-')}.jpg`,
      dataUrl: frame.dataUrl,
      originalDataUrl: frame.originalDataUrl || frame.dataUrl,
      width: frame.width,
      height: frame.height,
      originalWidth: frame.originalWidth || frame.width,
      originalHeight: frame.originalHeight || frame.height,
      sizeBytes: frame.sizeBytes,
      sharpnessScore: frame.sharpnessScore,
      isCropped: Boolean(frame.isCropped),
      activeRatio: 'original',
    });
    setImageGeminiError(null);
    setImageLensError(null);
    setImageLensMatches([]);
    showNotice(`Imported Keyframe #${index + 1} (TC ${frame.formattedTime}) for standalone image search`);
  };

  const handleRunStandaloneImageSearch = async (forceRefresh = false) => {
    if (!loadedImage) {
      setImageGeminiError('Please upload, paste, or load a photo before running a search.');
      return;
    }
    if (!enableImageGemini && !enableImageLens) {
      setImageGeminiError('Please enable at least one search engine (Engine A or Engine B).');
      return;
    }

    setIsImageSearching(true);
    setImageProgressPercent(15);
    setImageRemainingSeconds(6);
    setImageGeminiError(null);
    setImageLensError(null);

    let activeDataUrl = loadedImage.dataUrl;
    // Ensure we send a base64 dataUrl if the asset is still a relative path
    if (!activeDataUrl.startsWith('data:')) {
      try {
        const resp = await fetch(activeDataUrl);
        const blob = await resp.blob();
        activeDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to encode image'));
          reader.readAsDataURL(blob);
        });
      } catch {
        // fallback
      }
    }

    setRateLimitRetryMessage(null);
    setIsGeminiCooldownFallback(false);

    let nextReport: ExtendedImageForensicReport | null = null;
    let nextMatches: AggregatedLensMatch[] = [];

    try {
      setImageProgressPercent(28);
      setImageRemainingSeconds(5);
      setImageSearchStep(
        `${forceRefresh ? 'Force-Refreshing (no_cache=true) ' : ''}3-Layer Origin & Subject Profile Scan: "${loadedImage.filename}" (${loadedImage.width}×${loadedImage.height} px)...`
      );

      const callImageOriginPipeline = async (): Promise<{
        ok: boolean;
        status: number;
        data: {
          report?: ExtendedImageForensicReport;
          matches?: AggregatedLensMatch[];
          subjectProfiles?: SubjectVisualAestheticProfile[];
          originAnalysis?: ImageOriginAnalysis;
          filenameSlugQuery?: string;
          onImageText?: string;
          candidateHandles?: string[];
          detectedCreatorHandle?: string;
          attributedCreator?: string;
          earliestPostUrl?: string;
          primaryPostUrl?: string;
          pixelLensStatus?: PixelLensDiagnosticStatus;
          serpapiStatus?: ExtendedImageForensicReport['serpapiStatus'];
          cacheMeta?: CacheHitMetadata;
          rateLimited?: boolean;
          error?: string;
          code?: string;
        } | null;
        errorText: string;
        isRateLimit: boolean;
      }> => {
        const resp = await fetch('/api/search/image-origin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dataUrl: activeDataUrl,
            filename: loadedImage.filename,
            width: loadedImage.width,
            height: loadedImage.height,
            clientSerpApiKey: serpApiKey,
            safeSearchOff: !globalSafeMode,
            enableGemini: enableImageGemini,
            enableLens: enableImageLens,
            forceRefresh: Boolean(forceRefresh),
          }),
        });

        const rawText = await resp.text();
        let data: {
          report?: ExtendedImageForensicReport;
          matches?: AggregatedLensMatch[];
          subjectProfiles?: SubjectVisualAestheticProfile[];
          originAnalysis?: ImageOriginAnalysis;
          filenameSlugQuery?: string;
          onImageText?: string;
          candidateHandles?: string[];
          detectedCreatorHandle?: string;
          attributedCreator?: string;
          earliestPostUrl?: string;
          primaryPostUrl?: string;
          pixelLensStatus?: PixelLensDiagnosticStatus;
          serpapiStatus?: ExtendedImageForensicReport['serpapiStatus'];
          rateLimited?: boolean;
          error?: string;
          code?: string;
        } | null = null;
        if (rawText) {
          try {
            data = JSON.parse(rawText);
          } catch {
            data = null;
          }
        }
        const errorText =
          data?.error || (!resp.ok ? rawText || `Image search returned status ${resp.status}` : '');
        const isRateLimit =
          resp.status === 429 ||
          Boolean(data?.rateLimited) ||
          data?.code === 'GEMINI_QUOTA_EXCEEDED' ||
          /429|RESOURCE_EXHAUSTED|rate[\s_-]*limit|temporarily busy|quota/i.test(errorText);

        return {
          ok: resp.ok && !data?.error,
          status: resp.status,
          data,
          errorText,
          isRateLimit,
        };
      };

      let originAttempt = await callImageOriginPipeline();
      if (!originAttempt.ok && originAttempt.isRateLimit) {
        setRateLimitRetryMessage('Rate limit reached — retrying in 2s...');
        setImageSearchStep('Rate limit reached — retrying in 2s...');
        await new Promise((resolve) => setTimeout(resolve, 1000));
        setRateLimitRetryMessage('Rate limit reached — retrying in 1s...');
        setImageSearchStep('Rate limit reached — retrying in 1s...');
        await new Promise((resolve) => setTimeout(resolve, 1000));
        setRateLimitRetryMessage(null);
        originAttempt = await callImageOriginPipeline();
      }

      if (originAttempt.data?.report) {
        const enrichedReport: ExtendedImageForensicReport = {
          ...originAttempt.data.report,
          subjectProfiles:
            originAttempt.data.subjectProfiles ||
            originAttempt.data.report.subjectProfiles ||
            [],
          originAnalysis:
            originAttempt.data.originAnalysis ||
            originAttempt.data.report.originAnalysis,
          onImageText:
            originAttempt.data.onImageText ||
            originAttempt.data.report.onImageText ||
            originAttempt.data.originAnalysis?.onImageText,
          candidateHandles:
            originAttempt.data.candidateHandles ||
            originAttempt.data.report.candidateHandles ||
            originAttempt.data.originAnalysis?.candidateHandles,
          detectedCreatorHandle:
            originAttempt.data.detectedCreatorHandle ||
            originAttempt.data.report.detectedCreatorHandle,
          attributedCreator:
            originAttempt.data.attributedCreator ||
            originAttempt.data.report.attributedCreator,
          earliestPostUrl:
            originAttempt.data.earliestPostUrl ||
            originAttempt.data.report.earliestPostUrl,
          primaryPostUrl:
            originAttempt.data.primaryPostUrl ||
            originAttempt.data.report.primaryPostUrl,
          filenameSlugQuery:
            originAttempt.data.filenameSlugQuery ||
            originAttempt.data.report.filenameSlugQuery,
          pixelLensStatus:
            originAttempt.data.pixelLensStatus ||
            originAttempt.data.report.pixelLensStatus ||
            originAttempt.data.originAnalysis?.pixelLensStatus,
          serpapiStatus:
            originAttempt.data.serpapiStatus ||
            originAttempt.data.report.serpapiStatus,
          cacheMeta:
            originAttempt.data.cacheMeta ||
            originAttempt.data.report.cacheMeta,
        };
        nextReport = enrichedReport;
        setImageGeminiReport(enrichedReport);
      }

      if (Array.isArray(originAttempt.data?.matches)) {
        const realVerifiedMatches = originAttempt.data!.matches.filter(
          (m) => m && m.url && !isFakeGenericSearchUrl(m.url)
        );
        nextMatches = realVerifiedMatches;
        setImageLensMatches(realVerifiedMatches);
      }

      if (!originAttempt.ok && !nextReport) {
        if (originAttempt.isRateLimit) {
          setImageGeminiError(null);
          setIsGeminiCooldownFallback(true);
        } else {
          setImageGeminiError(
            sanitizeFrameTraceErrorMessage(
              originAttempt.errorText || `Image search returned status ${originAttempt.status}`
            )
          );
        }
      } else if (originAttempt.isRateLimit) {
        setIsGeminiCooldownFallback(true);
      }

      onRecordHistoryTrace?.(
        loadedImage.filename,
        nextReport || imageGeminiReport,
        nextMatches,
        {
          filename: loadedImage.filename,
          dataUrl: activeDataUrl || loadedImage.dataUrl,
          originalDataUrl: loadedImage.originalDataUrl || activeDataUrl || loadedImage.dataUrl,
          width: loadedImage.width,
          height: loadedImage.height,
          originalWidth: loadedImage.originalWidth,
          originalHeight: loadedImage.originalHeight,
          sizeBytes: loadedImage.sizeBytes,
          sharpnessScore: loadedImage.sharpnessScore,
          isCropped: loadedImage.isCropped,
          activeRatio: loadedImage.activeRatio,
        }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      setImageGeminiError(sanitizeFrameTraceErrorMessage(msg));
    } finally {
      setRateLimitRetryMessage(null);
      setImageProgressPercent(100);
      setImageRemainingSeconds(0);
      setIsImageSearching(false);
      setImageSearchStep('');
    }
  };

  const handleCopyImageMarkdown = async () => {
    if (!loadedImage) return;
    const md = buildStandaloneImageForensicMarkdown({
      imageFilename: loadedImage.filename,
      width: loadedImage.width,
      height: loadedImage.height,
      sizeBytes: loadedImage.sizeBytes,
      sharpnessScore: loadedImage.sharpnessScore,
      isCropped: loadedImage.isCropped,
      geminiReport: imageGeminiReport,
      lensMatches: imageLensMatches,
    });

    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setImageMarkdownCopied(true);
    window.setTimeout(() => setImageMarkdownCopied(false), 2400);
  };

  const handleExportImageDossierPdf = () => {
    if (!loadedImage) return;
    const verifiedMatches = imageLensMatches.filter(
      (m) => m && m.url && !isFakeGenericSearchUrl(m.url)
    );
    const enrichedPdfDossier = imageGeminiReport
      ? {
          ...imageGeminiReport,
          subjectProfiles: Array.isArray(imageGeminiReport.subjectProfiles)
            ? imageGeminiReport.subjectProfiles.map((subj) => {
                const overall = Number(subj.aestheticScore || 8.6);
                const styling = Number(subj.stylingScore || overall).toFixed(1);
                const lighting = Number(subj.lightingAndCompositionScore || overall).toFixed(1);
                const clarity = Number(subj.imageClarityScore || overall).toFixed(1);
                const combinedGenderArchetype = subj.aestheticArchetype
                  ? `${subj.genderPresentation} · ${subj.aestheticArchetype}`
                  : subj.genderPresentation;
                const combinedHeightAndWeight = [
                  subj.estimatedHeightAndBuild,
                  subj.estimatedWeightAndFrame ? `Weight & Frame: ${subj.estimatedWeightAndFrame}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ');
                const combinedHairAndEyes = [
                  subj.eyeColorAndShape ? `Eyes: ${subj.eyeColorAndShape}` : '',
                  subj.hairAndFacialFeatures,
                ]
                  .filter(Boolean)
                  .join('  |  ');
                const combinedAttireAndEnv = [
                  subj.figureAndSilhouette ? `Figure & Silhouette: ${subj.figureAndSilhouette}` : '',
                  subj.attireAndAccessories || subj.attireAndCosplayIdentity,
                  subj.environmentAndProps
                    ? `Environment & Props: ${subj.environmentAndProps}`
                    : '',
                ]
                  .filter(Boolean)
                  .join('  |  ');
                const breakdownWithSubScores = `[Sub-Scores — Styling: ${styling}/10 · Lighting & Composition: ${lighting}/10 · Image Clarity: ${clarity}/10] ${
                  subj.aestheticBreakdown || ''
                }`.trim();

                return {
                  ...subj,
                  genderPresentation: combinedGenderArchetype,
                  estimatedHeightAndBuild: combinedHeightAndWeight,
                  hairAndFacialFeatures: combinedHairAndEyes,
                  attireAndCosplayIdentity: combinedAttireAndEnv,
                  aestheticBreakdown: breakdownWithSubScores,
                };
              })
            : [],
        }
      : null;

    const savedPdfName = exportReverseImageDossierPdf({
      imageDataUrl: loadedImage.dataUrl,
      filename: loadedImage.filename,
      dimensions: `${loadedImage.width}×${loadedImage.height} px`,
      fileSize: `${(loadedImage.sizeBytes / 1024).toFixed(1)} KB`,
      dossier: enrichedPdfDossier,
      matches: verifiedMatches,
    });
    showNotice(`Exported PDF Dossier: ${savedPdfName}`);
  };

  const handleDownloadStill = () => {
    if (!loadedImage) return;
    const link = document.createElement('a');
    link.href = loadedImage.dataUrl;
    const baseName = loadedImage.filename.replace(/\.[^/.]+$/, '');
    link.download = `${baseName}_${loadedImage.width}x${loadedImage.height}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotice('Downloaded forensic still image');
  };

  // Sync dropZone viewport dimensions and prevent page scrolling on mobile touch when loupe is active
  useEffect(() => {
    const el = dropZoneRef.current;
    if (!el) return;

    const syncViewportSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setLoupePointer((prev) => ({
          ...prev,
          viewportWidth: rect.width,
          viewportHeight: rect.height,
        }));
      }
    };

    syncViewportSize();
    window.addEventListener('resize', syncViewportSize);
    return () => window.removeEventListener('resize', syncViewportSize);
  }, [isLoupeActive, loadedImage?.dataUrl]);

  useEffect(() => {
    const el = dropZoneRef.current;
    if (!el || !isLoupeActive) return;

    const handleTouch = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      e.stopPropagation();
      const touch = e.touches[0];
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setLoupePointer({
          normX: Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width)),
          normY: Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height)),
          viewportWidth: rect.width,
          viewportHeight: rect.height,
        });
      }
    };

    el.addEventListener('touchstart', handleTouch, { passive: false });
    el.addEventListener('touchmove', handleTouch, { passive: false });
    return () => {
      el.removeEventListener('touchstart', handleTouch);
      el.removeEventListener('touchmove', handleTouch);
    };
  }, [isLoupeActive]);

  const isCompactMobileViewport =
    loupePointer.viewportWidth < 500 ||
    (typeof window !== 'undefined' && window.innerWidth < 640);
  const activeLensSize = isCompactMobileViewport ? 116 : 184;

  const loupeTransform = computeMagnifierLensTransform({
    normX: loupePointer.normX,
    normY: loupePointer.normY,
    viewportWidth: loupePointer.viewportWidth,
    viewportHeight: loupePointer.viewportHeight,
    lensSize: activeLensSize,
    zoomFactor: loupeZoomFactor,
  });

  // High-precision HTML5 Canvas Optical Loupe renderer accounting for object-contain letterbox/pillarbox geometry
  useEffect(() => {
    if (!isLoupeActive || !loadedImage) return;
    const canvas = loupeCanvasRef.current;
    const imgEl = previewImgRef.current;
    if (!canvas || !imgEl || !imgEl.complete || imgEl.naturalWidth === 0 || imgEl.naturalHeight === 0) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const natW = imgEl.naturalWidth;
    const natH = imgEl.naturalHeight;
    const vpW = Math.max(1, loupePointer.viewportWidth);
    const vpH = Math.max(1, loupePointer.viewportHeight);

    // Compute exact rendered object-contain rectangle inside the viewport
    const imgAspect = natW / natH;
    const vpAspect = vpW / vpH;
    let renderW = vpW;
    let renderH = vpH;
    let offsetX = 0;
    let offsetY = 0;

    if (imgAspect > vpAspect) {
      renderW = vpW;
      renderH = vpW / imgAspect;
      offsetY = (vpH - renderH) / 2;
    } else {
      renderH = vpH;
      renderW = vpH * imgAspect;
      offsetX = (vpW - renderW) / 2;
    }

    const cursorVpX = loupeTransform.clampedNormX * vpW;
    const cursorVpY = loupeTransform.clampedNormY * vpH;
    const imgNormX = Math.max(0, Math.min(1, (cursorVpX - offsetX) / Math.max(1, renderW)));
    const imgNormY = Math.max(0, Math.min(1, (cursorVpY - offsetY) / Math.max(1, renderH)));

    const centerSrcX = imgNormX * natW;
    const centerSrcY = imgNormY * natH;

    // Sample window size in source image pixels so magnification is strictly relative to the rendered image size
    const lensPx = loupeTransform.lensSizePx;
    const scaleX = natW / Math.max(1, renderW);
    const scaleY = natH / Math.max(1, renderH);
    const sampleW = Math.max(8, (lensPx / loupeZoomFactor) * scaleX);
    const sampleH = Math.max(8, (lensPx / loupeZoomFactor) * scaleY);
    const sx = Math.max(0, Math.min(natW - sampleW, centerSrcX - sampleW / 2));
    const sy = Math.max(0, Math.min(natH - sampleH, centerSrcY - sampleH / 2));

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0E0D0C';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = !isLoupePixelated;
    ctx.imageSmoothingQuality = isLoupePixelated ? 'low' : 'high';

    try {
      ctx.drawImage(imgEl, sx, sy, sampleW, sampleH, 0, 0, canvas.width, canvas.height);

      // Optional subtle pixel inspection matrix overlay when Pixel Crisp mode is active at high zoom
      if (isLoupePixelated && loupeZoomFactor >= 4) {
        const gridStep = Math.max(6, Math.round(canvas.width / Math.max(8, sampleW)));
        if (gridStep >= 6) {
          ctx.strokeStyle = 'rgba(255,255,255,0.08)';
          ctx.lineWidth = 0.5;
          ctx.beginPath();
          for (let gx = gridStep; gx < canvas.width; gx += gridStep) {
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, canvas.height);
          }
          for (let gy = gridStep; gy < canvas.height; gy += gridStep) {
            ctx.moveTo(0, gy);
            ctx.lineTo(canvas.width, gy);
          }
          ctx.stroke();
        }
      }

      // Sample center pixel color for live forensic hex readout
      const midX = Math.floor(canvas.width / 2);
      const midY = Math.floor(canvas.height / 2);
      const pixel = ctx.getImageData(midX, midY, 1, 1).data;
      const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
      const nextHex = `#${toHex(pixel[0])}${toHex(pixel[1])}${toHex(pixel[2])}`;
      const nextX = Math.round(imgNormX * (loadedImage?.width || 1));
      const nextY = Math.round(imgNormY * (loadedImage?.height || 1));
      setLoupeSampledHex((prev) => (prev === nextHex ? prev : nextHex));
      setLoupeSampledCoords((prev) =>
        prev.x === nextX && prev.y === nextY ? prev : { x: nextX, y: nextY }
      );
    } catch {
      // Fallback if cross-origin taint occurs
    }
  }, [
    isLoupeActive,
    loupeZoomFactor,
    isLoupePixelated,
    loadedImage?.dataUrl,
    loadedImage?.width,
    loadedImage?.height,
    loupePointer.viewportWidth,
    loupePointer.viewportHeight,
    loupeTransform.clampedNormX,
    loupeTransform.clampedNormY,
    loupeTransform.lensSizePx,
  ]);

  const aspectLabel = loadedImage
    ? formatImageAspectRatioLabel(loadedImage.width, loadedImage.height)
    : '—';
  const kbSize = loadedImage ? (loadedImage.sizeBytes / 1024).toFixed(1) : '0.0';
  const activeExampleStill = loadedImage
    ? SAMPLE_FORENSIC_STILLS.find((still) => still.filename === loadedImage.filename)
    : undefined;

  return (
    <section
      id="reverse-image-search"
      data-testid="standalone-reverse-image-search-section"
      aria-label="Standalone Reverse Image Search & Still Forensics"
      className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden space-y-0"
    >
      {/* Top Section Header Bar */}
      <div className="px-3.5 sm:px-6 py-3.5 sm:py-4 border-b border-[#312F2B] bg-[#1A1917] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#D97757] shrink-0" />
            <h2 className="text-base sm:text-lg font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
              Reverse Image Search
            </h2>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#252422] border border-[#383632] text-[#A6A29A]">
              Isolated Still-Image Workspace
            </span>
          </div>
          <p className="text-xs text-[#A6A29A]">
            Upload, paste, or crop any image or screenshot to find its original source across the web (kept separate from Reverse Video Search).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusNotice && (
            <span
              data-testid="image-search-status-notice"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-mono max-w-full truncate"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{statusNotice}</span>
            </span>
          )}

          {loadedImage && (
            <>
              <button
                type="button"
                onClick={handleCopyImageMarkdown}
                data-testid="copy-image-markdown-btn"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {imageMarkdownCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied Image Dossier</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#D97757]" />
                    <span>Copy Image Dossier</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleExportImageDossierPdf}
                data-testid="export-image-pdf-btn"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#141311] bg-gradient-to-r from-[#E5A93C] to-[#D97757] hover:from-[#F0B84D] hover:to-[#E28566] rounded-md shadow-sm transition-all whitespace-nowrap cursor-pointer"
              >
                <span>📄 Export PDF</span>
              </button>
            </>
          )}

          <div ref={imageDemosMenuRef} className="relative">
            <button
              type="button"
              data-testid="image-demos-dropdown-btn"
              aria-haspopup="menu"
              aria-expanded={isImageDemosMenuOpen}
              onClick={() => setIsImageDemosMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#E5A93C] hover:text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#D4A853]/45 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Demos</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  isImageDemosMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isImageDemosMenuOpen && (
              <div
                role="menu"
                data-testid="image-demos-dropdown-menu"
                className="absolute right-0 mt-1.5 z-40 w-60 rounded-md bg-[#1A1917] border border-[#3E3B36] shadow-2xl py-1 overflow-hidden"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="image-demo-menu-gargantua"
                  onClick={() => {
                    setIsImageDemosMenuOpen(false);
                    handleLoadDemoGargantua();
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-[#ECEAE4] hover:bg-[#2C2A26] hover:text-[#E5A93C] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <span>✨</span>
                  <span className="truncate">Interstellar — Gargantua (IMAX)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Shared hidden file input for Upload Photo */}
      <input
        ref={imageFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.jpg,.jpeg,.png,.webp,.gif,.avif"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImageFileSelected(f);
          e.target.value = '';
        }}
        className="hidden"
        id="standalone-image-upload-input"
      />

      {!loadedImage ? (
        /* Clean, Spacious Empty Dropzone Only (Cropping Canvas, Image Info Card & Forensic Dossier Hidden) */
        <div className="p-3.5 sm:p-8 space-y-3.5 sm:space-y-4">
          <div
            ref={dropZoneRef}
            data-testid="standalone-image-drop-zone"
            onDragEnter={(e) => {
              e.preventDefault();
              dragDepthRef.current += 1;
              setIsDraggingImage(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isDraggingImage) setIsDraggingImage(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
              if (dragDepthRef.current === 0) setIsDraggingImage(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              dragDepthRef.current = 0;
              setIsDraggingImage(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleImageFileSelected(file);
            }}
            className={`relative rounded-xl border-2 border-dashed p-5 sm:p-12 flex flex-col items-center justify-center text-center gap-4 transition-colors select-none ${
              isDraggingImage
                ? 'border-[#D97757] bg-[#D97757]/10'
                : 'border-[#383530] bg-[#0B0C0E] hover:border-[#D97757]/65'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center text-[#D97757]">
              <Upload className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-lg">
              <p className="text-base sm:text-lg font-serif-editorial font-semibold text-[#ECEAE4]">
                Drop any photo or screenshot here
              </p>
              <p className="text-xs text-[#A6A29A] leading-relaxed">
                Supports JPEG, PNG, WebP, GIF, and AVIF. Upload a local file, paste from clipboard, or load an image URL to trace its original web source.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <label
                htmlFor="standalone-image-upload-input"
                data-testid="standalone-image-upload-label"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md cursor-pointer transition-colors whitespace-nowrap shadow"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Image (.jpg, .png, .webp)</span>
              </label>

              <button
                type="button"
                onClick={handlePasteFromClipboard}
                data-testid="standalone-image-paste-btn"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#ECEAE4] bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Paste Clipboard</span>
              </button>

              <button
                type="button"
                onClick={() => setIsUrlInputOpen((prev) => !prev)}
                data-testid="standalone-image-url-toggle-btn"
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  isUrlInputOpen
                    ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4]'
                    : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Image URL</span>
              </button>
            </div>

            {isUrlInputOpen && (
              <div className="w-full max-w-lg flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                <input
                  type="url"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  placeholder="Paste direct image URL or data:image/... URI"
                  data-testid="standalone-image-url-input"
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#141311] border border-[#312F2B] focus:border-[#D97757] rounded-md text-[#ECEAE4] focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="standalone-image-url-load-btn"
                  onClick={() => {
                    if (!imageUrlInput.trim()) return;
                    const slug =
                      imageUrlInput.split('/').pop()?.split('?')[0] || 'remote_image.jpg';
                    void ingestImageSource(imageUrlInput.trim(), slug);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  Load Image URL
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              data-testid="try-demo-photo-btn"
              onClick={handleLoadDemoGargantua}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1A1917] border border-[#D4A853]/40 text-[#D4A853] hover:bg-[#D4A853]/10 transition-colors cursor-pointer mt-4 text-xs sm:text-sm font-medium"
            >
              <span>✨ Try Demo Photo</span>
            </button>
          </div>
        </div>
      ) : (
      <>
      {/* Explicit Example Photo Demo Callout Banner when a demo photo is active */}
      {activeExampleStill && (
        <div
          data-testid="example-photo-demo-banner"
          className="px-3.5 sm:px-6 py-2.5 bg-[#E5A93C]/10 border-b border-[#E5A93C]/30 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#ECEAE4] min-w-0">
            <span className="px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase tracking-wider bg-[#E5A93C]/20 text-[#E5A93C] border border-[#E5A93C]/40">
              DEMO PHOTO
            </span>
            <span className="text-[#C7C4BC]">
              Viewing demo photo:{' '}
              <strong className="text-[#ECEAE4]">
                Interstellar (2014) — {activeExampleStill.label}
              </strong>
              . Click Find Image Source or upload your own photo.
            </span>
          </div>
          <label
            htmlFor="standalone-image-upload-input"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono font-medium bg-[#1A1917] hover:bg-[#2C2A26] text-[#E5A93C] hover:text-[#ECEAE4] border border-[#E5A93C]/35 cursor-pointer transition-colors"
          >
            <Upload className="w-3 h-3" />
            <span>Upload Your Own Photo</span>
          </label>
        </div>
      )}

      {/* Main 12-Column Split Workstation: Left 7 Cols Image Inspector & Ingestion / Right 5 Cols Pipeline Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B] border-b border-[#312F2B]">
        {/* Left 7 Columns: Standalone Image Viewport, Optical Loupe & Quick Crop */}
        <div className="lg:col-span-7 flex flex-col justify-between min-w-0">
          {/* Image Inspector Toolbar */}
          <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-mono min-w-0">
              {activeExampleStill && (
                <span
                  data-testid="example-photo-toolbar-badge"
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#E5A93C]/20 text-[#E5A93C] border border-[#E5A93C]/40"
                >
                  DEMO PHOTO
                </span>
              )}
              <span className="text-[#ECEAE4] font-semibold truncate max-w-[140px] sm:max-w-[240px]">
                {loadedImage.filename}
              </span>
              <span aria-hidden="true" className="text-[#6E6A63]">·</span>
              <span data-testid="standalone-image-dimensions" className="text-[#D97757]">
                {loadedImage.width}×{loadedImage.height} px ({aspectLabel})
              </span>
              <span aria-hidden="true" className="text-[#6E6A63]">·</span>
              <span className="text-[#A6A29A]">{kbSize} KB</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="standalone-image-grid-toggle-btn"
                aria-pressed={showOpticalReticleGrid}
                onClick={() => setShowOpticalReticleGrid((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded text-[11px] sm:text-xs font-mono border transition-colors ${
                  showOpticalReticleGrid
                    ? 'bg-[#2C2A26] border-[#D97757]/70 text-[#ECEAE4] font-semibold'
                    : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <span>Reticle HUD</span>
              </button>

              <button
                type="button"
                data-testid="standalone-image-loupe-btn"
                aria-pressed={isLoupeActive}
                onClick={() => setIsLoupeActive((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded text-[11px] sm:text-xs font-mono border transition-colors ${
                  isLoupeActive
                    ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                    : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <ZoomIn className="w-3 h-3" />
                <span>{isLoupeActive ? `Loupe ${loupeZoomFactor}× On` : `Loupe ${loupeZoomFactor}×`}</span>
              </button>

              {isLoupeActive && (
                <div
                  data-testid="standalone-image-loupe-controls"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded bg-[#141311] border border-[#312F2B] text-[10px] font-mono"
                >
                  {([2.5, 4, 6, 8] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      data-testid={`standalone-image-loupe-zoom-${z}x`}
                      onClick={() => setLoupeZoomFactor(z)}
                      className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                        loupeZoomFactor === z
                          ? 'bg-[#D97757] text-[#141311] font-bold'
                          : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      {z}×
                    </button>
                  ))}
                  <div className="w-px h-3 bg-[#312F2B] mx-0.5" />
                  <button
                    type="button"
                    data-testid="standalone-image-loupe-pixel-toggle"
                    onClick={() => setIsLoupePixelated((prev) => !prev)}
                    title="Toggle between Smooth HD optical interpolation and Crisp Pixel grid inspection"
                    className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                      isLoupePixelated
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                        : 'text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    {isLoupePixelated ? 'Pixel' : 'HD'}
                  </button>
                </div>
              )}

              <button
                type="button"
                data-testid="standalone-image-contrast-btn"
                aria-pressed={isHighContrastStill}
                onClick={() => setIsHighContrastStill((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded text-[11px] sm:text-xs font-mono border transition-colors ${
                  isHighContrastStill
                    ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                    : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Contrast</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadStill}
                title="Download current forensic still image"
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded text-[11px] sm:text-xs font-mono bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-[#ECEAE4] transition-colors"
              >
                <Download className="w-3 h-3 text-[#D97757]" />
                <span className="hidden sm:inline">Save Still</span>
              </button>

              <button
                type="button"
                onClick={handleClearLoadedImage}
                data-testid="standalone-image-clear-btn"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-[#1A1917] hover:bg-rose-950/40 border border-[#312F2B] hover:border-rose-500/40 text-[#A6A29A] hover:text-rose-300 transition-colors cursor-pointer"
              >
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* Drag & Drop Image Canvas with Ambient Backglow, Optical Reticle HUD & Multi-Power Magnifier Loupe */}
          <div
            ref={dropZoneRef}
            data-testid="standalone-image-drop-zone"
            onDragEnter={(e) => {
              e.preventDefault();
              dragDepthRef.current += 1;
              setIsDraggingImage(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isDraggingImage) setIsDraggingImage(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
              if (dragDepthRef.current === 0) setIsDraggingImage(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              dragDepthRef.current = 0;
              setIsDraggingImage(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleImageFileSelected(file);
            }}
            onWheel={(e) => {
              if (!isLoupeActive) return;
              e.preventDefault();
              const levels: Array<2.5 | 4 | 6 | 8> = [2.5, 4, 6, 8];
              setLoupeZoomFactor((prev) => {
                const idx = levels.indexOf(prev);
                if (e.deltaY < 0) {
                  return levels[Math.min(levels.length - 1, idx + 1)];
                }
                return levels[Math.max(0, idx - 1)];
              });
            }}
            onMouseMove={(e) => {
              if (!isLoupeActive) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width > 0 && rect.height > 0) {
                setLoupePointer({
                  normX: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
                  normY: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
                  viewportWidth: rect.width,
                  viewportHeight: rect.height,
                });
              }
            }}
            className={`relative bg-[#0E0D0C] aspect-video max-h-[380px] w-full flex items-center justify-center overflow-hidden group select-none ${
              isLoupeActive ? 'cursor-none touch-none' : ''
            }`}
          >
            {/* Ambient Color-Matched Blurred Backdrop so non-16:9 or letterboxed stills have darkroom depth */}
            <img
              src={loadedImage.dataUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-35 pointer-events-none select-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/65 pointer-events-none"
            />

            {/* Primary Forensic Still Image */}
            <img
              ref={previewImgRef}
              src={loadedImage.dataUrl}
              alt={`Forensic still ${loadedImage.filename}`}
              data-testid="standalone-image-preview"
              referrerPolicy="no-referrer"
              style={{ filter: getHighContrastVideoFilter(isHighContrastStill) }}
              className="relative z-10 w-full h-full object-contain select-none shadow-[0_12px_40px_rgba(0,0,0,0.85)]"
            />

            {/* Photo Crop Frame & Rule-of-Thirds Grid Reticle HUD with Top-Left Aspect Ratio Badge */}
            {showOpticalReticleGrid && (
              <div
                data-testid="standalone-image-optical-reticle-hud"
                className="absolute inset-0 z-20 pointer-events-none"
              >
                <div
                  data-testid="standalone-image-photo-lens-grid"
                  className="absolute inset-2.5 sm:inset-3 border border-white/75"
                >
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/75 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/75 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/75 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/75 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />

                  <div className="absolute -top-[2px] -left-[2px] w-4 h-4 sm:w-5 sm:h-5 border-t-[3px] border-l-[3px] border-white rounded-tl-[1px]" />
                  <div className="absolute -top-[2px] -right-[2px] w-4 h-4 sm:w-5 sm:h-5 border-t-[3px] border-r-[3px] border-white rounded-tr-[1px]" />
                  <div className="absolute -bottom-[2px] -left-[2px] w-4 h-4 sm:w-5 sm:h-5 border-b-[3px] border-l-[3px] border-white rounded-bl-[1px]" />
                  <div className="absolute -bottom-[2px] -right-[2px] w-4 h-4 sm:w-5 sm:h-5 border-b-[3px] border-r-[3px] border-white rounded-br-[1px]" />

                  <div className="absolute -top-[2px] left-1/2 -translate-x-1/2 w-6 sm:w-8 h-[3px] bg-white rounded-full" />
                  <div className="absolute -bottom-[2px] left-1/2 -translate-x-1/2 w-6 sm:w-8 h-[3px] bg-white rounded-full" />
                  <div className="absolute -left-[2px] top-1/2 -translate-y-1/2 h-6 sm:h-8 w-[3px] bg-white rounded-full" />
                  <div className="absolute -right-[2px] top-1/2 -translate-y-1/2 h-6 sm:h-8 w-[3px] bg-white rounded-full" />
                </div>

                <div className="absolute top-4 left-4 sm:top-5 sm:left-5">
                  <div
                    data-testid="reticle-hud-aspect-ratio-badge"
                    className="px-2 py-0.5 rounded bg-[#141311]/85 backdrop-blur-xs border border-white/30 text-[10px] font-mono text-[#ECEAE4] inline-flex items-center gap-1.5 shadow-md"
                  >
                    <span className="text-white font-semibold">
                      {loadedImage.isCropped ? `${loadedImage.activeRatio} CROP` : aspectLabel}
                    </span>
                    <span aria-hidden="true" className="text-[#6E6A63]">·</span>
                    <span className="text-[#A6A29A]">{loadedImage.width}×{loadedImage.height}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Floating Optical Loupe on Standalone Image */}
            {isLoupeActive && (
              <div
                data-testid="standalone-image-magnifying-glass"
                style={{
                  left: `${loupeTransform.lensLeftPx}px`,
                  top: `${loupeTransform.lensTopPx}px`,
                  width: `${loupeTransform.lensSizePx}px`,
                  height: `${loupeTransform.lensSizePx}px`,
                  filter: getHighContrastVideoFilter(isHighContrastStill),
                  backgroundImage: `url(${loadedImage.dataUrl})`,
                  backgroundSize: `${loupeTransform.bgSizePercent}%`,
                  backgroundPosition: `${loupeTransform.bgPosXPercent}% ${loupeTransform.bgPosYPercent}%`,
                  backgroundRepeat: 'no-repeat',
                }}
                className="absolute z-30 pointer-events-none rounded-full border-2 border-[#D97757] bg-[#141311] shadow-[0_0_0_3px_rgba(20,19,17,0.88),0_14px_34px_rgba(0,0,0,0.9)] overflow-hidden"
              >
                <canvas
                  ref={loupeCanvasRef}
                  width={loupeTransform.lensSizePx}
                  height={loupeTransform.lensSizePx}
                  data-testid="standalone-image-loupe-canvas"
                  className="w-full h-full block"
                />
                <div className="absolute inset-1.5 rounded-full border border-[#D97757]/25 pointer-events-none" />
                <div className="absolute bottom-1.5 sm:bottom-2 inset-x-0 flex justify-center pointer-events-none">
                  <span
                    data-testid="standalone-image-loupe-readout"
                    className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 rounded-full bg-[#141311]/92 border border-[#D97757]/60 text-[8px] sm:text-[9px] font-mono text-[#ECEAE4] font-semibold shadow-md"
                  >
                    <span className="text-[#D97757] font-bold">{loupeZoomFactor}×</span>
                    <span className="hidden sm:inline text-[#A6A29A]">
                      {loupeSampledCoords.x},{loupeSampledCoords.y}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: loupeSampledHex }}
                    />
                    <span>{loupeSampledHex}</span>
                  </span>
                </div>
              </div>
            )}

            {/* Drag-over visual drop target */}
            <AnimatePresence>
              {isDraggingImage && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-30 bg-[#141311]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-2 pointer-events-none"
                >
                  <Upload className="w-6 h-6 text-[#D97757]" />
                  <p className="text-sm font-serif-editorial font-semibold text-[#ECEAE4]">
                    Drop image for instant forensic trace
                  </p>
                  <p className="text-xs font-mono text-[#A6A29A]">
                    Supports JPEG, PNG, WebP, GIF &amp; AVIF
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom Ingestion & Symmetrical Aspect-Ratio Crop Deck */}
          <div className="px-3.5 sm:px-5 py-3.5 border-t border-[#312F2B] bg-[#1A1917] space-y-3">
            {/* Symmetrical Centered Aspect-Ratio Lens Framing Bar */}
            <div className="flex flex-col items-center justify-center gap-1.5 pb-2.5 border-b border-[#2A2824]">
              <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                <Crop className="w-3 h-3 text-[#D97757]" />
                <span>Optical Aspect Ratio Crop</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 w-full max-w-md">
                {(['original', '16:9', '4:3', '1:1', '9:16'] as BatchCropAspectRatio[]).map((ratio) => {
                  const active = loadedImage.activeRatio === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      data-testid={`standalone-image-crop-${ratio.replace(':', '-')}`}
                      onClick={() => handleApplyAspectCrop(ratio)}
                      className={`py-1.5 px-1.5 rounded text-[11px] font-mono border text-center transition-colors ${
                        active
                          ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                          : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                      }`}
                    >
                      {ratio === 'original' ? 'Original' : ratio}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Image Upload / Paste / URL Controls */}
            <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <label
                  htmlFor="standalone-image-upload-input"
                  data-testid="standalone-image-upload-label"
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Image (.jpg, .png, .webp)</span>
                </label>

                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  data-testid="standalone-image-paste-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>Paste Clipboard</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsUrlInputOpen((prev) => !prev)}
                  data-testid="standalone-image-url-toggle-btn"
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    isUrlInputOpen
                      ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4]'
                      : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>Image URL</span>
                </button>
              </div>
            </div>

            {/* Direct Image URL Input Bar */}
            {isUrlInputOpen && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                <input
                  type="url"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  placeholder="Paste direct image URL or data:image/... URI"
                  data-testid="standalone-image-url-input"
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#141311] border border-[#312F2B] focus:border-[#D97757] rounded-md text-[#ECEAE4] focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="standalone-image-url-load-btn"
                  onClick={() => {
                    if (!imageUrlInput.trim()) return;
                    const slug =
                      imageUrlInput.split('/').pop()?.split('?')[0] || 'remote_image.jpg';
                    void ingestImageSource(imageUrlInput.trim(), slug);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
                >
                  Load Image URL
                </button>
              </div>
            )}

            <div className="pt-2 border-t border-[#2A2824] flex items-center justify-end text-[10px] font-mono text-[#6E6A63]">
              <span>Isolated from Reverse Video Search</span>
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Image Summary & 1-Click Search */}
        <div className="lg:col-span-5 flex flex-col justify-between divide-y divide-[#312F2B]">
          <div className="p-3.5 sm:p-5 space-y-3 bg-[#1A1917]/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#ECEAE4]">
                Loaded Image Summary
              </span>
              <span className="text-[11px] font-mono text-[#D97757]">
                {loadedImage.isCropped ? `${loadedImage.activeRatio} CROP` : 'FULL IMAGE'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded bg-[#141311] border border-[#2A2824]">
                <span className="block text-[10px] font-mono text-[#A6A29A]">DIMENSIONS</span>
                <span className="text-xs font-mono font-semibold text-[#ECEAE4]">
                  {loadedImage.width}×{loadedImage.height}
                </span>
              </div>
              <div className="p-2 rounded bg-[#141311] border border-[#2A2824]">
                <span className="block text-[10px] font-mono text-[#A6A29A]">ASPECT RATIO</span>
                <span className="text-xs font-mono font-semibold text-[#D97757]">
                  {aspectLabel}
                </span>
              </div>
              <div className="p-2 rounded bg-[#141311] border border-[#2A2824]">
                <span className="block text-[10px] font-mono text-[#A6A29A]">FILE SIZE</span>
                <span className="text-xs font-mono font-semibold text-emerald-400">
                  {kbSize} KB
                </span>
              </div>
            </div>
          </div>

          {/* What Image Search Finds & External Lookup (or DevTools Engine Checkboxes when unlocked) */}
          <div className="p-3.5 sm:p-5 flex-1 space-y-3">
            <span className="text-xs font-semibold text-[#ECEAE4] block">
              {showDevToolsMode ? 'Reverse Image Search Engines (DevTools)' : 'What This Search Finds'}
            </span>

            {showDevToolsMode ? (
              <div className="divide-y divide-[#312F2B] border-t border-b border-[#312F2B]">
                <label className="py-2.5 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableImageGemini}
                    onChange={(e) => setEnableImageGemini(e.target.checked)}
                    className="mt-0.5 accent-[#D97757] rounded-xs"
                  />
                  <div className="space-y-0.5 text-xs">
                    <span className="font-semibold text-[#ECEAE4] block">
                      Engine A — Gemini Multimodal Image Detective
                    </span>
                    <p className="text-[#A6A29A] leading-relaxed">
                      Identifies subject, creator, OCR text &amp; logos, and Google Search Grounded links.
                    </p>
                  </div>
                </label>

                <label className="py-2.5 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableImageLens}
                    onChange={(e) => setEnableImageLens(e.target.checked)}
                    className="mt-0.5 accent-[#D97757] rounded-xs"
                  />
                  <div className="space-y-0.5 text-xs">
                    <span className="font-semibold text-[#ECEAE4] block">
                      Engine B — Google Lens Visual Match (SerpApi)
                    </span>
                    <p className="text-[#A6A29A] leading-relaxed">
                      Finds exact and partial visual web appearances across YouTube, Reddit, and social media.
                    </p>
                  </div>
                </label>
              </div>
            ) : (
              <p className="text-xs text-[#A6A29A] leading-relaxed">
                Automatically identifies the subject, title, creator, on-image text or logos, and finds matching appearances across YouTube, Reddit, social media, and news sites.
              </p>
            )}

            {/* Graceful Rate-Limit Cooldown Banner */}
            {isGeminiCooldownFallback && (
              <div
                role="status"
                data-testid="gemini-cooldown-banner"
                className="mt-2 p-3 rounded-md bg-amber-500/10 border border-amber-400/50 flex items-start gap-2 text-xs shadow-[0_0_16px_rgba(245,158,11,0.12)]"
              >
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <p className="text-amber-100 leading-relaxed font-medium">
                  {FRAMETRACE_RATE_LIMIT_MESSAGE}
                </p>
              </div>
            )}

            {/* External 1-Click Reverse Image Search Links */}
            <div className="pt-2 space-y-1.5">
              <span
                className={`text-[11px] font-mono block transition-colors ${
                  isGeminiCooldownFallback ? 'text-amber-300 font-semibold' : 'text-[#A6A29A]'
                }`}
              >
                EXTERNAL REVERSE IMAGE LOOKUP
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { name: 'Google Lens', url: 'https://lens.google.com/', isPivotFallback: true },
                  { name: 'Yandex Images', url: 'https://yandex.com/images/', isPivotFallback: true },
                  { name: 'TinEye', url: 'https://tineye.com/', isPivotFallback: true },
                  { name: 'Bing Visual', url: 'https://www.bing.com/visualsearch', isPivotFallback: false },
                ].map((ext) => {
                  const highlighted = isGeminiCooldownFallback && ext.isPivotFallback;
                  return (
                    <a
                      key={ext.name}
                      href={ext.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded transition-all whitespace-nowrap ${
                        highlighted
                          ? 'font-semibold text-amber-100 hover:text-white bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400 shadow-[0_0_14px_rgba(245,158,11,0.28)] ring-1 ring-amber-400/40'
                          : 'font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B]'
                      }`}
                    >
                      <span>{ext.name}</span>
                      <ExternalLink
                        className={`w-3 h-3 ${highlighted ? 'text-amber-300' : 'text-[#A6A29A]'}`}
                      />
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Run Standalone Reverse Image Search Button */}
          <div className="p-3.5 sm:p-5 bg-[#1A1917] space-y-2.5">
            <button
              type="button"
              data-testid="run-standalone-image-search-btn"
              disabled={isImageSearching}
              onClick={() => handleRunStandaloneImageSearch(false)}
              className="w-full py-2.5 px-4 rounded-md bg-[#D97757] hover:bg-[#E28769] disabled:opacity-40 text-xs font-semibold text-[#141311] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {isImageSearching ? (
                <>
                  <BrandLogoMark className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    Searching ({imageProgressPercent}% · ~{imageRemainingSeconds}s left)
                  </span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Find Image Source ({loadedImage.isCropped ? `${loadedImage.activeRatio} Crop` : 'Full Image'})
                  </span>
                </>
              )}
            </button>

            {rateLimitRetryMessage && (
              <p
                role="status"
                data-testid="rate-limit-retry-countdown"
                className="text-[11px] font-mono text-amber-300/95 text-center animate-pulse"
              >
                {rateLimitRetryMessage}
              </p>
            )}

            {isImageSearching && (() => {
              const imgStepInfo = computeSearchProgressStepInfo({
                progressPercent: imageProgressPercent,
                searchStepText: imageSearchStep,
                isImageSearch: true,
              });
              return (
                <div
                  data-testid="standalone-image-search-progress"
                  className="p-3.5 rounded-xl bg-[#141311] border border-[#383530] space-y-2.5 transition-all duration-300"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="relative flex h-2.5 w-2.5 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D97757] opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D97757]" />
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-[#24221F] border border-[#D97757]/50 text-[10px] font-mono font-semibold text-[#D97757] search-step-badge-pulse">
                            {imgStepInfo.stepBadgeText}
                          </span>
                          <span className="text-xs font-semibold text-[#ECEAE4] truncate">
                            {imgStepInfo.stepTitle}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-[#A6A29A] truncate">
                          {imgStepInfo.detailMessage}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[#D97757] font-semibold tabular-nums shrink-0 animate-pulse">
                      {imageProgressPercent}% · ~{imageRemainingSeconds}s
                    </span>
                  </div>

                  {/* Smooth Continuous Overall Search Progress Bar */}
                  <div className="h-2 w-full rounded-full bg-[#24221F] overflow-hidden border border-[#312F2B]">
                    <div
                      data-testid="standalone-image-overall-progress-fill"
                      style={{
                        width: `${Math.max(4, Math.min(100, imageProgressPercent))}%`,
                      }}
                      className="h-full rounded-full bg-gradient-to-r from-[#D97757] via-[#E5A93C] to-[#6B9E78] search-progress-bar-fill"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
                    {imgStepInfo.steps.map((st) => {
                      const isDone = st.status === 'completed';
                      const isCurrent = st.status === 'active';
                      const stageWidthPct =
                        typeof st.fillPercent === 'number'
                          ? st.fillPercent
                          : isDone
                            ? 100
                            : isCurrent
                              ? 66
                              : 0;
                      return (
                        <div key={st.stepNumber} className="space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-[#24221F] overflow-hidden">
                            <div
                              style={{
                                width: `${stageWidthPct}%`,
                              }}
                              className={`h-full rounded-full search-step-bar-fill ${
                                isDone
                                  ? 'bg-[#6B9E78] search-step-bar-fill-done'
                                  : isCurrent
                                    ? 'bg-gradient-to-r from-[#D97757] to-[#E5A93C] search-step-bar-fill-active'
                                    : 'bg-transparent'
                              }`}
                            />
                          </div>
                          <div
                            className={`flex items-center justify-between text-[10px] font-mono truncate transition-colors duration-300 ${
                              isCurrent
                                ? 'text-[#ECEAE4] font-semibold'
                                : isDone
                                  ? 'text-[#6B9E78]'
                                  : 'text-[#6E6A63]'
                            }`}
                          >
                            <span className="truncate flex items-center gap-1">
                              {isCurrent && (
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#D97757] animate-pulse shrink-0" />
                              )}
                              <span>0{st.stepNumber} {st.shortLabel}</span>
                            </span>
                            {isDone && <Check className="w-2.5 h-2.5 text-[#6B9E78] shrink-0" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
      </>
      )}

      {/* Error Alerts if any */}
      {imageGeminiError && (
        <div className="p-4 bg-[#1A1917] border-b border-[#312F2B] space-y-2">
          <div
            role="alert"
            className="p-3.5 rounded-md bg-rose-950/30 border border-rose-500/40 flex items-start gap-2.5 text-xs"
          >
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-rose-200">Image Search Notice</p>
              <p className="text-rose-300/90">
                {sanitizeFrameTraceErrorMessage(imageGeminiError)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Standalone Image Forensic Findings & Visual Matches Grid (hidden completely when loadedImage === null) */}
      {loadedImage && imageGeminiReport && (
        <div
          data-testid="standalone-image-report-card"
          className="divide-y divide-[#312F2B]"
        >
          {/* Attribution Header & Executive Summary */}
          <div className="p-3.5 sm:p-6 bg-[#1A1917]/40 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#A6A29A]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[#D97757] font-semibold">
                  ORIGINAL IMAGE &amp; POST PROVENANCE DOSSIER
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Confidence:{' '}
                  <strong className="text-emerald-400">
                    {imageGeminiReport.confidenceLevel}
                  </strong>
                </span>
                {imageGeminiReport.onImageText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      data-testid="image-origin-ocr-caption-badge"
                      className="px-2 py-0.5 rounded bg-[#252422] border border-[#D97757]/50 text-[#F4D078]"
                    >
                      OCR Caption: &ldquo;{imageGeminiReport.onImageText}&rdquo;
                    </span>
                  </>
                )}
                {imageGeminiReport.filenameSlugQuery && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      data-testid="image-origin-slug-badge"
                      className="px-2 py-0.5 rounded bg-[#252422] border border-[#383632] text-[#E5A93C]"
                    >
                      Slug: &ldquo;{imageGeminiReport.filenameSlugQuery}&rdquo;
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const lensStatus =
                    imageGeminiReport.pixelLensStatus ||
                    imageGeminiReport.originAnalysis?.pixelLensStatus;
                  const serpTelemetry = imageGeminiReport.serpapiStatus;
                  const isPixelActive =
                    lensStatus !== undefined
                      ? lensStatus.active
                      : Boolean(
                          serpTelemetry?.called &&
                            (serpTelemetry.configured || serpTelemetry.serperConfigured)
                        );
                  const pixelHits =
                    lensStatus !== undefined
                      ? lensStatus.visualHitsCount
                      : (serpTelemetry?.lensMatchesCount || 0) +
                        (serpTelemetry?.yandexMatchesCount || 0);

                  return isPixelActive ? (
                    <span
                      data-testid="pixel-lens-status-badge"
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 text-[11px] font-mono font-semibold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>
                        Pixel Lens: Active ({pixelHits} visual {pixelHits === 1 ? 'hit' : 'hits'})
                      </span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      data-testid="pixel-lens-status-badge"
                      title="Open Studio Settings to add a Serper or SerpApi key for exact Google Lens pixel matching"
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#252422] hover:bg-[#2F2D29] border border-[#E5A93C]/45 text-[#E5A93C] hover:text-[#F4D078] text-[11px] font-mono transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3 text-[#D97757] shrink-0" />
                      <span>
                        Pixel Lens: Off (Add Serper/SerpApi key in Studio Settings for exact pixel ID)
                      </span>
                    </button>
                  );
                })()}
                {imageGeminiReport.detectedCreatorHandle &&
                  imageGeminiReport.detectedCreatorHandle !== 'Unidentified Poster' && (
                    <span
                      data-testid="image-origin-creator-handle-badge"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#D97757]/15 border border-[#D97757]/40 text-[#ECEAE4] font-semibold"
                    >
                      <AtSign className="w-3 h-3 text-[#D97757]" />
                      <span>{imageGeminiReport.detectedCreatorHandle}</span>
                    </span>
                  )}
                <button
                  type="button"
                  onClick={() => void handleRunStandaloneImageSearch(true)}
                  disabled={isImageSearching}
                  data-testid="reverse-image-force-refresh-btn"
                  title="Bypass local dHash cache (forceRefresh: true, SerpApi no_cache=true) and overwrite with fresh build results"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#141311] hover:bg-[#252422] border border-[#312F2B] hover:border-[#D4A853]/60 text-[#ECEAE4] text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className={`w-3 h-3 text-[#D4A853] ${isImageSearching ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportImageDossierPdf}
                  data-testid="export-image-pdf-header-btn"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#252422] hover:bg-[#2F2D29] border border-[#E5A93C]/50 text-[#F4D078] text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                >
                  <span>📄 Export PDF</span>
                </button>
              </div>
            </div>

            {(() => {
              const verifiedPrimaryUrl =
                imageGeminiReport.primaryPostUrl ||
                imageGeminiReport.originAnalysis?.primaryPostUrl ||
                imageGeminiReport.earliestPostUrl ||
                imageGeminiReport.originAnalysis?.earliestPostUrl;
              const hasEligiblePrimaryPost = isEligibleVerifiedPrimaryPostUrl(verifiedPrimaryUrl);
              const attributedCreatorLabel =
                imageGeminiReport.attributedCreator ||
                imageGeminiReport.originAnalysis?.attributedCreator ||
                imageGeminiReport.detectedCreatorHandle ||
                (hasEligiblePrimaryPost
                  ? imageGeminiReport.likelyCreatorOrSource
                  : imageGeminiReport.likelyCreatorOrSource || 'Unidentified Poster') ||
                'Unidentified Poster';

              return (
                <div className="space-y-1">
                  <h3 className="text-lg sm:text-xl font-serif-editorial font-semibold text-[#ECEAE4]">
                    {imageGeminiReport.likelyTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A6A29A]">
                    <p>
                      Attributed Creator / Source:{' '}
                      <span
                        data-testid="image-origin-attributed-creator"
                        className="text-[#ECEAE4] font-medium"
                      >
                        {attributedCreatorLabel}
                      </span>
                    </p>
                    {hasEligiblePrimaryPost && verifiedPrimaryUrl && (
                      <a
                        href={verifiedPrimaryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="image-origin-earliest-post-link"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[#E5A93C] hover:text-[#ECEAE4] underline underline-offset-2"
                      >
                        <span>Earliest / Primary Post</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })()}

            <p className="text-sm text-[#ECEAE4]/95 leading-relaxed font-serif-editorial max-w-4xl">
              {imageGeminiReport.executiveSummary}
            </p>

            {/* Layer 3: Origin Platform & Environmental Background Forensics Bar */}
            {imageGeminiReport.originAnalysis && (
              <div
                data-testid="image-origin-analysis-bar"
                className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1"
              >
                <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#D97757]">
                    <Layers className="w-3.5 h-3.5" />
                    <span>Likely Original Platform &amp; Format</span>
                  </div>
                  <p className="text-xs font-medium text-[#ECEAE4]">
                    {imageGeminiReport.originAnalysis.likelyOriginalPlatform}
                  </p>
                </div>
                <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#D97757]">
                    <Eye className="w-3.5 h-3.5" />
                    <span>Room, Framing &amp; Background Details</span>
                  </div>
                  <p className="text-xs text-[#C7C4BC] leading-relaxed">
                    {imageGeminiReport.originAnalysis.roomAndBackgroundDetails}
                  </p>
                </div>
              </div>
            )}

            {imageGeminiReport.authenticityAssessment && (
              <div className="p-3 rounded bg-[#141311] border border-[#312F2B] flex items-start gap-2.5 text-xs">
                <Sparkles className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-[#ECEAE4]">
                    Image Authenticity &amp; Provenance Assessment:{' '}
                  </span>
                  <span className="text-[#A6A29A]">
                    {imageGeminiReport.authenticityAssessment}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Layer 3: Subject Visual & Aesthetic Profile Card Grid (Rendered when 1+ people are detected) */}
          {Array.isArray(imageGeminiReport.subjectProfiles) &&
            imageGeminiReport.subjectProfiles.length > 0 && (
              <div
                data-testid="subject-visual-aesthetic-profile-section"
                className="p-3.5 sm:p-6 bg-[#171614] space-y-3.5 sm:space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#E5A93C]" />
                    <h4 className="text-xs sm:text-sm font-mono font-semibold text-[#ECEAE4] uppercase tracking-wider">
                      Subject Visual &amp; Aesthetic Profile ({imageGeminiReport.subjectProfiles.length})
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono text-[#A6A29A]">
                    Layer 3 Multimodal Anthropometric, Styling &amp; Composition Analysis
                  </span>
                </div>

                <div
                  className={`grid grid-cols-1 ${
                    imageGeminiReport.subjectProfiles.length > 1 ? 'xl:grid-cols-2' : ''
                  } gap-4`}
                >
                  {imageGeminiReport.subjectProfiles.map((subj, sIdx) => {
                    const overallNum = Number(subj.aestheticScore || 8.6);
                    const formattedScore = overallNum.toFixed(1);
                    const stylingNum = Number(subj.stylingScore || overallNum);
                    const lightingNum = Number(
                      subj.lightingAndCompositionScore || Math.max(7.5, overallNum - 0.1)
                    );
                    const clarityNum = Number(
                      subj.imageClarityScore || Math.max(7.2, overallNum - 0.2)
                    );
                    const genderAndArchetype = subj.aestheticArchetype
                      ? `${subj.genderPresentation} · ${subj.aestheticArchetype}`
                      : subj.genderPresentation;
                    const attireDetail =
                      subj.attireAndAccessories || subj.attireAndCosplayIdentity;
                    const envDetail =
                      subj.environmentAndProps ||
                      imageGeminiReport.originAnalysis?.roomAndBackgroundDetails;

                    const subScores = [
                      {
                        key: 'styling',
                        label: 'Styling & Outfit Cohesion',
                        score: stylingNum,
                      },
                      {
                        key: 'lighting',
                        label: 'Lighting & Composition',
                        score: lightingNum,
                      },
                      {
                        key: 'clarity',
                        label: 'Image Clarity & Optics',
                        score: clarityNum,
                      },
                    ];

                    return (
                      <div
                        key={`${subj.subjectLabel}_${sIdx}`}
                        data-testid={`subject-profile-card-${sIdx}`}
                        className="rounded-lg bg-[#141311] border border-[#383530] overflow-hidden shadow-lg"
                      >
                        {/* Card Header with Subject Label & Gold Aesthetic Rating Badge */}
                        <div className="px-4 py-3 bg-[#1D1C19] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center text-[11px] font-mono font-bold text-[#D97757] shrink-0">
                              #{sIdx + 1}
                            </span>
                            <div className="min-w-0">
                              <h5 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4] truncate">
                                {subj.subjectLabel}
                              </h5>
                              {subj.aestheticArchetype && (
                                <p className="text-[11px] font-mono text-[#E5A93C] truncate">
                                  {subj.aestheticArchetype}
                                </p>
                              )}
                            </div>
                          </div>

                          <div
                            data-testid={`subject-aesthetic-score-badge-${sIdx}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gradient-to-r from-[#E5A93C]/20 via-[#D4A853]/25 to-[#E5A93C]/15 border border-[#E5A93C]/60 text-[#F4D078] text-xs font-mono font-semibold shadow-[0_0_14px_rgba(229,169,60,0.18)]"
                          >
                            <Award className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
                            <span>Aesthetic Rating: {formattedScore} / 10</span>
                          </div>
                        </div>

                        {/* 3 Sub-Score Forensic Rating Bars */}
                        <div
                          data-testid={`subject-subscores-bar-${sIdx}`}
                          className="px-4 py-3 bg-[#181715] border-b border-[#2C2A26] grid grid-cols-1 sm:grid-cols-3 gap-3"
                        >
                          {subScores.map((sub) => {
                            const pct = Math.max(10, Math.min(100, Math.round(sub.score * 10)));
                            return (
                              <div key={sub.key} className="space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-mono">
                                  <span className="text-[#A6A29A] uppercase tracking-wider">
                                    {sub.label}
                                  </span>
                                  <span className="text-[#F4D078] font-semibold">
                                    {sub.score.toFixed(1)} / 10
                                  </span>
                                </div>
                                <div className="w-full h-1.5 rounded-full bg-[#262421] overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#D97757] to-[#E5A93C]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Expanded Granular Visual, Anthropometric, Attire & Environment Grid */}
                        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                            <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                              Estimated Age Range
                            </span>
                            <p className="text-xs font-semibold text-[#ECEAE4]">
                              {subj.estimatedAgeRange}
                            </p>
                          </div>

                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                            <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                              Gender &amp; Aesthetic Archetype
                            </span>
                            <p className="text-xs font-semibold text-[#ECEAE4]">
                              {genderAndArchetype}
                            </p>
                          </div>

                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                                Height Estimate (ft/in &amp; cm)
                              </span>
                              {/partial[\s-]*frame|crop/i.test(subj.estimatedHeightAndBuild) && (
                                <span className="px-1.5 py-0.5 rounded bg-[#262421] border border-[#3A3731] text-[9px] font-mono text-[#E5A93C]">
                                  Partial-Frame Crop
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-medium text-[#ECEAE4]">
                              {subj.estimatedHeightAndBuild}
                            </p>
                          </div>

                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                            <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                              Weight &amp; Frame
                            </span>
                            <p className="text-xs font-medium text-[#ECEAE4]">
                              {subj.estimatedWeightAndFrame ||
                                'Approx. 115–130 lbs / 52–59 kg · Slender / Proportional Frame'}
                            </p>
                          </div>

                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                            <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                              Complexion &amp; Heritage Traits
                            </span>
                            <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                              {subj.complexionAndHeritageTraits}
                            </p>
                          </div>

                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                            <span className="block text-[10px] font-mono uppercase tracking-wider text-[#D97757]">
                              Eye Color &amp; Shape
                            </span>
                            <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                              {subj.eyeColorAndShape ||
                                'Almond / Proportional eye geometry · Natural iris tone'}
                            </p>
                          </div>

                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1 sm:col-span-2">
                            <span className="block text-[10px] font-mono uppercase tracking-wider text-[#D97757]">
                              Hair, Makeup, Piercings &amp; Facial Features
                            </span>
                            <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                              {subj.hairAndFacialFeatures}
                            </p>
                          </div>

                          {subj.figureAndSilhouette && (
                            <div className="p-2.5 rounded bg-[#1A1917] border border-[#D97757]/35 space-y-1 sm:col-span-2 lg:col-span-1">
                              <span className="block text-[10px] font-mono uppercase tracking-wider text-[#F4D078]">
                                Figure &amp; Silhouette
                              </span>
                              <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                                {subj.figureAndSilhouette}
                              </p>
                            </div>
                          )}

                          <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1 sm:col-span-2">
                            <span className="block text-[10px] font-mono uppercase tracking-wider text-[#E5A93C]">
                              Attire, Accessories, Footwear &amp; Phone / Case Breakdown
                            </span>
                            <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                              {attireDetail}
                            </p>
                          </div>

                          {envDetail && (
                            <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1 sm:col-span-2 lg:col-span-1">
                              <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                                Environment, Lighting &amp; Props
                              </span>
                              <p className="text-xs text-[#C7C4BC] leading-relaxed">
                                {envDetail}
                              </p>
                            </div>
                          )}
                        </div>

                        {subj.aestheticBreakdown && (
                          <div className="px-4 py-3 bg-[#191816] border-t border-[#2C2A26] flex items-start gap-2.5 text-xs text-[#ECEAE4]/90 leading-relaxed">
                            <Sparkles className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
                            <div>
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[#E5A93C] block mb-0.5">
                                Forensic &amp; Aesthetic Analysis
                              </span>
                              <p className="text-xs text-[#C7C4BC] leading-relaxed">
                                {subj.aestheticBreakdown}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          {/* 3-Column Evidence Breakdown: OCR Text, Visual Entities, Grounded Web Sources & Verified Visual/Web Matches */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#312F2B]">
            {/* Col 1: OCR & Visual Clues */}
            <div className="p-3.5 sm:p-5 space-y-3">
              <h4 className="text-xs font-mono font-medium text-[#A6A29A]">
                DETECTED WATERMARKS, OCR &amp; VISUAL CLUES
              </h4>
              {imageGeminiReport.visibleTextAndLogos.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] font-mono text-[#D97757] block">
                    On-Image Text / Watermarks:
                  </span>
                  <ul className="space-y-1 text-xs font-mono text-[#ECEAE4]">
                    {imageGeminiReport.visibleTextAndLogos.map((txt, idx) => (
                      <li key={idx}>{txt}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="space-y-1.5 text-xs text-[#ECEAE4] leading-relaxed">
                {imageGeminiReport.visualClues.peopleOrCharacters.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Subjects: </span>
                    {imageGeminiReport.visualClues.peopleOrCharacters.join(' · ')}
                  </p>
                )}
                {imageGeminiReport.visualClues.locationsOrSettings.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Environment: </span>
                    {imageGeminiReport.visualClues.locationsOrSettings.join(' · ')}
                  </p>
                )}
                {imageGeminiReport.visualClues.mediaOrGameElements.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Platform / Format: </span>
                    {imageGeminiReport.visualClues.mediaOrGameElements.join(' · ')}
                  </p>
                )}
              </div>
            </div>

            {/* Col 2: Grounded Web Sources & Search Queries */}
            <div className="p-3.5 sm:p-5 space-y-3">
              <h4 className="text-xs font-mono font-medium text-[#A6A29A]">
                VERIFIED WEB ORIGINS &amp; SLUG QUERIES
              </h4>
              {(() => {
                const verifiedGrounded = imageGeminiReport.groundedLinks.filter(
                  (l) => !isFakeGenericSearchUrl(l.uri)
                );
                return verifiedGrounded.length > 0 ? (
                  <div className="divide-y divide-[#312F2B]">
                    {verifiedGrounded.slice(0, 6).map((link, idx) => (
                      <a
                        key={idx}
                        href={link.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 group"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D97757] truncate transition-colors">
                            {link.title}
                          </p>
                          <p className="text-[11px] font-mono text-[#A6A29A] truncate">
                            {link.domain}
                          </p>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[#A6A29A] group-hover:text-[#D97757] shrink-0" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#6E6A63]">
                    No direct indexed web page links returned for this still. Use the 1-click slug &amp; visual queries below.
                  </p>
                );
              })()}

              {imageGeminiReport.searchQueriesSuggested.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <span className="text-[11px] font-mono text-[#A6A29A] block">
                    1-Click Verification Searches:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {imageGeminiReport.searchQueriesSuggested.map((q, idx) => (
                      <a
                        key={idx}
                        href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors"
                      >
                        <Search className="w-2.5 h-2.5 text-[#D97757] shrink-0" />
                        <span className="truncate max-w-[210px]">{q}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Col 3: Ranked Real Verified Visual & Web Matches for Still Image */}
            <div className="p-3.5 sm:p-5 space-y-3">
              {(() => {
                const verifiedMatches = imageLensMatches.filter(
                  (m) =>
                    m &&
                    m.url &&
                    !isFakeGenericSearchUrl(m.url) &&
                    evaluateSafeModeContent(
                      {
                        title: m.title,
                        url: m.url,
                        domain: m.domain,
                        thumbnail: m.thumbnail,
                      },
                      globalSafeMode
                    ).action !== 'hide'
                );
                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-mono font-medium text-[#A6A29A]">
                        VISUAL &amp; WEB MATCHES ({verifiedMatches.length})
                      </h4>
                    </div>
                    {verifiedMatches.length > 0 ? (
                      <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                        {verifiedMatches.slice(0, 24).map((rawMatch, idx) => {
                          const match = rawMatch as RankedStillLensMatch;
                          const thumbSrc = resolveLensMatchThumbnail(
                            match,
                            [
                              {
                                id: 'standalone_image',
                                formattedTime: 'Still Image',
                                dataUrl: loadedImage.dataUrl,
                              },
                            ],
                            idx
                          );
                          const handleBadge = extractSocialHandleBadge(match.url, match.title);
                          const isVisuallyIdentical =
                            Boolean(match.isVisuallyIdenticalMatch) ||
                            match.matchBadgeLabel === '★ Identical Visual Match' ||
                            match.matchRankTier === 1 ||
                            (match.matchClassification === 'Complete Match' &&
                              (match.similarityScore ?? 0) >= 94);
                          const isExactQuotedPost =
                            !isVisuallyIdentical &&
                            (Boolean(match.isExactQuotedSlugMatch) ||
                              match.matchBadgeLabel === 'Exact Quoted Post Match' ||
                              match.matchRankTier === 2);
                          const isSocialHighlight =
                            /reddit\.com|redd\.it|pinterest\.|tiktok\.com|instagram\.com|x\.com|twitter\.com|tumblr\.com|deviantart\.com|artstation\.com/i.test(
                              match.domain
                            );
                          const safeVerdict = evaluateSafeModeContent(
                            {
                              title: match.title,
                              url: match.url,
                              domain: match.domain,
                              thumbnail: thumbSrc,
                            },
                            globalSafeMode
                          );
                          const shouldBlurMatchThumb = safeVerdict.action === 'blur';
                          return (
                            <a
                              key={match.normalizedUrl || `${match.url}_${idx}`}
                              href={match.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`standalone-lens-match-card-${idx}`}
                              className={`flex items-center gap-3 p-2.5 rounded bg-[#141311] border transition-colors group ${
                                isVisuallyIdentical
                                  ? 'border-[#E5A93C]/70 hover:border-[#F4D078] shadow-[0_0_12px_rgba(229,169,60,0.12)]'
                                  : isExactQuotedPost || isSocialHighlight
                                  ? 'border-[#D97757]/45 hover:border-[#E5A93C]'
                                  : 'border-[#312F2B] hover:border-[#D97757]/60'
                              }`}
                            >
                              <div className="relative w-16 h-11 rounded-xs bg-[#1A1917] border border-[#312F2B] overflow-hidden shrink-0">
                                <img
                                  src={thumbSrc}
                                  alt={`Visual match preview for ${match.title}`}
                                  data-testid={`standalone-lens-match-thumbnail-${idx}`}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    const imgEl = e.currentTarget;
                                    if (imgEl.src !== loadedImage.dataUrl) {
                                      imgEl.src = loadedImage.dataUrl;
                                    }
                                  }}
                                  className={`w-full h-full object-cover transition-all duration-200 ${
                                    shouldBlurMatchThumb
                                      ? 'blur-md scale-110 brightness-75 group-hover:blur-none group-hover:brightness-100'
                                      : ''
                                  }`}
                                />
                                {shouldBlurMatchThumb && (
                                  <span className="absolute inset-0 flex items-center justify-center bg-[#141311]/70 text-[8px] font-mono text-emerald-300 group-hover:opacity-0 transition-opacity">
                                    🛡️ Blurred
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {isVisuallyIdentical && (
                                      <span
                                        data-testid={`identical-visual-match-badge-${idx}`}
                                        className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#E5A93C]/25 to-[#D4A853]/20 border border-[#E5A93C]/70 text-[#F4D078] text-[10px] font-semibold tracking-tight"
                                      >
                                        ★ Identical Visual Match
                                      </span>
                                    )}
                                    {isExactQuotedPost && (
                                      <span
                                        data-testid={`exact-quoted-post-badge-${idx}`}
                                        className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-semibold tracking-tight"
                                      >
                                        Exact Quoted Post Match
                                      </span>
                                    )}
                                    <span className="text-[#D97757] font-semibold">
                                      {match.similarityScore ?? 96}% · {match.platform}
                                    </span>
                                    {handleBadge && (
                                      <span className="px-1.5 py-0.2 rounded bg-[#E5A93C]/15 border border-[#E5A93C]/45 text-[#F4D078] text-[10px] font-semibold">
                                        {handleBadge}
                                      </span>
                                    )}
                                    {(match.cacheMeta || imageGeminiReport?.cacheMeta)?.cached && (
                                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold">
                                        Cached · {formatRelativeCacheAge((match.cacheMeta || imageGeminiReport?.cacheMeta)?.cachedAt)}
                                      </span>
                                    )}
                                    {(match.cacheMeta || imageGeminiReport?.cacheMeta)?.isLegacyBuild && (
                                      <span
                                        title={`Cached on older build v${(match.cacheMeta || imageGeminiReport?.cacheMeta)?.sourceBuildVersion}`}
                                        className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-semibold"
                                      >
                                        Older Build (v{(match.cacheMeta || imageGeminiReport?.cacheMeta)?.sourceBuildVersion})
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[#A6A29A] truncate">{match.domain}</span>
                                </div>
                                <p className="text-xs font-medium text-[#ECEAE4] group-hover:text-[#D97757] line-clamp-1 transition-colors">
                                  {match.title}
                                </p>
                              </div>
                            </a>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-3 rounded bg-[#141311] border border-[#2C2A26] text-xs text-[#A6A29A] space-y-1">
                        <p className="font-medium text-[#ECEAE4]">
                          No Direct Social / Web Post Indexed Yet
                        </p>
                        <p className="text-[11px] text-[#8E8A82] leading-relaxed">
                          Zero fake search placeholders generated. Use the 1-click verification queries or external reverse image lookup tools to inspect unindexed archives.
                        </p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>

          {/* Expanded Web Intelligence & Cross-Platform Footprint for Still Image */}
          {(() => {
            const cleanSubjectTitle =
              imageGeminiReport.likelyTitle
                .replace(/^Original Image & Post Provenance\s*[—–-]\s*/i, '')
                .trim() || imageGeminiReport.likelyTitle;
            const imageWebIntel = buildEnrichedWebIntelligence({
              ...imageGeminiReport,
              likelyTitle: cleanSubjectTitle,
            });
            return (
              <div
                data-testid="standalone-image-web-intelligence"
                className="p-3.5 sm:p-5 bg-[#1A1917]/35 space-y-3.5 sm:space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[#D97757]" />
                    <h4 className="text-xs font-mono font-semibold text-[#ECEAE4] uppercase">
                      Expanded Web Intelligence &amp; Online Footprint
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono text-[#A6A29A]">
                    Release Date · Credits · News &amp; Social Coverage · {imageWebIntel.crossPlatformFootprint.length} Web Platforms
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                      <Calendar className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>FIRST SEEN / RELEASE DATE</span>
                    </div>
                    <p className="text-xs font-medium text-[#ECEAE4]">
                      {imageWebIntel.firstSeenOrReleaseDate}
                    </p>
                  </div>
                  <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                      <Film className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>FORMAT &amp; GENRE</span>
                    </div>
                    <p className="text-xs font-medium text-[#ECEAE4]">
                      {imageWebIntel.mediaFormatAndGenre}
                    </p>
                  </div>
                  <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                      <Users className="w-3.5 h-3.5 text-[#D97757]" />
                      <span>CAST &amp; KEY CREDITS</span>
                    </div>
                    <p className="text-xs font-medium text-[#ECEAE4] line-clamp-2">
                      {imageWebIntel.castAndKeyCredits.join(' · ') ||
                        imageGeminiReport.likelyCreatorOrSource}
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-md bg-[#141311] border border-[#312F2B] space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A6A29A]">
                    <Newspaper className="w-3.5 h-3.5 text-[#D97757]" />
                    <span>WEB CIRCULATION &amp; PUBLIC RECEPTION</span>
                  </div>
                  <p className="text-xs text-[#ECEAE4]/90 leading-relaxed">
                    {imageWebIntel.publicReceptionOrViralContext}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {imageWebIntel.crossPlatformFootprint.map((fp, idx) => (
                    <a
                      key={`${fp.platform}_${idx}`}
                      href={fp.searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2.5 rounded-md bg-[#141311] hover:bg-[#24221F] border border-[#312F2B] hover:border-[#D97757]/60 transition-colors flex flex-col justify-between gap-1 group"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-[#ECEAE4] group-hover:text-[#D97757] truncate">
                          {fp.platform}
                        </span>
                        <ExternalLink className="w-3 h-3 text-[#A6A29A] group-hover:text-[#D97757] shrink-0" />
                      </div>
                      <span className="text-[10px] font-mono text-[#D97757] truncate">
                        {fp.matchCountEstimate}
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </section>
  );
};
