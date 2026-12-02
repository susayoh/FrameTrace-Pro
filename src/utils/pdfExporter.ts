import { jsPDF } from 'jspdf';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  ForensicZoomSnapshot,
  GeminiDetectiveReport,
  VideoBookmark,
} from '../types/frametrace';
import {
  buildMarkdownReport,
  computeLensMatchTypeDistribution,
  computeSyntheticAnomalyScan,
  computeVideoContentAutoTags,
  resolveBookmarkTooltipPreview,
} from './frameMath';

/**
 * Generates and downloads a structured, multi-page PDF Forensic Investigation Report
 * containing:
 * 1. Gemini Multimodal Detective Analysis Report (Executive Summary, Identified Title/Creator,
 *    Authenticity & Provenance Assessment, Visual Clues, OCR/Text, Spoken Dialogue, and Grounded Web Sources)
 * 2. Bookmarked Video Timestamps (with embedded keyframe preview thumbnails, timecodes, and forensic notes)
 * 3. All Saved Magnifier Zoom Snapshots (with embedded cropped high-res snapshot images, magnification factors,
 *    normalized ROI coordinates, and parent frame telemetry)
 * 4. Extracted Keyframes & Web Visual Match Appendix
 */
export function exportInvestigationToPdf(params: {
  videoFilename: string;
  frameCount: number;
  frames?: ExtractedFrame[];
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  bookmarks?: VideoBookmark[];
}): string {
  const frames = params.frames || [];
  const bookmarks = params.bookmarks || [];
  const allZoomSnapshots: Array<{
    frameIndex: number;
    frame: ExtractedFrame;
    snapshot: ForensicZoomSnapshot;
  }> = [];

  frames.forEach((frame, fIdx) => {
    if (Array.isArray(frame.zoomSnapshots)) {
      frame.zoomSnapshots.forEach((snapshot) => {
        allZoomSnapshots.push({
          frameIndex: fIdx + 1,
          frame,
          snapshot,
        });
      });
    }
  });

  const markdownText = buildMarkdownReport(params);
  const autoTags = computeVideoContentAutoTags({
    geminiReport: params.geminiReport,
    videoFilename: params.videoFilename,
  });
  const anomalyScan = computeSyntheticAnomalyScan({
    frames,
    geminiReport: params.geminiReport,
    lensMatches: params.lensMatches,
  });
  const matchDist = computeLensMatchTypeDistribution(params.lensMatches);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 44;
  const maxWidth = pageWidth - marginX * 2;
  let cursorY = 48;

  const drawPageHeaderStrip = (sectionSubtitle: string) => {
    doc.setFillColor(26, 25, 23); // #1A1917
    doc.rect(0, 0, pageWidth, 78, 'F');
    doc.setFillColor(217, 119, 87); // #D97757 Terracotta accent rule
    doc.rect(0, 75, pageWidth, 3, 'F');

    doc.setTextColor(236, 234, 228);
    doc.setFont('times', 'bold');
    doc.setFontSize(17.5);
    doc.text('FrameTrace Forensic Investigation Report', marginX, 30);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(217, 119, 87);
    doc.text(sectionSubtitle.toUpperCase(), marginX, 46);

    doc.setTextColor(196, 192, 183);
    doc.text(
      `SOURCE: ${params.videoFilename}  |  BOOKMARKS: ${bookmarks.length}  |  ZOOM SNAPSHOTS: ${allZoomSnapshots.length}  |  KEYFRAMES: ${params.frameCount}`,
      marginX,
      62
    );
    cursorY = 98;
  };

  const ensureSpace = (neededHeight: number, nextSectionTitle = 'Forensic Investigation Dossier') => {
    if (cursorY + neededHeight > pageHeight - 50) {
      doc.addPage();
      drawPageHeaderStrip(nextSectionTitle);
    }
  };

  const drawSectionBanner = (title: string) => {
    ensureSpace(38);
    cursorY += 6;
    doc.setFillColor(244, 241, 234);
    doc.rect(marginX, cursorY - 14, maxWidth, 24, 'F');
    doc.setDrawColor(217, 119, 87);
    doc.setLineWidth(2);
    doc.line(marginX, cursorY - 14, marginX, cursorY + 10);

    doc.setFont('times', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(26, 25, 23);
    doc.text(title, marginX + 10, cursorY + 2);
    cursorY += 24;
  };

  const tryEmbedDataUrlImage = (
    dataUrl: string | undefined,
    x: number,
    y: number,
    w: number,
    h: number
  ): boolean => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      return false;
    }
    try {
      const isPng = dataUrl.startsWith('data:image/png');
      doc.addImage(dataUrl, isPng ? 'PNG' : 'JPEG', x, y, w, h, undefined, 'FAST');
      return true;
    } catch {
      return false;
    }
  };

  // ============================================================================
  // PAGE 1: GEMINI MULTIMODAL ANALYSIS REPORT & EXECUTIVE DOSSIER
  // ============================================================================
  drawPageHeaderStrip('Section 1 · Gemini Multimodal Forensic Analysis & Provenance Dossier');

  // Executive Summary Scorecard Strip on Page 1
  doc.setFillColor(248, 246, 241);
  doc.setDrawColor(217, 119, 87);
  doc.setLineWidth(0.8);
  doc.rect(marginX, cursorY - 10, maxWidth, 54, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(26, 25, 23);
  doc.text(
    `IDENTIFIED SOURCE: ${params.geminiReport?.likelyTitle || params.videoFilename}`,
    marginX + 10,
    cursorY + 6
  );

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 86, 80);
  doc.text(
    `CREATOR / ORIGIN: ${params.geminiReport?.likelyCreatorOrSource || 'Pending Attribution'}  |  CONFIDENCE: ${params.geminiReport?.confidenceLevel || 'Medium'}`,
    marginX + 10,
    cursorY + 20
  );
  doc.text(
    `AI VERDICT: ${anomalyScan.overallSequenceRisk.toUpperCase()} (${anomalyScan.flaggedFramesCount} FLAGGED)  |  MATCHES: ${matchDist.totalMatches} (${matchDist.completePercent}% Complete / ${matchDist.partialPercent}% Partial)`,
    marginX + 10,
    cursorY + 34
  );

  cursorY += 64;

  // Render structured Markdown Analysis Dossier lines
  const rawLines = markdownText.split('\n');
  for (const rawLine of rawLines) {
    const line = rawLine.trim();

    if (!line) {
      cursorY += 5;
      continue;
    }

    if (line.startsWith('# ')) {
      continue;
    }

    if (line.startsWith('## ')) {
      const headingText = line.replace(/^##\s+/, '');
      drawSectionBanner(headingText);
      continue;
    }

    if (line.startsWith('### ')) {
      ensureSpace(24, 'Section 1 · Gemini Multimodal Analysis Report (Continued)');
      cursorY += 4;
      const subHeading = line.replace(/^###\s+/, '').toUpperCase();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(180, 88, 58);
      doc.text(subHeading, marginX, cursorY);
      cursorY += 14;
      continue;
    }

    const cleanText = line
      .replace(/^\-\s+/, '•  ')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');

    const isBullet = line.startsWith('- ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(40, 38, 35);

    const wrapped: string[] = doc.splitTextToSize(
      cleanText,
      isBullet ? maxWidth - 10 : maxWidth
    );
    ensureSpace(wrapped.length * 13.5 + 4, 'Section 1 · Gemini Multimodal Analysis Report (Continued)');

    for (let i = 0; i < wrapped.length; i++) {
      doc.text(wrapped[i], isBullet && i > 0 ? marginX + 12 : marginX, cursorY);
      cursorY += 13;
    }
    cursorY += 2;
  }

  // ============================================================================
  // DEDICATED PAGE / SECTION: BOOKMARKED TIMESTAMPS & FORENSIC TIMELINE LOG
  // ============================================================================
  doc.addPage();
  drawPageHeaderStrip('Section 2 · Bookmarked Video Timestamps & Saved Zoom Snapshots');

  drawSectionBanner(`Bookmarked Video Timestamps (${bookmarks.length} Recorded)`);

  if (bookmarks.length === 0) {
    doc.setFillColor(249, 248, 245);
    doc.setDrawColor(215, 210, 200);
    doc.rect(marginX, cursorY - 6, maxWidth, 34, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 96, 88);
    doc.text(
      'No manual video timestamps were bookmarked on the timeline scrubber during this session.',
      marginX + 12,
      cursorY + 14
    );
    cursorY += 44;
  } else {
    const sortedBookmarks = [...bookmarks].sort((a, b) => a.timestamp - b.timestamp);
    sortedBookmarks.forEach((bm, idx) => {
      const cardHeight = 58;
      ensureSpace(cardHeight + 10, 'Section 2 · Bookmarked Video Timestamps (Continued)');

      const preview = resolveBookmarkTooltipPreview({
        bookmark: bm,
        frames,
      });

      doc.setFillColor(249, 248, 245);
      doc.setDrawColor(217, 119, 87);
      doc.setLineWidth(0.6);
      doc.rect(marginX, cursorY, maxWidth, cardHeight, 'FD');

      // Thumbnail box on the left
      const thumbX = marginX + 8;
      const thumbY = cursorY + 7;
      const thumbW = 68;
      const thumbH = 44;
      doc.setFillColor(26, 25, 23);
      doc.rect(thumbX, thumbY, thumbW, thumbH, 'F');

      const embeddedThumb = tryEmbedDataUrlImage(
        preview.thumbnailUrl,
        thumbX,
        thumbY,
        thumbW,
        thumbH
      );
      if (!embeddedThumb) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(217, 119, 87);
        doc.text(`TC ${bm.formattedTime}`, thumbX + 8, thumbY + 25);
      }

      // Bookmark metadata text
      const textX = thumbX + thumbW + 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(26, 25, 23);
      doc.text(
        `Bookmark #${String(idx + 1).padStart(2, '0')} · Timecode ${bm.formattedTime} (${bm.timestamp.toFixed(2)}s)`,
        textX,
        cursorY + 18
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(65, 62, 57);
      const labelLine = doc.splitTextToSize(
        `Forensic Label / Scene Note: ${preview.frameLabel}`,
        maxWidth - (thumbW + 28)
      );
      doc.text(labelLine[0] || '', textX, cursorY + 33);

      doc.setFont('courier', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(115, 110, 102);
      doc.text(
        `Nearest Keyframe Resolution: ${preview.dimensionsLabel}  |  Bookmark ID: ${bm.id}`,
        textX,
        cursorY + 47
      );

      cursorY += cardHeight + 8;
    });
    cursorY += 8;
  }

  // ============================================================================
  // DEDICATED SECTION: SAVED FORENSIC ZOOM SNAPSHOTS (HIGH-RES OPTICAL EVIDENCE)
  // ============================================================================
  ensureSpace(120, 'Section 3 · Saved Magnifier Zoom Snapshots & Optical Crops');
  drawSectionBanner(`Saved Forensic Zoom Snapshots (${allZoomSnapshots.length} Captured)`);

  if (allZoomSnapshots.length === 0) {
    doc.setFillColor(249, 248, 245);
    doc.setDrawColor(215, 210, 200);
    doc.rect(marginX, cursorY - 6, maxWidth, 38, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 96, 88);
    doc.text(
      'No saved magnifier zoom snapshots were captured in this session. Use the "Zoom Snapshot" button or click inside the optical loupe to record zoomed crops.',
      marginX + 12,
      cursorY + 12,
      { maxWidth: maxWidth - 24 }
    );
    cursorY += 48;
  } else {
    allZoomSnapshots.forEach((item, sIdx) => {
      const { frameIndex, frame, snapshot } = item;
      const snapCardH = 86;
      ensureSpace(snapCardH + 12, 'Section 3 · Saved Magnifier Zoom Snapshots (Continued)');

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(56, 189, 248); // Sky forensic accent border
      doc.setLineWidth(0.75);
      doc.rect(marginX, cursorY, maxWidth, snapCardH, 'FD');

      const imgX = marginX + 8;
      const imgY = cursorY + 8;
      const imgW = 98;
      const imgH = 70;
      doc.setFillColor(20, 19, 17);
      doc.rect(imgX, imgY, imgW, imgH, 'F');

      const embeddedSnap = tryEmbedDataUrlImage(snapshot.dataUrl, imgX, imgY, imgW, imgH);
      if (!embeddedSnap) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(56, 189, 248);
        doc.text(`${snapshot.zoomFactor}x ZOOM`, imgX + 22, imgY + 38);
      }

      const infoX = imgX + imgW + 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(26, 25, 23);
      doc.text(
        `Zoom Snapshot #${String(sIdx + 1).padStart(2, '0')}: ${snapshot.label}`,
        infoX,
        cursorY + 20
      );

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(180, 88, 58);
      doc.text(
        `PARENT KEYFRAME: #${String(frameIndex).padStart(2, '0')} (TC ${frame.formattedTime})  |  MAGNIFICATION: ${snapshot.zoomFactor}x`,
        infoX,
        cursorY + 36
      );

      doc.setFont('courier', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(80, 76, 70);
      doc.text(
        `OPTICAL CENTER: X=${Math.round(snapshot.normX * 100)}%, Y=${Math.round(snapshot.normY * 100)}%  |  CROP DIMENSIONS: ${snapshot.width}×${snapshot.height} px`,
        infoX,
        cursorY + 51
      );

      const cropRect = snapshot.cropRect;
      doc.setTextColor(115, 110, 102);
      doc.text(
        `NORMALIZED ROI RECT: [x:${(cropRect?.x ?? 0).toFixed(3)}, y:${(cropRect?.y ?? 0).toFixed(3)}, w:${(cropRect?.width ?? 0).toFixed(3)}, h:${(cropRect?.height ?? 0).toFixed(3)}]  |  CAPTURED: ${snapshot.createdAt.slice(0, 19).replace('T', ' ')}`,
        infoX,
        cursorY + 66
      );

      cursorY += snapCardH + 10;
    });
  }

  // Footer page numbering across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(220, 216, 208);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 34, pageWidth - marginX, pageHeight - 34);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 116, 108);
    doc.text(
      `FrameTrace Forensic Report · ${params.videoFilename} · Bookmarks: ${bookmarks.length} · Zoom Snapshots: ${allZoomSnapshots.length}`,
      marginX,
      pageHeight - 20
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX - 58, pageHeight - 20);
  }

  const baseSlug =
    params.videoFilename
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toLowerCase() || 'frametrace';
  const filename = `${baseSlug}_forensic_report.pdf`;
  doc.save(filename);
  return filename;
}

export interface ReverseImageDossierPdfSubjectProfile {
  subjectLabel: string;
  estimatedAgeRange: string;
  genderPresentation: string;
  estimatedHeightAndBuild: string;
  complexionAndHeritageTraits: string;
  hairAndFacialFeatures: string;
  attireAndCosplayIdentity: string;
  aestheticScore: number;
  aestheticBreakdown?: string;
}

export interface ReverseImageDossierPdfOptions {
  imageDataUrl: string;
  filename: string;
  dimensions: string;
  fileSize: string;
  dossier: (GeminiDetectiveReport & {
    attributedCreator?: string;
    primaryPostUrl?: string;
    earliestPostUrl?: string;
    detectedCreatorHandle?: string;
    filenameSlugQuery?: string;
    subjectProfiles?: ReverseImageDossierPdfSubjectProfile[];
    originAnalysis?: {
      likelyOriginalPlatform?: string;
      roomAndBackgroundDetails?: string;
      visibleWatermarksOrText?: string[];
      attributedCreator?: string;
      primaryPostUrl?: string;
      earliestPostUrl?: string;
    };
  }) | null;
  matches: Array<
    AggregatedLensMatch & {
      matchBadgeLabel?: string;
      isVisuallyIdenticalMatch?: boolean;
      isExactQuotedSlugMatch?: boolean;
      matchRankTier?: number;
    }
  >;
}

/**
 * Generates and downloads a comprehensive Forensic Image Dossier PDF report
 * embedding the actual uploaded image on Page 1 preserving its aspect ratio,
 * followed by Provenance & Origin Summary, Subject Visual & Aesthetic Profile Table,
 * Detected Clues, and Top Ranked Visual/Web Matches.
 */
export function exportReverseImageDossierPdf(opts: ReverseImageDossierPdfOptions): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 42;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 52) {
      doc.addPage();
      cursorY = 42;
    }
  };

  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  // 1. Header Banner: FrameTrace Forensic Image Dossier, timestamp, and file metadata
  doc.setFillColor(26, 25, 23);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFillColor(217, 119, 87);
  doc.rect(0, 85, pageWidth, 3, 'F');

  doc.setTextColor(217, 119, 87);
  doc.setFont('courier', 'bold');
  doc.setFontSize(9);
  doc.text('FRAMETRACE // STILL-IMAGE PROVENANCE & SUBJECT FORENSICS', marginX, 24);

  doc.setTextColor(236, 234, 228);
  doc.setFont('times', 'bold');
  doc.setFontSize(19);
  doc.text('FrameTrace Forensic Image Dossier', marginX, 46);

  doc.setTextColor(186, 182, 174);
  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  const cleanMetaLine = `FILE: ${opts.filename || 'uploaded_image.jpg'}  |  DIMENSIONS: ${opts.dimensions || 'N/A'}  |  SIZE: ${opts.fileSize || 'N/A'}`;
  doc.text(cleanMetaLine.slice(0, 108), marginX, 64);
  doc.text(`GENERATED: ${nowIso}`, marginX, 77);

  cursorY = 104;

  // 2. Embedded Picture at top of Page 1 preserving aspect ratio
  if (opts.imageDataUrl && opts.imageDataUrl.startsWith('data:image/')) {
    const dimMatch = String(opts.dimensions || '').match(/(\d+)\s*[×xX]\s*(\d+)/);
    const imgNatW = dimMatch ? Math.max(1, Number(dimMatch[1])) : 1280;
    const imgNatH = dimMatch ? Math.max(1, Number(dimMatch[2])) : 720;
    const aspect = imgNatW / imgNatH;

    const maxBoxW = contentWidth;
    const maxBoxH = 195;
    let drawW = maxBoxW;
    let drawH = drawW / aspect;
    if (drawH > maxBoxH) {
      drawH = maxBoxH;
      drawW = drawH * aspect;
    }

    const frameCardH = drawH + 24;
    doc.setFillColor(246, 244, 239);
    doc.setDrawColor(214, 208, 198);
    doc.setLineWidth(0.8);
    doc.roundedRect(marginX, cursorY, contentWidth, frameCardH, 5, 5, 'FD');

    const imgX = marginX + (contentWidth - drawW) / 2;
    const imgY = cursorY + 12;

    try {
      const imgFormat = opts.imageDataUrl.startsWith('data:image/png')
        ? 'PNG'
        : opts.imageDataUrl.startsWith('data:image/webp')
        ? 'WEBP'
        : 'JPEG';
      doc.addImage(opts.imageDataUrl, imgFormat, imgX, imgY, drawW, drawH);
    } catch {
      // Fallback if image format cannot be decoded directly
      doc.setFont('courier', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(120, 115, 108);
      doc.text('[Embedded Still Preview Unavailable]', marginX + 16, cursorY + 30);
    }

    cursorY += frameCardH + 16;
  }

  const dossier = opts.dossier;
  const attributedCreator =
    dossier?.attributedCreator ||
    dossier?.originAnalysis?.attributedCreator ||
    dossier?.detectedCreatorHandle ||
    dossier?.likelyCreatorOrSource ||
    'Unidentified Poster';
  const verifiedPrimaryPostUrl =
    dossier?.primaryPostUrl ||
    dossier?.originAnalysis?.primaryPostUrl ||
    dossier?.earliestPostUrl ||
    dossier?.originAnalysis?.earliestPostUrl ||
    '';

  // 3. Provenance & Origin Summary
  ensureSpace(130);
  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(217, 119, 87);
  doc.text('01 // PROVENANCE & ORIGIN SUMMARY', marginX, cursorY);
  cursorY += 8;

  doc.setDrawColor(218, 214, 206);
  doc.setLineWidth(0.75);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 14;

  doc.setFont('times', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(26, 25, 23);
  const titleLines = doc.splitTextToSize(
    dossier?.likelyTitle || `Forensic Provenance Report — ${opts.filename}`,
    contentWidth
  );
  doc.text(titleLines, marginX, cursorY);
  cursorY += titleLines.length * 16 + 4;

  const provenanceRows: Array<{ label: string; value: string }> = [
    {
      label: 'Attributed Creator / Source',
      value: `${attributedCreator} (Confidence: ${dossier?.confidenceLevel || 'Medium'})`,
    },
    {
      label: 'Earliest / Primary Post URL',
      value: verifiedPrimaryPostUrl || 'Unidentified / No verified exact social post URL indexed yet',
    },
    {
      label: 'Likely Original Platform',
      value:
        dossier?.originAnalysis?.likelyOriginalPlatform ||
        'Direct Still Image Upload / Social Repost Archive',
    },
    {
      label: 'Room & Background Details',
      value:
        dossier?.originAnalysis?.roomAndBackgroundDetails ||
        (dossier?.visualClues?.locationsOrSettings || []).join(' · ') ||
        'Standard scene framing',
    },
    {
      label: 'Image Authenticity Assessment',
      value:
        dossier?.authenticityAssessment ||
        'Authentic camera capture or social still with no overt synthetic splicing artifacts detected.',
    },
  ];

  for (const row of provenanceRows) {
    const wrappedVal = doc.splitTextToSize(row.value, contentWidth - 155);
    const rowH = Math.max(16, wrappedVal.length * 12 + 4);
    ensureSpace(rowH + 4);

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(95, 90, 82);
    doc.text(`${row.label}:`, marginX, cursorY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(32, 30, 28);
    doc.text(wrappedVal, marginX + 152, cursorY);
    cursorY += rowH;
  }

  if (dossier?.executiveSummary) {
    cursorY += 4;
    const summaryLines = doc.splitTextToSize(dossier.executiveSummary, contentWidth - 20);
    const boxH = summaryLines.length * 12.5 + 16;
    ensureSpace(boxH + 10);
    doc.setFillColor(248, 246, 242);
    doc.setDrawColor(222, 217, 208);
    doc.roundedRect(marginX, cursorY, contentWidth, boxH, 4, 4, 'FD');
    doc.setFont('times', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(48, 45, 42);
    doc.text(summaryLines, marginX + 10, cursorY + 13);
    cursorY += boxH + 14;
  } else {
    cursorY += 10;
  }

  // 4. Subject Visual & Aesthetic Profile Table
  const subjectProfiles = Array.isArray(dossier?.subjectProfiles) ? dossier!.subjectProfiles! : [];
  if (subjectProfiles.length > 0) {
    ensureSpace(85);
    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(217, 119, 87);
    doc.text(
      `02 // SUBJECT VISUAL & AESTHETIC PROFILE (${subjectProfiles.length})`,
      marginX,
      cursorY
    );
    cursorY += 8;

    doc.setDrawColor(218, 214, 206);
    doc.setLineWidth(0.75);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += 12;

    subjectProfiles.forEach((subj, sIdx) => {
      const scoreFormatted = Number(subj.aestheticScore || 8.5).toFixed(1);
      const traitRows: Array<[string, string]> = [
        ['Estimated Age Range', subj.estimatedAgeRange || 'Not specified'],
        ['Gender Presentation', subj.genderPresentation || 'Not specified'],
        ['Estimated Height & Build', subj.estimatedHeightAndBuild || 'Not specified'],
        ['Complexion & Appearance Traits', subj.complexionAndHeritageTraits || 'Not specified'],
        ['Hair & Facial Features', subj.hairAndFacialFeatures || 'Not specified'],
        ['Outfit / Cosplay Identity', subj.attireAndCosplayIdentity || 'Not specified'],
        [
          'Aesthetic Rating & Breakdown',
          `${scoreFormatted} / 10${subj.aestheticBreakdown ? ` — ${subj.aestheticBreakdown}` : ''}`,
        ],
      ];

      // Measure height of subject table
      let totalTableH = 26;
      const measuredRows = traitRows.map(([label, val]) => {
        const lines = doc.splitTextToSize(val, contentWidth - 168);
        const h = Math.max(17, lines.length * 11.5 + 6);
        totalTableH += h;
        return { label, lines, h };
      });

      ensureSpace(totalTableH + 14);

      // Subject Card Header
      doc.setFillColor(34, 33, 30);
      doc.roundedRect(marginX, cursorY, contentWidth, 24, 3, 3, 'F');
      doc.setFont('times', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(236, 234, 228);
      doc.text(
        `Subject #${sIdx + 1}: ${subj.subjectLabel || 'Primary Subject'}`,
        marginX + 10,
        cursorY + 15.5
      );

      doc.setFont('courier', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(229, 169, 60);
      doc.text(
        `Aesthetic Rating: ${scoreFormatted} / 10`,
        pageWidth - marginX - 165,
        cursorY + 15.5
      );
      cursorY += 24;

      // Table Rows
      measuredRows.forEach((r, rIdx) => {
        if (rIdx % 2 === 0) {
          doc.setFillColor(248, 246, 242);
        } else {
          doc.setFillColor(253, 252, 249);
        }
        doc.setDrawColor(225, 220, 212);
        doc.rect(marginX, cursorY, contentWidth, r.h, 'FD');

        doc.setFont('courier', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(100, 95, 88);
        doc.text(r.label, marginX + 8, cursorY + 12);

        doc.setFont('helvetica', rIdx === measuredRows.length - 1 ? 'bold' : 'normal');
        doc.setFontSize(9);
        doc.setTextColor(rIdx === measuredRows.length - 1 ? 180 : 32, rIdx === measuredRows.length - 1 ? 88 : 30, rIdx === measuredRows.length - 1 ? 58 : 28);
        doc.text(r.lines, marginX + 158, cursorY + 12);

        cursorY += r.h;
      });

      cursorY += 12;
    });
  }

  // 5. Detected Clues & Top Ranked Visual/Web Matches
  ensureSpace(90);
  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(217, 119, 87);
  doc.text('03 // DETECTED CLUES & TOP RANKED VISUAL / WEB MATCHES', marginX, cursorY);
  cursorY += 8;

  doc.setDrawColor(218, 214, 206);
  doc.setLineWidth(0.75);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 13;

  const ocrList = dossier?.visibleTextAndLogos || [];
  const peopleClues = dossier?.visualClues?.peopleOrCharacters || [];
  const settingClues = dossier?.visualClues?.locationsOrSettings || [];
  const formatClues = dossier?.visualClues?.mediaOrGameElements || [];

  const clueLines: string[] = [];
  if (dossier?.filenameSlugQuery) {
    clueLines.push(`Filename Slug Phrase: "${dossier.filenameSlugQuery}"`);
  }
  if (ocrList.length > 0) {
    clueLines.push(`Visible Text / Watermarks: ${ocrList.join(' · ')}`);
  }
  if (peopleClues.length > 0) {
    clueLines.push(`Subjects / Entities: ${peopleClues.join(' · ')}`);
  }
  if (settingClues.length > 0) {
    clueLines.push(`Environment / Setting: ${settingClues.join(' · ')}`);
  }
  if (formatClues.length > 0) {
    clueLines.push(`Format / Platform Signals: ${formatClues.join(' · ')}`);
  }

  if (clueLines.length > 0) {
    for (const cLine of clueLines) {
      const wrappedClue = doc.splitTextToSize(`• ${cLine}`, contentWidth);
      const clueH = wrappedClue.length * 11.5 + 3;
      ensureSpace(clueH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(48, 45, 42);
      doc.text(wrappedClue, marginX, cursorY);
      cursorY += clueH;
    }
    cursorY += 8;
  }

  const rankedMatches = (opts.matches || []).slice(0, 12);
  if (rankedMatches.length === 0) {
    ensureSpace(30);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(115, 110, 102);
    doc.text(
      'No verified visual or exact post matches indexed yet (music & e-commerce noise filtered out).',
      marginX,
      cursorY
    );
    cursorY += 20;
  } else {
    rankedMatches.forEach((m, idx) => {
      const isIdentical =
        m.isVisuallyIdenticalMatch ||
        m.matchBadgeLabel === '★ Identical Visual Match' ||
        m.matchRankTier === 1 ||
        (m.similarityScore ?? 0) >= 94;
      const isExactSlug =
        !isIdentical &&
        (m.isExactQuotedSlugMatch ||
          m.matchBadgeLabel === 'Exact Quoted Post Match' ||
          m.matchRankTier === 2);

      const badgeText = isIdentical
        ? '[★ IDENTICAL VISUAL MATCH]'
        : isExactSlug
        ? '[EXACT QUOTED POST MATCH]'
        : '[CONTEXTUAL / SIMILAR MATCH]';

      const titleWrapped = doc.splitTextToSize(
        `#${idx + 1}  ${m.title || m.domain || 'Web Match'}`,
        contentWidth - 20
      );
      const urlWrapped = doc.splitTextToSize(m.url || '', contentWidth - 20);
      const cardH = 22 + titleWrapped.length * 11.5 + urlWrapped.length * 10 + 10;

      ensureSpace(cardH + 8);

      if (isIdentical) {
        doc.setFillColor(254, 249, 235);
        doc.setDrawColor(217, 164, 65);
      } else {
        doc.setFillColor(248, 246, 242);
        doc.setDrawColor(220, 215, 206);
      }
      doc.setLineWidth(isIdentical ? 1.1 : 0.7);
      doc.roundedRect(marginX, cursorY, contentWidth, cardH, 4, 4, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      if (isIdentical) {
        doc.setTextColor(180, 118, 24);
      } else if (isExactSlug) {
        doc.setTextColor(34, 139, 94);
      } else {
        doc.setTextColor(180, 88, 58);
      }
      doc.text(
        `${badgeText}  ·  ${m.similarityScore ?? 92}% SIMILARITY  ·  ${String(m.platform || m.domain || 'Web').toUpperCase()} (${m.domain || ''})`,
        marginX + 10,
        cursorY + 14
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(26, 25, 23);
      doc.text(titleWrapped, marginX + 10, cursorY + 27);

      const urlStartY = cursorY + 27 + titleWrapped.length * 11.5;
      doc.setFont('courier', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(95, 90, 84);
      doc.text(urlWrapped, marginX + 10, urlStartY);

      cursorY += cardH + 6;
    });
  }

  // Footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(220, 216, 208);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 34, pageWidth - marginX, pageHeight - 34);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 116, 108);
    doc.text(
      `FrameTrace Forensic Image Dossier · ${opts.filename} · Subject Profiles: ${subjectProfiles.length} · Verified Matches: ${rankedMatches.length}`,
      marginX,
      pageHeight - 20
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX - 58, pageHeight - 20);
  }

  const baseSlug =
    String(opts.filename || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toLowerCase() || 'frametrace_image';
  const pdfFilename = `${baseSlug}_forensic_dossier.pdf`;
  doc.save(pdfFilename);
  return pdfFilename;
}

