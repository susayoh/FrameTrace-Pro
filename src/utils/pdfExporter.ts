import { jsPDF } from 'jspdf';
import {
  AggregatedLensMatch,
  ExtractedFrame,
  GeminiDetectiveReport,
  VideoBookmark,
} from '../types/frametrace';
import {
  buildMarkdownReport,
  computeLensMatchTypeDistribution,
  computeSyntheticAnomalyScan,
  computeVideoContentAutoTags,
} from './frameMath';

/**
 * Generates and downloads a formatted, publication-grade PDF investigation report
 * containing all identified metadata (auto-tag buckets, title, studio, release date, cast),
 * forensic markers (AI anomaly scan verdict, per-frame risk scores, bookmarks, ROI annotations),
 * and web match summaries (match type distribution, cross-platform footprint, ranked visual matches, and press mentions).
 */
export function exportInvestigationToPdf(params: {
  videoFilename: string;
  frameCount: number;
  frames?: ExtractedFrame[];
  geminiReport: GeminiDetectiveReport | null;
  lensMatches: AggregatedLensMatch[];
  bookmarks?: VideoBookmark[];
}): string {
  const markdownText = buildMarkdownReport(params);
  const autoTags = computeVideoContentAutoTags({
    geminiReport: params.geminiReport,
    videoFilename: params.videoFilename,
  });
  const anomalyScan = computeSyntheticAnomalyScan({
    frames: params.frames || [],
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

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 48) {
      doc.addPage();
      cursorY = 48;
    }
  };

  // Top Header Strip (Anthropic/Claude warm editorial dossier bar)
  doc.setFillColor(26, 25, 23); // #1A1917
  doc.rect(0, 0, pageWidth, 78, 'F');
  doc.setFillColor(217, 119, 87); // #D97757 Terracotta accent rule
  doc.rect(0, 75, pageWidth, 3, 'F');

  doc.setTextColor(236, 234, 228);
  doc.setFont('times', 'bold');
  doc.setFontSize(18);
  doc.text('FrameTrace Forensic Investigation Report', marginX, 32);

  doc.setFont('courier', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(196, 192, 183);
  doc.text(
    `SOURCE: ${params.videoFilename}  |  CATEGORY: ${autoTags.primaryCategory.toUpperCase()}  |  KEYFRAMES: ${params.frameCount}`,
    marginX,
    50
  );
  doc.text(
    `AI VERDICT: ${anomalyScan.overallSequenceRisk.toUpperCase()} (${anomalyScan.flaggedFramesCount} FLAGGED)  |  WEB MATCHES: ${matchDist.totalMatches}  |  GENERATED: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
    marginX,
    64
  );

  cursorY = 98;

  // Executive Summary Scorecard Strip on Page 1
  doc.setFillColor(248, 246, 241);
  doc.setDrawColor(217, 119, 87);
  doc.setLineWidth(0.8);
  doc.rect(marginX, cursorY - 10, maxWidth, 44, 'FD');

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
    `AUTO-TAG: ${autoTags.primaryCategory} (${autoTags.secondaryTags.join(', ')})  |  MATCH BREAKDOWN: ${matchDist.completePercent}% Complete / ${matchDist.partialPercent}% Partial / ${matchDist.editedPercent}% Edited`,
    marginX + 10,
    cursorY + 22
  );

  cursorY += 52;

  // Parse the structured lines produced by buildMarkdownReport
  const rawLines = markdownText.split('\n');

  for (const rawLine of rawLines) {
    const line = rawLine.trim();

    if (!line) {
      cursorY += 6;
      continue;
    }

    // Skip the top-level H1 since we rendered it in the dossier banner
    if (line.startsWith('# ')) {
      continue;
    }

    if (line.startsWith('## ')) {
      ensureSpace(34);
      cursorY += 8;
      const headingText = line.replace(/^##\s+/, '');
      doc.setFillColor(244, 241, 234);
      doc.rect(marginX, cursorY - 13, maxWidth, 22, 'F');
      doc.setDrawColor(217, 119, 87);
      doc.setLineWidth(1.5);
      doc.line(marginX, cursorY - 13, marginX, cursorY + 9);

      doc.setFont('times', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(26, 25, 23);
      doc.text(headingText, marginX + 10, cursorY + 2);
      cursorY += 22;
      continue;
    }

    if (line.startsWith('### ')) {
      ensureSpace(24);
      cursorY += 4;
      const subHeading = line.replace(/^###\s+/, '').toUpperCase();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(180, 88, 58); // Terracotta dark
      doc.text(subHeading, marginX, cursorY);
      cursorY += 14;
      continue;
    }

    // Clean markdown syntax for print readability while preserving URLs
    const cleanText = line
      .replace(/^\-\s+/, '•  ')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');

    const isBullet = line.startsWith('- ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(40, 38, 35);

    const wrapped: string[] = doc.splitTextToSize(
      cleanText,
      isBullet ? maxWidth - 10 : maxWidth
    );
    ensureSpace(wrapped.length * 14 + 4);

    for (let i = 0; i < wrapped.length; i++) {
      doc.text(wrapped[i], isBullet && i > 0 ? marginX + 12 : marginX, cursorY);
      cursorY += 13.5;
    }
    cursorY += 2;
  }

  // Footer page numbering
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
      `FrameTrace Reverse Video Intelligence Report · ${params.videoFilename}`,
      marginX,
      pageHeight - 20
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX - 55, pageHeight - 20);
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

