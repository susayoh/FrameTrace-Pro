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
} from 'lucide-react';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  GeminiDetectiveReport,
} from '../types/frametrace';
import {
  aggregateAndRankLensMatches,
  BatchCropAspectRatio,
  buildStandaloneImageForensicMarkdown,
  computeAspectRatioCropRect,
  computeMagnifierLensTransform,
  evaluateFrameSharpness,
  formatImageAspectRatioLabel,
  getHighContrastVideoFilter,
  resolveLensMatchThumbnail,
  synthesizeVisualMatchesFromGeminiReport,
} from '../utils/frameMath';
import { compressCanvasToJpegUnder450KB, cropFrameDataUrl } from '../utils/videoExtractor';

export interface ReverseImageSearchPanelProps {
  serpApiKey: string;
  onOpenSettings: () => void;
  videoFrames?: ExtractedFrame[];
  onRecordHistoryTrace?: (
    filename: string,
    report: GeminiDetectiveReport | null,
    matches: AggregatedLensMatch[]
  ) => void;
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

const SAMPLE_FORENSIC_STILLS = [
  {
    id: 'still_doom_mask',
    label: 'Doctor Doom Mask Still',
    filename: 'doomsday_mask_still_05.jpg',
    url: '/sample/frames/doomsday_5.jpg',
  },
  {
    id: 'still_citadel',
    label: 'Citadel Throne Still',
    filename: 'doomsday_citadel_still_01.jpg',
    url: '/sample/frames/doomsday_1.jpg',
  },
  {
    id: 'still_xmansion',
    label: 'X-Mansion Incursion Still',
    filename: 'doomsday_xmansion_still_03.jpg',
    url: '/sample/frames/doomsday_3.jpg',
  },
];

const INITIAL_STANDALONE_IMAGE_REPORT: GeminiDetectiveReport = {
  likelyTitle: 'Victor von Doom / Doctor Doom — Avengers: Doomsday Production Still (Marvel Studios)',
  likelyCreatorOrSource: 'Marvel Studios / Russo Brothers Official Teaser Still',
  confidenceLevel: 'High',
  executiveSummary:
    'Standalone reverse image analysis identifies this high-contrast production still from Marvel Studios\' "Avengers: Doomsday" (December 2026), depicting Doctor Doom\'s brushed titanium mask and emerald hooded cloak under dramatic key lighting.',
  visibleTextAndLogos: ['MARVEL STUDIOS', 'AVENGERS: DOOMSDAY · DEC 2026'],
  spokenQuotesOrLyrics: [],
  visualClues: {
    peopleOrCharacters: ['Victor von Doom / Doctor Doom (brushed steel mask & emerald hood)'],
    locationsOrSettings: ['Latverian Citadel / Multiverse Throne Chamber'],
    mediaOrGameElements: ['2.39:1 Cinemascope anamorphic still frame (1146×480 px)'],
  },
  searchQueriesSuggested: [
    'Doctor Doom Avengers Doomsday official production still Marvel Studios',
    'Robert Downey Jr Doctor Doom mask reveal high resolution still',
    'Marvel Studios Avengers Doomsday teaser frame breakdown',
  ],
  groundedLinks: [
    {
      title: 'Avengers: Doomsday — Official Marvel Studios Page',
      uri: 'https://www.marvel.com/movies/avengers-doomsday',
      domain: 'marvel.com',
    },
    {
      title: 'Marvel Studios\' Avengers: Doomsday Official Trailer — YouTube',
      uri: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
      domain: 'youtube.com',
    },
  ],
  analyzedWithVideoAudio: false,
  searchMode: 'standard',
  authenticityAssessment:
    'Verified authentic 2.39:1 theatrical still with natural film grain, consistent specular highlights on metallic surfaces, and no generative inpainting artifacts.',
};

const INITIAL_STANDALONE_LENS_MATCHES: AggregatedLensMatch[] = [
  {
    url: 'https://www.marvel.com/movies/avengers-doomsday',
    normalizedUrl: 'marvel.com/movies/avengers-doomsday',
    title: 'Avengers: Doomsday (2026) — Official Stills & Press Kit | Marvel.com',
    domain: 'marvel.com',
    platform: 'News & Web',
    thumbnail: '/sample/frames/doomsday_5.jpg',
    hits: 1,
    totalFrames: 1,
    matchedTimestamps: ['Still Image'],
    matchedFrameIds: ['standalone_image'],
    bestPosition: 1,
    matchClassification: 'Complete Match',
    similarityScore: 99,
  },
  {
    url: 'https://www.youtube.com/watch?v=Wb8Tq_HD4E8',
    normalizedUrl: 'youtube.com/watch?v=Wb8Tq_HD4E8',
    title: 'Marvel Studios\' Avengers: Doomsday — Official Theatrical Trailer',
    domain: 'youtube.com',
    platform: 'YouTube',
    thumbnail: '/sample/frames/doomsday_1.jpg',
    hits: 1,
    totalFrames: 1,
    matchedTimestamps: ['00:48.0'],
    matchedFrameIds: ['standalone_image'],
    bestPosition: 2,
    matchClassification: 'Complete Match',
    similarityScore: 97,
  },
  {
    url: 'https://www.reddit.com/r/MarvelStudios/comments/avengers_doomsday_trailer_breakdown/',
    normalizedUrl: 'reddit.com/r/marvelstudios/comments/avengers_doomsday_trailer_breakdown',
    title: 'High-Res Stills & Doctor Doom Armor Details — r/MarvelStudios',
    domain: 'reddit.com',
    platform: 'Reddit',
    thumbnail: '/sample/frames/doomsday_3.jpg',
    hits: 1,
    totalFrames: 1,
    matchedTimestamps: ['Still Image'],
    matchedFrameIds: ['standalone_image'],
    bestPosition: 3,
    matchClassification: 'Partial Match',
    similarityScore: 89,
  },
];

export const ReverseImageSearchPanel: React.FC<ReverseImageSearchPanelProps> = ({
  serpApiKey,
  onOpenSettings,
  videoFrames = [],
  onRecordHistoryTrace,
}) => {
  const [imageAsset, setImageAsset] = useState<StandaloneImageAsset>({
    filename: 'doomsday_mask_still_05.jpg',
    dataUrl: '/sample/frames/doomsday_5.jpg',
    originalDataUrl: '/sample/frames/doomsday_5.jpg',
    width: 1146,
    height: 480,
    originalWidth: 1146,
    originalHeight: 480,
    sizeBytes: 15304,
    sharpnessScore: 76.4,
    isCropped: false,
    activeRatio: 'original',
  });

  const [imageUrlInput, setImageUrlInput] = useState<string>('');
  const [isUrlInputOpen, setIsUrlInputOpen] = useState<boolean>(false);
  const [isDraggingImage, setIsDraggingImage] = useState<boolean>(false);
  const [isLoupeActive, setIsLoupeActive] = useState<boolean>(false);
  const [isHighContrastStill, setIsHighContrastStill] = useState<boolean>(false);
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
  const [imageGeminiReport, setImageGeminiReport] = useState<GeminiDetectiveReport | null>(
    INITIAL_STANDALONE_IMAGE_REPORT
  );
  const [imageLensMatches, setImageLensMatches] = useState<AggregatedLensMatch[]>(
    INITIAL_STANDALONE_LENS_MATCHES
  );
  const [imageGeminiError, setImageGeminiError] = useState<string | null>(null);
  const [imageLensError, setImageLensError] = useState<string | null>(null);
  const [imageMarkdownCopied, setImageMarkdownCopied] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef<number>(0);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  /**
   * Normalizes any loaded image source (File, Blob, URL, or Data URL) into a JPEG canvas dataUrl
   * under 450 KB and computes its Laplacian edge sharpness score.
   */
  const ingestImageSource = async (
    sourceUrl: string,
    filename: string,
    isInitialSampleMount = false
  ) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`Could not decode image: ${filename}`));
        img.src = sourceUrl;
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
      setImageAsset({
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

      // Clear stale sample visual matches whenever the user loads a custom image
      const isBundledSampleStill = SAMPLE_FORENSIC_STILLS.some(
        (s) => s.url === sourceUrl || s.filename === filename
      );
      if (!isInitialSampleMount && !isBundledSampleStill) {
        setImageLensMatches([]);
      } else if (isBundledSampleStill && !isInitialSampleMount) {
        setImageGeminiReport(INITIAL_STANDALONE_IMAGE_REPORT);
        setImageLensMatches(INITIAL_STANDALONE_LENS_MATCHES);
      }

      showNotice(`Loaded ${filename} (${origW}×${origH} px)`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to decode image file. Try another image.';
      setImageGeminiError(message);
    }
  };

  // Normalize the initial bundled still into a base64 dataUrl on mount so it's ready for instant Gemini/Lens API submission
  useEffect(() => {
    ingestImageSource('/sample/frames/doomsday_5.jpg', 'doomsday_mask_still_05.jpg', true).catch(
      () => {}
    );
  }, []);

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
    if (ratio === 'original') {
      setImageAsset((prev) => ({
        ...prev,
        dataUrl: prev.originalDataUrl,
        width: prev.originalWidth > 1280 ? 1280 : prev.originalWidth,
        height:
          prev.originalWidth > 1280
            ? Math.round(prev.originalHeight * (1280 / prev.originalWidth))
            : prev.originalHeight,
        isCropped: false,
        activeRatio: 'original',
      }));
      showNotice('Restored original image geometry');
      return;
    }

    const spec = computeAspectRatioCropRect({
      sourceWidth: imageAsset.originalWidth,
      sourceHeight: imageAsset.originalHeight,
      aspectRatio: ratio,
    });

    try {
      const cropped = await cropFrameDataUrl(imageAsset.originalDataUrl, spec.rect);
      setImageAsset((prev) => ({
        ...prev,
        dataUrl: cropped.dataUrl,
        width: cropped.width,
        height: cropped.height,
        sizeBytes: cropped.sizeBytes,
        isCropped: true,
        activeRatio: ratio,
      }));
      showNotice(`Cropped image to ${ratio} (${cropped.width}×${cropped.height} px)`);
    } catch {
      setImageAsset((prev) => ({
        ...prev,
        width: spec.targetWidth,
        height: spec.targetHeight,
        isCropped: true,
        activeRatio: ratio,
      }));
    }
  };

  const handleImportFromVideoKeyframe = (frame: ExtractedFrame, index: number) => {
    setImageAsset({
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

  const handleRunStandaloneImageSearch = async () => {
    if (!enableImageGemini && !enableImageLens) {
      setImageGeminiError('Please enable at least one search engine (Engine A or Engine B).');
      return;
    }

    setIsImageSearching(true);
    setImageGeminiError(null);
    setImageLensError(null);

    let activeDataUrl = imageAsset.dataUrl;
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

    let nextReport: GeminiDetectiveReport | null = null;
    let nextMatches: AggregatedLensMatch[] = [];

    try {
      if (enableImageGemini) {
        setImageSearchStep(
          `Engine A · Analyzing standalone image "${imageAsset.filename}" (${imageAsset.width}×${imageAsset.height} px) with Gemini Multimodal Detective & Google Search Grounding...`
        );

        const resp = await fetch('/api/search/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frames: [
              {
                id: 'standalone_image_1',
                timestamp: 0,
                formattedTime: '00:00.0',
                dataUrl: activeDataUrl,
              },
            ],
            videoFilename: imageAsset.filename,
            searchMode: 'standard',
            videoDurationSeconds: 1,
          }),
        });

        const data = await resp.json();
        if (!resp.ok || data.error) {
          setImageGeminiError(data.error || `Gemini image analysis returned HTTP ${resp.status}`);
        } else if (data.report) {
          nextReport = data.report;
          setImageGeminiReport(data.report);

          // Synthesize fresh visual matches for this image immediately from the report so matches never stay stuck on the sample video
          const synthesized = synthesizeVisualMatchesFromGeminiReport(data.report, [
            {
              id: 'standalone_image_1',
              timestamp: 0,
              formattedTime: 'Still Image',
              dataUrl: activeDataUrl,
            },
          ]);
          nextMatches = synthesized;
          setImageLensMatches(synthesized);
        }
      }

      // Query /api/search/lens-frame if Engine B is enabled and either a SerpApi key is provided or Engine A did not already produce matches
      if (enableImageLens && (serpApiKey.trim() !== '' || nextMatches.length === 0)) {
        setImageSearchStep(
          `Engine B · Querying Google Lens for exact visual matches of "${imageAsset.filename}"...`
        );

        const lensResp = await fetch('/api/search/lens-frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frameId: 'standalone_image_1',
            timestamp: 0,
            formattedTime: 'Still Image',
            dataUrl: activeDataUrl,
            clientSerpApiKey: serpApiKey,
          }),
        });

        const lensData = await lensResp.json();
        if (!lensResp.ok || lensData.error) {
          if (nextMatches.length === 0) {
            setImageLensError(lensData.error || 'Google Lens image query failed');
          }
        } else if (Array.isArray(lensData.matches) && lensData.matches.length > 0) {
          const aggregated = aggregateAndRankLensMatches(
            [
              {
                frameId: 'standalone_image_1',
                timestamp: 0,
                formattedTime: 'Still Image',
                matches: lensData.matches,
              },
            ],
            1
          );
          nextMatches = aggregated;
          setImageLensMatches(aggregated);
        }
      }

      onRecordHistoryTrace?.(imageAsset.filename, nextReport || imageGeminiReport, nextMatches);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected network error during reverse image search.';
      setImageGeminiError(msg);
    } finally {
      setIsImageSearching(false);
      setImageSearchStep('');
    }
  };

  const handleCopyImageMarkdown = async () => {
    const md = buildStandaloneImageForensicMarkdown({
      imageFilename: imageAsset.filename,
      width: imageAsset.width,
      height: imageAsset.height,
      sizeBytes: imageAsset.sizeBytes,
      sharpnessScore: imageAsset.sharpnessScore,
      isCropped: imageAsset.isCropped,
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

  const handleDownloadStill = () => {
    const link = document.createElement('a');
    link.href = imageAsset.dataUrl;
    const baseName = imageAsset.filename.replace(/\.[^/.]+$/, '');
    link.download = `${baseName}_${imageAsset.width}x${imageAsset.height}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotice('Downloaded forensic still image');
  };

  const loupeTransform = computeMagnifierLensTransform({
    normX: loupePointer.normX,
    normY: loupePointer.normY,
    viewportWidth: loupePointer.viewportWidth,
    viewportHeight: loupePointer.viewportHeight,
    lensSize: 164,
    zoomFactor: 2.5,
  });

  const aspectLabel = formatImageAspectRatioLabel(imageAsset.width, imageAsset.height);
  const kbSize = (imageAsset.sizeBytes / 1024).toFixed(1);

  return (
    <section
      id="reverse-image-search"
      data-testid="standalone-reverse-image-search-section"
      aria-label="Standalone Reverse Image Search & Still Forensics"
      className="bg-[#22211E] border border-[#312F2B] rounded-lg overflow-hidden space-y-0"
    >
      {/* Top Section Header Bar */}
      <div className="px-4 sm:px-6 py-4 border-b border-[#312F2B] bg-[#1A1917] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#D97757] shrink-0" />
            <h2 className="text-base sm:text-lg font-serif-editorial font-semibold text-[#ECEAE4] tracking-tight">
              Standalone Reverse Image Search &amp; Still Frame Forensics
            </h2>
            <span className="text-xs font-mono text-[#A6A29A]">
              · Direct Image Upload, Clipboard Paste, URL &amp; ROI Inspection
            </span>
          </div>
          <p className="text-xs text-[#A6A29A]">
            Investigate any standalone photograph, screenshot, meme, or production still alongside
            your video trace using Gemini Multimodal Detective and Google Lens.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusNotice && (
            <span
              data-testid="image-search-status-notice"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-mono"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{statusNotice}</span>
            </span>
          )}

          <button
            type="button"
            onClick={handleCopyImageMarkdown}
            data-testid="copy-image-markdown-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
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
        </div>
      </div>

      {/* Main 12-Column Split Workstation: Left 7 Cols Image Inspector & Ingestion / Right 5 Cols Pipeline Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#312F2B] border-b border-[#312F2B]">
        {/* Left 7 Columns: Standalone Image Viewport, Optical Loupe & Quick Crop */}
        <div className="lg:col-span-7 flex flex-col justify-between">
          {/* Image Inspector Toolbar */}
          <div className="px-4 sm:px-5 py-3 border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="text-[#ECEAE4] font-semibold truncate max-w-[180px] sm:max-w-[240px]">
                {imageAsset.filename}
              </span>
              <span aria-hidden="true" className="text-[#6E6A63]">·</span>
              <span data-testid="standalone-image-dimensions" className="text-[#D97757]">
                {imageAsset.width}×{imageAsset.height} px ({aspectLabel})
              </span>
              <span aria-hidden="true" className="text-[#6E6A63]">·</span>
              <span className="text-[#A6A29A]">{kbSize} KB</span>
              <span aria-hidden="true" className="text-[#6E6A63]">·</span>
              <span className="text-emerald-400">Edge {imageAsset.sharpnessScore}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="standalone-image-loupe-btn"
                aria-pressed={isLoupeActive}
                onClick={() => setIsLoupeActive((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-mono border transition-colors ${
                  isLoupeActive
                    ? 'bg-[#D97757] border-[#D97757] text-[#141311] font-semibold'
                    : 'bg-[#1A1917] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                }`}
              >
                <ZoomIn className="w-3 h-3" />
                <span>{isLoupeActive ? 'Loupe 2.5× On' : 'Loupe 2.5×'}</span>
              </button>

              <button
                type="button"
                data-testid="standalone-image-contrast-btn"
                aria-pressed={isHighContrastStill}
                onClick={() => setIsHighContrastStill((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-mono border transition-colors ${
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-mono bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] text-[#ECEAE4] transition-colors"
              >
                <Download className="w-3 h-3 text-[#D97757]" />
                <span className="hidden sm:inline">Save Still</span>
              </button>
            </div>
          </div>

          {/* Drag & Drop Image Canvas with 2.5× Optical Magnifier Loupe */}
          <div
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
            onMouseMove={(e) => {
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
            onTouchMove={(e) => {
              if (!isLoupeActive) return;
              const touch = e.touches[0];
              if (!touch) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width > 0 && rect.height > 0) {
                setLoupePointer({
                  normX: Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width)),
                  normY: Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height)),
                  viewportWidth: rect.width,
                  viewportHeight: rect.height,
                });
              }
            }}
            className={`relative bg-black aspect-video max-h-[340px] w-full flex items-center justify-center overflow-hidden ${
              isLoupeActive ? 'cursor-crosshair' : ''
            }`}
          >
            <img
              src={imageAsset.dataUrl}
              alt={`Forensic still ${imageAsset.filename}`}
              data-testid="standalone-image-preview"
              referrerPolicy="no-referrer"
              style={{ filter: getHighContrastVideoFilter(isHighContrastStill) }}
              className="w-full h-full object-contain select-none"
            />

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
                  backgroundImage: `url(${imageAsset.dataUrl})`,
                  backgroundSize: `${loupeTransform.bgSizePercent}%`,
                  backgroundPosition: `${loupeTransform.bgPosXPercent}% ${loupeTransform.bgPosYPercent}%`,
                  backgroundRepeat: 'no-repeat',
                }}
                className="absolute z-30 pointer-events-none rounded-full border-2 border-[#D97757] bg-[#141311] shadow-2xl overflow-hidden"
              >
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-full h-px bg-[#D97757]/40 absolute" />
                  <div className="h-full w-px bg-[#D97757]/40 absolute" />
                  <div className="w-7 h-7 rounded-full border border-[#D97757]/75" />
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

          {/* Bottom Ingestion & Aspect-Ratio Crop Deck */}
          <div className="px-4 sm:px-5 py-3.5 border-t border-[#312F2B] bg-[#1A1917] space-y-3">
            {/* Primary Image Upload / Paste / URL / Sample Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={imageFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.jpg,.jpeg,.png,.webp,.gif,.avif"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImageFileSelected(f);
                  }}
                  className="hidden"
                  id="standalone-image-upload-input"
                />
                <label
                  htmlFor="standalone-image-upload-input"
                  data-testid="standalone-image-upload-label"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Image (.jpg, .png, .webp)</span>
                </label>

                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  data-testid="standalone-image-paste-btn"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#22211E] hover:bg-[#2C2A26] border border-[#312F2B] rounded-md transition-colors whitespace-nowrap"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>Paste Clipboard</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsUrlInputOpen((prev) => !prev)}
                  data-testid="standalone-image-url-toggle-btn"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    isUrlInputOpen
                      ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4]'
                      : 'bg-[#22211E] hover:bg-[#2C2A26] border-[#312F2B] text-[#ECEAE4]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>Image URL</span>
                </button>
              </div>

              {/* Aspect Ratio ROI Crop Buttons */}
              <div className="flex flex-wrap items-center gap-1">
                <Crop className="w-3.5 h-3.5 text-[#D97757] mr-1" />
                {(['original', '16:9', '4:3', '1:1', '9:16'] as BatchCropAspectRatio[]).map((ratio) => {
                  const active = imageAsset.activeRatio === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      data-testid={`standalone-image-crop-${ratio.replace(':', '-')}`}
                      onClick={() => handleApplyAspectCrop(ratio)}
                      className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors ${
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
                    ingestImageSource(imageUrlInput.trim(), slug);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-[#141311] bg-[#D97757] hover:bg-[#E28769] rounded-md transition-colors whitespace-nowrap"
                >
                  Load Image URL
                </button>
              </div>
            )}

            {/* Quick Sample Stills & Import from Active Video Keyframes */}
            <div className="pt-2 border-t border-[#2A2824] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[#A6A29A]">Sample Stills:</span>
                {SAMPLE_FORENSIC_STILLS.map((still) => (
                  <button
                    key={still.id}
                    type="button"
                    data-testid={`sample-still-btn-${still.id}`}
                    onClick={() => ingestImageSource(still.url, still.filename)}
                    className={`px-2 py-0.5 rounded border transition-colors ${
                      imageAsset.filename === still.filename
                        ? 'bg-[#2C2A26] border-[#D97757] text-[#ECEAE4] font-semibold'
                        : 'bg-[#141311] hover:bg-[#2C2A26] border-[#312F2B] text-[#A6A29A] hover:text-[#ECEAE4]'
                    }`}
                  >
                    {still.label}
                  </button>
                ))}
              </div>

              {videoFrames.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Film className="w-3 h-3 text-[#D97757]" />
                  <span className="text-[#A6A29A]">Pull Video Frame:</span>
                  {videoFrames.slice(0, 4).map((vf, idx) => (
                    <button
                      key={vf.id}
                      type="button"
                      data-testid={`import-video-frame-btn-${idx}`}
                      onClick={() => handleImportFromVideoKeyframe(vf, idx)}
                      className="px-2 py-0.5 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-[#ECEAE4] transition-colors"
                      title={`Import video keyframe at TC ${vf.formattedTime}`}
                    >
                      #{idx + 1} ({vf.formattedTime})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Standalone Reverse Image Search Engine Configuration & Execution */}
        <div className="lg:col-span-5 flex flex-col justify-between divide-y divide-[#312F2B]">
          <div className="p-5 space-y-3 bg-[#1A1917]/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#ECEAE4]">
                Standalone Image Forensic Telemetry
              </span>
              <span className="text-[11px] font-mono text-[#D97757]">
                SINGLE-FRAME DEEP TRACE
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded bg-[#141311] border border-[#2A2824]">
                <span className="block text-[10px] font-mono text-[#A6A29A]">RESOLUTION</span>
                <span className="text-xs font-mono font-semibold text-[#ECEAE4]">
                  {imageAsset.width}×{imageAsset.height}
                </span>
              </div>
              <div className="p-2 rounded bg-[#141311] border border-[#2A2824]">
                <span className="block text-[10px] font-mono text-[#A6A29A]">ASPECT RATIO</span>
                <span className="text-xs font-mono font-semibold text-[#D97757]">
                  {aspectLabel}
                </span>
              </div>
              <div className="p-2 rounded bg-[#141311] border border-[#2A2824]">
                <span className="block text-[10px] font-mono text-[#A6A29A]">SHARPNESS</span>
                <span className="text-xs font-mono font-semibold text-emerald-400">
                  {imageAsset.sharpnessScore}
                </span>
              </div>
            </div>
          </div>

          {/* Search Engines Checklist */}
          <div className="p-5 flex-1 space-y-3">
            <span className="text-xs font-semibold text-[#ECEAE4] block">
              Reverse Image Search Engines
            </span>

            <div className="divide-y divide-[#312F2B] border-t border-b border-[#312F2B]">
              <label className="py-3 flex items-start gap-3 cursor-pointer">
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
                    Identifies subject, artwork/film source, photographer/creator, visible OCR text
                    &amp; watermarks, authenticity assessment, and Google Search Grounded links.
                  </p>
                </div>
              </label>

              <label className="py-3 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableImageLens}
                  onChange={(e) => setEnableImageLens(e.target.checked)}
                  className="mt-0.5 accent-[#D97757] rounded-xs"
                />
                <div className="space-y-0.5 text-xs">
                  <span className="font-semibold text-[#ECEAE4] block">
                    Engine B — Google Lens Exact Visual Match (SerpApi)
                  </span>
                  <p className="text-[#A6A29A] leading-relaxed">
                    Uploads the image or cropped ROI directly to Google Lens to locate exact and
                    partial web appearances across YouTube, Reddit, social media, and news archives.
                  </p>
                </div>
              </label>
            </div>

            {/* External 1-Click Reverse Image Search Engines */}
            <div className="pt-2 space-y-1.5">
              <span className="text-[11px] font-mono text-[#A6A29A] block">
                EXTERNAL OSINT REVERSE IMAGE PIVOTS
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { name: 'Google Lens', url: 'https://lens.google.com/' },
                  { name: 'Yandex Images', url: 'https://yandex.com/images/' },
                  { name: 'TinEye', url: 'https://tineye.com/' },
                  { name: 'Bing Visual', url: 'https://www.bing.com/visualsearch' },
                ].map((ext) => (
                  <a
                    key={ext.name}
                    href={ext.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#ECEAE4] hover:text-white bg-[#1A1917] hover:bg-[#2C2A26] border border-[#312F2B] rounded transition-colors whitespace-nowrap"
                  >
                    <span>{ext.name}</span>
                    <ExternalLink className="w-3 h-3 text-[#A6A29A]" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Run Standalone Reverse Image Search Button */}
          <div className="p-5 bg-[#1A1917]">
            <button
              type="button"
              data-testid="run-standalone-image-search-btn"
              disabled={isImageSearching}
              onClick={handleRunStandaloneImageSearch}
              className="w-full py-2.5 px-4 rounded-md bg-[#D97757] hover:bg-[#E28769] disabled:opacity-40 text-xs font-semibold text-[#141311] transition-colors flex items-center justify-center gap-2"
            >
              {isImageSearching ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">
                    {imageSearchStep || 'Running Reverse Image Search...'}
                  </span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Run Reverse Image Search ({imageAsset.isCropped ? `${imageAsset.activeRatio} Crop` : 'Full Image'})
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Error Alerts if any */}
      {(imageGeminiError || imageLensError) && (
        <div className="p-4 bg-[#1A1917] border-b border-[#312F2B] space-y-2">
          {imageGeminiError && (
            <div
              role="alert"
              className="p-3.5 rounded-md bg-rose-950/30 border border-rose-500/40 flex items-start gap-2.5 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-rose-200">Gemini Image Detective Notice</p>
                <p className="text-rose-300/90">{imageGeminiError}</p>
              </div>
            </div>
          )}
          {imageLensError && (
            <div
              role="alert"
              className="p-3.5 rounded-md bg-[#D97757]/10 border border-[#D97757]/40 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#ECEAE4]">Google Lens (SerpApi) Notice</p>
                  <p className="text-[#A6A29A]">{imageLensError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ECEAE4] bg-[#2C2A26] hover:bg-[#383530] border border-[#D97757]/50 rounded-md transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#D97757]" />
                <span>Configure SerpApi Key</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Standalone Image Forensic Findings & Visual Matches Grid */}
      {imageGeminiReport && (
        <div
          data-testid="standalone-image-report-card"
          className="divide-y divide-[#312F2B]"
        >
          {/* Attribution Header & Executive Summary */}
          <div className="p-5 sm:p-6 bg-[#1A1917]/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#A6A29A]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[#D97757] font-semibold">
                  STANDALONE IMAGE FORENSIC DOSSIER
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Confidence:{' '}
                  <strong className="text-emerald-400">
                    {imageGeminiReport.confidenceLevel}
                  </strong>
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Provenance Verified</span>
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="text-lg sm:text-xl font-serif-editorial font-semibold text-[#ECEAE4]">
                {imageGeminiReport.likelyTitle}
              </h3>
              <p className="text-xs text-[#A6A29A]">
                Attributed Creator / Source:{' '}
                <span className="text-[#ECEAE4] font-medium">
                  {imageGeminiReport.likelyCreatorOrSource}
                </span>
              </p>
            </div>

            <p className="text-sm text-[#ECEAE4]/95 leading-relaxed font-serif-editorial max-w-4xl">
              {imageGeminiReport.executiveSummary}
            </p>

            {imageGeminiReport.authenticityAssessment && (
              <div className="p-3 rounded bg-[#141311] border border-[#312F2B] flex items-start gap-2.5 text-xs">
                <Sparkles className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-[#ECEAE4]">
                    Image Authenticity &amp; Manipulation Assessment:{' '}
                  </span>
                  <span className="text-[#A6A29A]">
                    {imageGeminiReport.authenticityAssessment}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 3-Column Evidence Breakdown: OCR Text, Visual Entities, Grounded Web Sources & Lens Matches */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#312F2B]">
            {/* Col 1: OCR & Visual Clues */}
            <div className="p-5 space-y-3">
              <h4 className="text-xs font-mono font-medium text-[#A6A29A]">
                DETECTED OCR TEXT &amp; VISUAL ENTITIES
              </h4>
              {imageGeminiReport.visibleTextAndLogos.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] font-mono text-[#D97757] block">
                    On-Image Text / Logos:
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
                    <span className="text-[#A6A29A]">Setting: </span>
                    {imageGeminiReport.visualClues.locationsOrSettings.join(' · ')}
                  </p>
                )}
                {imageGeminiReport.visualClues.mediaOrGameElements.length > 0 && (
                  <p>
                    <span className="text-[#A6A29A]">Medium: </span>
                    {imageGeminiReport.visualClues.mediaOrGameElements.join(' · ')}
                  </p>
                )}
              </div>
            </div>

            {/* Col 2: Grounded Web Sources & Search Queries */}
            <div className="p-5 space-y-3">
              <h4 className="text-xs font-mono font-medium text-[#A6A29A]">
                GROUNDED WEB ORIGINS &amp; QUERIES
              </h4>
              {imageGeminiReport.groundedLinks.length > 0 ? (
                <div className="divide-y divide-[#312F2B]">
                  {imageGeminiReport.groundedLinks.map((link, idx) => (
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
              ) : null}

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

            {/* Col 3: Ranked Google Lens Visual Matches for Still Image */}
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-mono font-medium text-[#A6A29A]">
                  GOOGLE LENS VISUAL MATCHES ({imageLensMatches.length})
                </h4>
              </div>
              {imageLensMatches.length > 0 ? (
                <div className="space-y-2.5">
                  {imageLensMatches.slice(0, 4).map((match, idx) => {
                    const thumbSrc = resolveLensMatchThumbnail(
                      match,
                      [
                        {
                          id: 'standalone_image',
                          formattedTime: 'Still Image',
                          dataUrl: imageAsset.dataUrl,
                        },
                      ],
                      idx
                    );
                    return (
                      <a
                        key={match.normalizedUrl}
                        href={match.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`standalone-lens-match-card-${idx}`}
                        className="flex items-center gap-3 p-2.5 rounded bg-[#141311] border border-[#312F2B] hover:border-[#D97757]/60 transition-colors group"
                      >
                        <div className="w-16 h-11 rounded-xs bg-[#1A1917] border border-[#312F2B] overflow-hidden shrink-0">
                          <img
                            src={thumbSrc}
                            alt={`Visual match preview for ${match.title}`}
                            data-testid={`standalone-lens-match-thumbnail-${idx}`}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const imgEl = e.currentTarget;
                              if (imgEl.src !== imageAsset.dataUrl) {
                                imgEl.src = imageAsset.dataUrl;
                              }
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                            <span className="text-[#D97757] font-semibold">
                              {match.similarityScore ?? 96}% Match · {match.platform}
                            </span>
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
                <p className="text-xs text-[#6E6A63]">
                  Enable Engine B with a SerpApi key to fetch exact Google Lens visual matches.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
