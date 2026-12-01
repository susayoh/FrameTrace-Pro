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
