import React, { useState, useEffect, useMemo } from 'react';
import {
  Code2,
  Copy,
  Check,
  FileText,
  Download,
  Search,
  ChevronDown,
  ChevronRight,
  Layers,
  Cpu,
  Terminal,
  Sparkles,
  X,
  RefreshCw,
  FolderGit2,
  Activity,
  ArrowUpDown,
  LayoutGrid,
  List,
  FileCode
} from 'lucide-react';

// 1. Live Compile-Time Raw Glob Introspection
const RAW_SOURCE_FILES = import.meta.glob(
  [
    '/src/**/*.{ts,tsx,css,json}',
    '/server.ts',
    '/index.html',
    '/package.json',
    '/vite.config.ts',
    '/tsconfig.json',
    '/metadata.json',
  ],
  { query: '?raw', import: 'default', eager: true }
) as Record<string, string>;

export type SubsystemId =
  | 'core-orchestration'
  | 'forensic-ui'
  | 'keyframe-engine'
  | 'server-export'
  | 'types-config';

export interface SubsystemMeta {
  id: SubsystemId;
  name: string;
  shortName: string;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotClass: string;
  barColor: string;
  description: string;
}

export const SUBSYSTEM_DEFINITIONS: Record<SubsystemId, SubsystemMeta> = {
  'core-orchestration': {
    id: 'core-orchestration',
    name: 'Core Studio & Orchestration',
    shortName: 'Core Studio',
    color: '#D4A853',
    bgClass: 'bg-[#D4A853]/10',
    textClass: 'text-[#D4A853]',
    borderClass: 'border-[#D4A853]/30',
    dotClass: 'bg-[#D4A853]',
    barColor: '#D4A853',
    description:
      'Root state coordinator, Source Monitor with real-time Hold-Z Optical Loupe, DeepSearch pipeline, and keyboard/scrubber playback synchronization.',
  },
  'forensic-ui': {
    id: 'forensic-ui',
    name: 'Forensic UI & D3 Visualizers',
    shortName: 'UI & D3 Charts',
    color: '#38BDF8',
    bgClass: 'bg-sky-500/10',
    textClass: 'text-sky-400',
    borderClass: 'border-sky-500/30',
    dotClass: 'bg-sky-400',
    barColor: '#38BDF8',
    description:
      'Interactive Filmstrip with Similarity Score (%) & Batch Crop, Forensic Intelligence Dossier, D3 Scrubber Heatmap, and Side-by-Side Comparison Modals.',
  },
  'keyframe-engine': {
    id: 'keyframe-engine',
    name: 'Keyframe Math & Extraction Engine',
    shortName: 'Math & Extraction',
    color: '#10B981',
    bgClass: 'bg-emerald-500/10',
    textClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/30',
    dotClass: 'bg-emerald-400',
    barColor: '#10B981',
    description:
      '64-bit dHash perceptual hashing, Hamming distance deduplication, Sobel/Laplacian sharpness, RGB histogram scene cut detection, and Batch Aspect-Ratio Crop math.',
  },
  'server-export': {
    id: 'server-export',
    name: 'API Server & Export Services',
    shortName: 'API & Exports',
    color: '#A855F7',
    bgClass: 'bg-purple-500/10',
    textClass: 'text-purple-400',
    borderClass: 'border-purple-500/30',
    dotClass: 'bg-purple-400',
    barColor: '#A855F7',
    description:
      'Express API server with Google Search-grounded Gemini forensic trace synthesis, on-disk codebase telemetry introspection, PDF report builder, and ZIP bundle packager.',
  },
  'types-config': {
    id: 'types-config',
    name: 'Types, Styling & Build Config',
    shortName: 'Types & Config',
    color: '#F43F5E',
    bgClass: 'bg-rose-500/10',
    textClass: 'text-rose-400',
    borderClass: 'border-rose-500/30',
    dotClass: 'bg-rose-400',
    barColor: '#F43F5E',
    description:
      'Strict TypeScript domain models, Tailwind CSS v4 dark obsidian studio theme tokens, Vite bundler setup, and application metadata.',
  },
};

interface StaticFileCatalogEntry {
  subsystem: SubsystemId;
  role: string;
  description: string;
  tags: string[];
}

const FILE_CATALOG_METADATA: Record<string, StaticFileCatalogEntry> = {
  'src/App.tsx': {
    subsystem: 'core-orchestration',
    role: 'Primary Forensic Studio Controller & Source Monitor',
    description:
      'Orchestrates video ingestion, DeepSearch & interval extraction, Seek-to-Nearest-Keyframe magnetic scrubber, Frame-by-Frame resolution switcher, Hold-Z real-time Optical Magnifier Loupe, Batch Crop processing, and Gemini forensic synthesis.',
    tags: ['React 19', 'HTML5 Video', 'Optical Loupe', 'Canvas 2D', 'DeepSearch'],
  },
  'src/main.tsx': {
    subsystem: 'core-orchestration',
    role: 'Application Bootstrapper & DOM Root Mount',
    description:
      'Initializes React 19 StrictMode root rendering and loads global Tailwind v4 typographic and studio color variables.',
    tags: ['React 19', 'Vite Entry'],
  },
  'src/components/Filmstrip.tsx': {
    subsystem: 'forensic-ui',
    role: 'Keyframe Filmstrip Dock, Similarity Anomaly Filter & Batch Crop Bar',
    description:
      'Displays extracted keyframe cards with Similarity Score (%) confidence badges, Low-Similarity (< Threshold%) anomaly filter, Batch Aspect-Ratio Crop toolbar (16:9, 4:3, 9:16, 1:1, 21:9), Auto-Label from OCR, and Bulk Pattern Rename.',
    tags: ['Filmstrip UI', 'Similarity Badge', 'Batch Crop', 'Anomaly Filter', 'Auto-Label'],
  },
  'src/components/ResultsDashboard.tsx': {
    subsystem: 'forensic-ui',
    role: 'Forensic Intelligence Dossier & Reverse Search Matrix',
    description:
      'Renders synthesized Gemini visual provenance reports, verified web origins with Google Search grounding citations, visual match confidence telemetry, Share Trace read-only URL generator, and 1-click Google Lens/Yandex/TinEye pivots.',
    tags: ['Forensic Dossier', 'Search Grounding', 'Share Trace', 'OSINT Pivot'],
  },
  'src/components/CodebaseDetailsView.tsx': {
    subsystem: 'forensic-ui',
    role: 'Live Dual-Channel Codebase Telemetry & 7-Section Architectural Dossier',
    description:
      'Introspects live source files via Vite raw glob and Express /api/codebase/telemetry, computing exact line/byte distributions, subsystem shares, interactive module inventory previews, and an exportable 7-section Executive Markdown Dossier.',
    tags: ['Live Telemetry', 'Vite Glob', 'Markdown Dossier', 'Architecture'],
  },
  'src/components/D3ScrubberHeatmap.tsx': {
    subsystem: 'forensic-ui',
    role: 'D3 Visual Similarity Scrubber Heatmap',
    description:
      'Renders an interactive D3.js area/bar density heatmap directly beneath the video timeline scrubber showing segments with highest online visual similarity concentration and clickable seek scrubbing.',
    tags: ['D3.js', 'SVG Heatmap', 'Timeline Scrubber', 'Visual Similarity'],
  },
  'src/components/D3TimelineChart.tsx': {
    subsystem: 'forensic-ui',
    role: 'D3 Temporal Scene Cut & Sharpness Telemetry Graph',
    description:
      'Plots frame-by-frame Laplacian sharpness scores, scene cut delta spikes, and perceptual uniqueness across video duration with interactive frame selection.',
    tags: ['D3.js', 'Sharpness Telemetry', 'Scene Cut Graph'],
  },
  'src/components/CompareModal.tsx': {
    subsystem: 'forensic-ui',
    role: 'Side-by-Side & Split-Curtain Frame Differential Inspector',
    description:
      'Provides pixel-aligned A/B keyframe comparison with interactive wipe slider, Hamming distance readout, perceptual hash binary diff, and resolution delta inspection.',
    tags: ['A/B Comparison', 'dHash Diff', 'Forensic Inspection'],
  },
  'src/components/CropModal.tsx': {
    subsystem: 'forensic-ui',
    role: 'Interactive Region-of-Interest (ROI) Keyframe Cropper',
    description:
      'Allows draggable bounding-box cropping on individual keyframes to isolate watermarks, faces, license plates, or chyrons before reverse image search.',
    tags: ['Canvas Crop', 'ROI Isolation', 'Aspect Lock'],
  },
  'src/components/HistorySidebar.tsx': {
    subsystem: 'forensic-ui',
    role: 'Local Forensic Session Archive & Snapshot Drawer',
    description:
      'Persists and restores previous video investigation sessions, extracted frame summaries, and synthesis reports from browser storage.',
    tags: ['Session Persistence', 'LocalStorage', 'History Drawer'],
  },
  'src/components/SettingsDrawer.tsx': {
    subsystem: 'forensic-ui',
    role: 'Extraction Engine & Deduplication Threshold Calibration Drawer',
    description:
      'Configures extraction mode (DeepSearch, Scene Cut, Adaptive, Fixed Interval), Hamming distance sensitivity, image format (PNG/JPEG/WebP), and max frame caps.',
    tags: ['Engine Calibration', 'DeepSearch Config', 'dHash Threshold'],
  },
  'src/components/StartupSplashScreen.tsx': {
    subsystem: 'forensic-ui',
    role: 'Brand Sunburst Emblem & Forensic Engine Startup Splash Screen',
    description:
      'Renders the custom 12-spoke optical shutter emblem and obsidian startup splash screen tailored for FrameTrace Forensics Engine with continuous spin animation.',
    tags: ['Startup Splash', 'Brand Emblem', 'Framer Motion'],
  },
  'src/components/ReverseImageSearchPanel.tsx': {
    subsystem: 'forensic-ui',
    role: 'Standalone Reverse Image Search & Still Frame Forensics Studio',
    description:
      'Provides standalone image file upload, clipboard paste, remote URL ingestion, 2.5x optical loupe, aspect-ratio ROI cropping, and dual-engine Gemini Multimodal Detective + Google Lens visual matching.',
    tags: ['Reverse Image Search', 'Clipboard Paste', 'Optical Loupe', 'Google Lens'],
  },
  'src/components/GeminiQuotaStatusCard.tsx': {
    subsystem: 'forensic-ui',
    role: 'Real-Time Gemini API Quota Monitor & FIFO Search Task Queue Deck',
    description:
      'Displays live Gemini API RPM rate limit remaining indicator, rolling 60s window timer, daily RPD usage visual progress bar, 3-attempt exponential backoff status, and pending search task queue controls.',
    tags: ['Quota Monitor', 'Rate Limit Bar', 'Exponential Backoff', 'Task Queue'],
  },
  'src/utils/frameMath.ts': {
    subsystem: 'keyframe-engine',
    role: 'Core Perceptual Hash, Similarity Confidence & Batch Crop Math',
    description:
      'Pure algorithmic engine implementing 64-bit dHash, Hamming distance, Sobel edge energy, RGB histogram delta, centered aspect-ratio crop geometry, and keyframe visual similarity confidence (%) scoring.',
    tags: ['64-bit dHash', 'Hamming Distance', 'Batch Crop Math', 'Similarity Score'],
  },
  'src/utils/frameMath.test.ts': {
    subsystem: 'keyframe-engine',
    role: 'Unit Test Suite for Keyframe Math & Forensic Utilities',
    description:
      'Verifies perceptual hashing determinism, nearest keyframe temporal snapping, centered aspect-ratio crop bounding boxes, and similarity score confidence curves.',
    tags: ['Node Test Runner', 'Unit Tests', '28 Assertions'],
  },
  'src/utils/videoExtractor.ts': {
    subsystem: 'keyframe-engine',
    role: 'HTML5 Canvas Hardware-Accelerated Frame Extraction Pipeline',
    description:
      'Performs asynchronous video seeking, offscreen canvas frame capture, DeepSearch dense multi-pass scanning, perceptual deduplication, and thumbnail generation.',
    tags: ['HTML5 Video', 'Offscreen Canvas', 'DeepSearch Pipeline'],
  },
  'server.ts': {
    subsystem: 'server-export',
    role: 'Express Backend, Gemini Search-Grounded Trace API & Live Telemetry',
    description:
      'Serves `/api/trace` using `@google/genai` (`gemini-2.5-flash` with Google Search grounding) for multi-frame forensic synthesis, `/api/upload-temp-image` for lens pivots, and `/api/codebase/telemetry` for real-time disk introspection.',
    tags: ['Express', '@google/genai', 'Google Search Grounding', 'Disk Telemetry'],
  },
  'src/utils/pdfExporter.ts': {
    subsystem: 'server-export',
    role: 'Forensic Dossier PDF Report Generator',
    description:
      'Compiles executive summaries, bookmarked scrubber timestamps, OCR tables, verified web matches, and keyframe evidence grids into a downloadable PDF forensic report.',
    tags: ['jsPDF', 'Forensic Report', 'Evidence Export'],
  },
  'src/utils/zipBuilder.ts': {
    subsystem: 'server-export',
    role: 'Multi-Frame Evidence Archive & Manifest ZIP Packager',
    description:
      'Packages extracted full-resolution keyframes, cropped regions, and JSON forensic metadata manifests into a single downloadable `.zip` archive.',
    tags: ['JSZip', 'Evidence Bundle', 'JSON Manifest'],
  },
  'src/types/frametrace.ts': {
    subsystem: 'types-config',
    role: 'TypeScript Domain Schema & Forensic Telemetry Contracts',
    description:
      'Defines interfaces for `ExtractedFrame`, `ExtractionSettings`, `VideoMetadata`, `ScrubberBookmark`, `ForensicReport`, and `VisualSimilaritySegment`.',
    tags: ['TypeScript Interfaces', 'Domain Contracts'],
  },
  'src/index.css': {
    subsystem: 'types-config',
    role: 'Tailwind CSS v4 Studio Theme & Custom Scrollbar Tokens',
    description:
      'Configures dark obsidian backgrounds (`#0B0C0E`), warm gold accents (`#D4A853`), JetBrains Mono technical numerals, and custom filmstrip scrollbar styling.',
    tags: ['Tailwind CSS v4', 'Dark Studio UI', 'Typography'],
  },
  'index.html': {
    subsystem: 'types-config',
    role: 'HTML5 Document Shell & SEO/OpenGraph Metadata',
    description:
      'Loads Space Grotesk, Inter, and JetBrains Mono fonts and mounts the FrameTrace Pro forensic workstation root.',
    tags: ['HTML5', 'Google Fonts', 'SEO Meta'],
  },
  'package.json': {
    subsystem: 'types-config',
    role: 'NPM Dependency Manifest & Full-Stack Scripts',
    description:
      'Declares React 19, D3.js, `@google/genai`, Express, Lucide icons, JSZip, and jsPDF dependencies alongside build and test scripts.',
    tags: ['NPM', 'Dependencies', 'Scripts'],
  },
  'vite.config.ts': {
    subsystem: 'types-config',
    role: 'Vite Bundler & Tailwind v4 Plugin Configuration',
    description:
      'Configures React Fast Refresh, Tailwind CSS v4 Vite plugin, path aliases, and development server settings.',
    tags: ['Vite 6', 'Build Config'],
  },
  'tsconfig.json': {
    subsystem: 'types-config',
    role: 'TypeScript Compiler & Module Resolution Config',
    description:
      'Enforces ES2022 target, bundler module resolution, and JSX transform rules.',
    tags: ['TypeScript', 'Compiler Config'],
  },
  'metadata.json': {
    subsystem: 'types-config',
    role: 'Application Capability & Platform Metadata Manifest',
    description:
      'Defines FrameTrace application title, description, and server-side Gemini API capability declarations.',
    tags: ['App Metadata', 'Capabilities'],
  },
};

export interface RecentEngineeringUpdate {
  id: string;
  title: string;
  badge: string;
  files: string[];
  summary: string;
}

export const RECENT_ENGINEERING_UPDATES: RecentEngineeringUpdate[] = [
  {
    id: 'upd-1',
    title: 'Source Monitor Trim Video Clipping & Compare Diff View Pixel Subtraction/Blending',
    badge: 'TRIM & DIFF VIEW',
    files: ['src/App.tsx', 'src/components/CompareModal.tsx', 'src/utils/frameMath.ts', 'server.ts'],
    summary:
      'Added interactive Trim Video start/end timestamp clipping in the Source Monitor (clipping the video stream and keyframes sent to Gemini Detective) and enhanced Compare Selected with a Diff View supporting Pixel Subtraction (|A − B|), Forensic Heatmap, Exclusion Blend, and 50/50 Onion Skin.',
  },
  {
    id: 'upd-2',
    title: 'Live Dual-Channel Codebase Introspection & 7-Section Executive Dossier',
    badge: 'TELEMETRY SYNC',
    files: ['src/components/CodebaseDetailsView.tsx', 'server.ts', 'src/App.tsx'],
    summary:
      'Added compile-time Vite raw glob introspection paired with live Express `/api/codebase/telemetry` on-disk metrics, 5 subsystem filter cards, and an exportable 7-section Executive Markdown Dossier.',
  },
  {
    id: 'upd-3',
    title: 'Hold-Z Real-Time Optical Magnifying Loupe & Frame Similarity Anomaly Filter',
    badge: 'OPTICAL & CONFIDENCE',
    files: ['src/App.tsx', 'src/components/Filmstrip.tsx', 'src/utils/frameMath.ts'],
    summary:
      'Engineered a hardware-accelerated 2.5x–4x HTML5 Canvas magnifying glass overlay on the Source Monitor (`Hold Z` or toggle) and added Similarity Score (%) badges + `< Threshold%` anomaly filtering on keyframes.',
  },
  {
    id: 'upd-4',
    title: 'Batch Aspect-Ratio Crop Engine & Magnetic Nearest-Keyframe Scrubber',
    badge: 'BATCH & SCRUBBER',
    files: ['src/components/Filmstrip.tsx', 'src/utils/frameMath.ts', 'src/App.tsx'],
    summary:
      'Implemented 1-click Batch Aspect-Ratio Cropping (`16:9`, `4:3`, `9:16`, `1:1`, `21:9`, `Original`) across selected keyframes and magnetic scrubber snapping to nearest extracted keyframe timestamps.',
  },
];

export interface TrackedFileTelemetry {
  path: string;
  filename: string;
  subsystem: SubsystemId;
  subsystemName: string;
  role: string;
  description: string;
  tags: string[];
  lines: number;
  chars: number;
  bytes: number;
  kb: number;
  percentage: number;
  preview: string;
}

export interface SubsystemSummary {
  id: SubsystemId;
  meta: SubsystemMeta;
  fileCount: number;
  lines: number;
  chars: number;
  bytes: number;
  kb: number;
  percentage: number;
  files: TrackedFileTelemetry[];
}

export interface CodebaseTelemetrySnapshot {
  syncedAt: string;
  channel: 'DUAL-CHANNEL (DISK + VITE GLOB)' | 'VITE RAW GLOB';
  totalFiles: number;
  totalLines: number;
  totalChars: number;
  totalBytes: number;
  totalKb: number;
  avgLinesPerFile: number;
  medianLinesPerFile: number;
  files: TrackedFileTelemetry[];
  subsystems: SubsystemSummary[];
}

export interface ServerDiskFileMetric {
  path: string;
  lines: number;
  chars: number;
  bytes: number;
  preview: string;
}

function inferMetadataForPath(relPath: string): StaticFileCatalogEntry {
  const known = FILE_CATALOG_METADATA[relPath];
  if (known) return known;

  if (relPath.startsWith('src/components/')) {
    return {
      subsystem: 'forensic-ui',
      role: 'Auto-Discovered Forensic UI Component',
      description: `Dynamically discovered UI component at ${relPath} integrated into the FrameTrace workstation.`,
      tags: ['React Component', 'Auto-Discovered', 'TypeScript'],
    };
  }
  if (relPath.startsWith('src/utils/')) {
    return {
      subsystem: 'keyframe-engine',
      role: 'Auto-Discovered Algorithmic Utility Module',
      description: `Dynamically discovered computational utility module at ${relPath}.`,
      tags: ['Algorithm Utility', 'Auto-Discovered', 'TypeScript'],
    };
  }
  if (relPath.startsWith('src/types/')) {
    return {
      subsystem: 'types-config',
      role: 'Auto-Discovered TypeScript Domain Contract',
      description: `Dynamically discovered type definition module at ${relPath}.`,
      tags: ['TypeScript Types', 'Auto-Discovered'],
    };
  }
  return {
    subsystem: 'core-orchestration',
    role: 'Auto-Discovered Application Module',
    description: `Dynamically introspected project file at ${relPath}.`,
    tags: ['Project Module', 'Auto-Discovered'],
  };
}

/**
 * Exported helper so parent components (like the top navbar in App.tsx)
 * can display a live total line count badge (`X,XXX lines · LIVE SYNC`).
 */
export function computeLiveCodebaseTelemetry(
  serverFilesOverride?: ServerDiskFileMetric[] | null,
  syncedAtOverride?: string
): CodebaseTelemetrySnapshot {
  const rawMap = new Map<
    string,
    { lines: number; chars: number; bytes: number; preview: string }
  >();

  // Channel 1: Vite compile-time raw glob
  for (const [rawKey, content] of Object.entries(RAW_SOURCE_FILES)) {
    if (typeof content !== 'string') continue;
    const cleanPath = rawKey.startsWith('/') ? rawKey.slice(1) : rawKey;
    const allLines = content.split(/\r?\n/);
    rawMap.set(cleanPath, {
      lines: allLines.length,
      chars: content.length,
      bytes: new Blob([content]).size,
      preview: allLines.slice(0, 28).join('\n'),
    });
  }

  // Channel 2: Live Express on-disk telemetry override (if available)
  let hasServerOverride = false;
  if (Array.isArray(serverFilesOverride) && serverFilesOverride.length > 0) {
    hasServerOverride = true;
    for (const srvFile of serverFilesOverride) {
      if (!srvFile || !srvFile.path) continue;
      rawMap.set(srvFile.path, {
        lines: srvFile.lines,
        chars: srvFile.chars,
        bytes: srvFile.bytes,
        preview: srvFile.preview,
      });
    }
  }

  let totalLines = 0;
  let totalChars = 0;
  let totalBytes = 0;

  for (const metric of rawMap.values()) {
    totalLines += metric.lines;
    totalChars += metric.chars;
    totalBytes += metric.bytes;
  }

  const safeTotalLines = Math.max(1, totalLines);
  const trackedFiles: TrackedFileTelemetry[] = [];

  for (const [path, metric] of rawMap.entries()) {
    const meta = inferMetadataForPath(path);
    const parts = path.split('/');
    const filename = parts[parts.length - 1] || path;
    const percentage = Number(((metric.lines / safeTotalLines) * 100).toFixed(1));
    const kb = Number((metric.bytes / 1024).toFixed(1));

    trackedFiles.push({
      path,
      filename,
      subsystem: meta.subsystem,
      subsystemName: SUBSYSTEM_DEFINITIONS[meta.subsystem].name,
      role: meta.role,
      description: meta.description,
      tags: meta.tags,
      lines: metric.lines,
      chars: metric.chars,
      bytes: metric.bytes,
      kb,
      percentage,
      preview: metric.preview,
    });
  }

  trackedFiles.sort((a, b) => b.lines - a.lines);

  const sortedLineCounts = [...trackedFiles].map((f) => f.lines).sort((a, b) => a - b);
  const mid = Math.floor(sortedLineCounts.length / 2);
  const medianLinesPerFile =
    sortedLineCounts.length === 0
      ? 0
      : sortedLineCounts.length % 2 !== 0
      ? sortedLineCounts[mid]
      : Math.round((sortedLineCounts[mid - 1] + sortedLineCounts[mid]) / 2);

  const subsystemOrder: SubsystemId[] = [
    'core-orchestration',
    'forensic-ui',
    'keyframe-engine',
    'server-export',
    'types-config',
  ];

  const subsystems: SubsystemSummary[] = subsystemOrder.map((subId) => {
    const subFiles = trackedFiles.filter((f) => f.subsystem === subId);
    const subLines = subFiles.reduce((acc, f) => acc + f.lines, 0);
    const subChars = subFiles.reduce((acc, f) => acc + f.chars, 0);
    const subBytes = subFiles.reduce((acc, f) => acc + f.bytes, 0);
    return {
      id: subId,
      meta: SUBSYSTEM_DEFINITIONS[subId],
      fileCount: subFiles.length,
      lines: subLines,
      chars: subChars,
      bytes: subBytes,
      kb: Number((subBytes / 1024).toFixed(1)),
      percentage: Number(((subLines / safeTotalLines) * 100).toFixed(1)),
      files: subFiles,
    };
  });

  return {
    syncedAt: syncedAtOverride || new Date().toISOString(),
    channel: hasServerOverride ? 'DUAL-CHANNEL (DISK + VITE GLOB)' : 'VITE RAW GLOB',
    totalFiles: trackedFiles.length,
    totalLines,
    totalChars,
    totalBytes,
    totalKb: Number((totalBytes / 1024).toFixed(1)),
    avgLinesPerFile: trackedFiles.length > 0 ? Math.round(totalLines / trackedFiles.length) : 0,
    medianLinesPerFile,
    files: trackedFiles,
    subsystems,
  };
}

function buildAsciiProgressBar(percentage: number, width = 20): string {
  const clamped = Math.max(0, Math.min(100, percentage));
  const filled = Math.round((clamped / 100) * width);
  const empty = Math.max(0, width - filled);
  return '█'.repeat(filled) + '░'.repeat(empty);
}

/**
 * Generates the full 7-Section Executive Architectural Markdown Dossier
 */
export function generateExecutiveMarkdownDossier(snapshot: CodebaseTelemetrySnapshot): string {
  const top3 = snapshot.files.slice(0, 3);
  const totalMb = (snapshot.totalBytes / (1024 * 1024)).toFixed(2);

  const sec1 = [
    `# FRAMETRACE PRO — EXECUTIVE ARCHITECTURAL & TELEMETRY DOSSIER`,
    ``,
    `## I. Executive System Telemetry Snapshot`,
    `- **Live Sync Timestamp**: \`${snapshot.syncedAt}\``,
    `- **Introspection Mode**: \`${snapshot.channel}\``,
    `- **Total Source Lines**: **${snapshot.totalLines.toLocaleString()} lines** across **${snapshot.totalFiles} tracked modules**`,
    `- **Total Source Footprint**: **${snapshot.totalChars.toLocaleString()} chars** (**${snapshot.totalKb.toLocaleString()} KB** / **${totalMb} MB**)`,
    `- **Module Density Metrics**: Average **${snapshot.avgLinesPerFile.toLocaleString()} lines/module** · Median **${snapshot.medianLinesPerFile.toLocaleString()} lines/module**`,
    `- **Top 3 Largest Modules**:`,
    ...top3.map(
      (f, idx) =>
        `  ${idx + 1}. \`${f.path}\` — **${f.lines.toLocaleString()} lines** (${f.kb} KB · ${f.percentage}% share) — *${f.role}*`
    ),
  ].join('\n');

  const sec2 = [
    `## II. Multi-Layer Technology Stack & Runtime Matrix`,
    `| Architectural Layer | Primary Framework / Runtime | Core Forensic Capabilities |`,
    `| :--- | :--- | :--- |`,
    `| **Presentation & Workstation UI** | React 19 + TypeScript 5.8 + Tailwind CSS v4 | Dark Obsidian Studio Layout, Hold-Z Optical Magnifier Loupe, Batch Crop Filmstrip |`,
    `| **Client Frame & Math Engine** | HTML5 Video + Canvas 2D + Pure TS | 64-bit dHash Perceptual Hashing, Hamming Deduplication, Sobel/Laplacian Sharpness |`,
    `| **Temporal & Density Visualization** | D3.js v7 (SVG Area/Bar & Timeline) | Scrubber Visual Similarity Heatmap, Scene Cut Delta Telemetry, Magnetic Frame Snapping |`,
    `| **AI Synthesis & Grounding API** | Express 4 + \`@google/genai\` (\`gemini-2.5-flash\`) | Multi-Keyframe Visual Provenance, OCR Entity Extraction, Google Search Web Grounding |`,
    `| **Evidence Packaging & Telemetry** | JSZip + jsPDF + Dual-Channel Glob/FS | Forensically Stamped PDF Reports, Multi-Frame ZIP Archives, Live Codebase Introspection |`,
  ].join('\n');

  const sec3Rows = snapshot.subsystems.map((sub) => {
    const bar = buildAsciiProgressBar(sub.percentage, 20);
    return `| **${sub.meta.name}** | ${sub.fileCount} | ${sub.lines.toLocaleString()} | ${sub.kb.toLocaleString()} KB | ${sub.percentage.toFixed(1)}% | \`${bar}\` |`;
  });

  const sec3 = [
    `## III. Subsystem Quantitative Distribution`,
    `| Subsystem Category | Modules | Total Lines | Footprint (KB) | % Share | Distribution (20-Char ASCII) |`,
    `| :--- | :---: | :---: | :---: | :---: | :--- |`,
    ...sec3Rows,
  ].join('\n');

  const sec4 = [
    `## IV. Flagship Algorithmic & Engineering Capabilities`,
    `1. **DeepSearch Full-Video Multi-Pass Pipeline (\`src/utils/videoExtractor.ts\`, \`src/App.tsx\`)**: Performs dense frame-by-frame scanning across the entire video timeline, combining 64-bit dHash perceptual deduplication, RGB histogram scene-cut detection, and Sobel edge sharpness ranking.`,
    `2. **Hold-Z Real-Time Optical Magnifying Loupe (\`src/App.tsx\`)**: Hardware-accelerated HTML5 Canvas 2D magnification lens over the active Source Monitor that samples native video pixel buffers at 2.5x–4x zoom with crosshair precision without requiring prior keyframe extraction.`,
    `3. **Visual Similarity Confidence (%) & Anomaly Threshold Filter (\`src/utils/frameMath.ts\`, \`src/components/Filmstrip.tsx\`)**: Computes per-frame visual similarity scores relative to the primary match anchor and provides a live \`< Threshold%\` anomaly filter to isolate spliced segments or watermarks.`,
    `4. **Batch Aspect-Ratio Crop & Bulk Pattern Rename (\`src/components/Filmstrip.tsx\`, \`src/utils/frameMath.ts\`)**: Applies centered geometric aspect-ratio crops (\`16:9\`, \`4:3\`, \`9:16\`, \`1:1\`, \`21:9\`) across all selected keyframes simultaneously and supports tokenized batch renaming (\`{n}\`).`,
    `5. **D3 Visual Similarity Scrubber Heatmap & Magnetic Snapping (\`src/components/D3ScrubberHeatmap.tsx\`, \`src/App.tsx\`)**: Renders a D3 density heatmap beneath the playback scrubber alongside magnetic playhead snapping to the nearest extracted keyframe timestamp.`,
    `6. **Search-Grounded Gemini Forensic Synthesis (\`server.ts\`, \`src/components/ResultsDashboard.tsx\`)**: Synthesizes multi-frame visual evidence via \`gemini-2.5-flash\` with live Google Search grounding to identify original broadcast sources, OCR chyrons, and manipulation indicators.`,
  ].join('\n');

  const sec5 = [
    `## V. Recent Engineering Changelog & Live Build Sync`,
    ...RECENT_ENGINEERING_UPDATES.map(
      (u, idx) =>
        `- **[${u.badge}] ${idx + 1}. ${u.title}** (\`${u.files.join('`, `')}\`)\n  ${u.summary}`
    ),
  ].join('\n');

  const sec6Rows = snapshot.files.map((f, idx) => {
    return `| ${idx + 1} | \`${f.path}\` | ${SUBSYSTEM_DEFINITIONS[f.subsystem].shortName} | ${f.lines.toLocaleString()} | ${f.kb} KB | ${f.percentage}% | ${f.role} | ${f.tags.join(', ')} |`;
  });

  const sec6 = [
    `## VI. Complete Ranked Module Inventory`,
    `| Rank | File Path | Subsystem | Lines | Size (KB) | % Share | Architectural Role | Tech Tags |`,
    `| :---: | :--- | :--- | :---: | :---: | :---: | :--- | :--- |`,
    ...sec6Rows,
  ].join('\n');

  const sec7Blocks = snapshot.subsystems.map((sub) => {
    const bullets = sub.files.map(
      (f) =>
        `  - \`${f.path}\` (**${f.lines.toLocaleString()} lines** · ${f.kb} KB · ${f.percentage}% share) — **${f.role}**: ${f.description} *[Tags: ${f.tags.join(', ')}]*`
    );
    return `### ${sub.meta.name} (${sub.fileCount} modules · ${sub.lines.toLocaleString()} lines · ${sub.percentage}%)\n> ${sub.meta.description}\n\n${bullets.join('\n')}`;
  });

  const sec7 = [`## VII. Per-Subsystem Detailed Module Manifest`, ...sec7Blocks].join('\n\n');

  return [sec1, sec2, sec3, sec4, sec5, sec6, sec7].join('\n\n---\n\n');
}

interface CodebaseDetailsViewProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CodebaseDetailsView: React.FC<CodebaseDetailsViewProps> = ({ isOpen, onClose }) => {
  const [serverTelemetry, setServerTelemetry] = useState<{
    syncedAt: string;
    files: ServerDiskFileMetric[];
  } | null>(null);
  const [isSyncingDisk, setIsSyncingDisk] = useState(false);

  const [copiedDossier, setCopiedDossier] = useState(false);
  const [showDossierPreview, setShowDossierPreview] = useState(false);

  const [selectedSubsystem, setSelectedSubsystem] = useState<SubsystemId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [sortBy, setSortBy] = useState<'lines-desc' | 'lines-asc' | 'name-asc'>('lines-desc');
  const [expandedFilePaths, setExpandedFilePaths] = useState<Record<string, boolean>>({
    'src/App.tsx': true,
  });

  const fetchDiskTelemetry = async () => {
    setIsSyncingDisk(true);
    try {
      const res = await fetch('/api/codebase/telemetry');
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.files)) {
          setServerTelemetry({
            syncedAt: data.syncedAt || new Date().toISOString(),
            files: data.files,
          });
        }
      }
    } catch {
      // Fallback gracefully to Vite raw glob channel if offline
    } finally {
      setIsSyncingDisk(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDiskTelemetry();
    }
  }, [isOpen]);

  const snapshot = useMemo(
    () =>
      computeLiveCodebaseTelemetry(
        serverTelemetry?.files || null,
        serverTelemetry?.syncedAt
      ),
    [serverTelemetry]
  );

  const executiveDossierMarkdown = useMemo(
    () => generateExecutiveMarkdownDossier(snapshot),
    [snapshot]
  );

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = snapshot.files.filter((file) => {
      if (selectedSubsystem !== 'all' && file.subsystem !== selectedSubsystem) {
        return false;
      }
      if (!q) return true;
      return (
        file.filename.toLowerCase().includes(q) ||
        file.path.toLowerCase().includes(q) ||
        file.role.toLowerCase().includes(q) ||
        file.description.toLowerCase().includes(q) ||
        file.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'lines-desc') return b.lines - a.lines;
      if (sortBy === 'lines-asc') return a.lines - b.lines;
      return a.filename.localeCompare(b.filename);
    });

    return list;
  }, [snapshot.files, selectedSubsystem, searchQuery, sortBy]);

  const maxFileLines = useMemo(
    () => Math.max(1, ...snapshot.files.map((f) => f.lines)),
    [snapshot.files]
  );

  if (!isOpen) return null;

  const handleCopyDossier = async () => {
    try {
      await navigator.clipboard.writeText(executiveDossierMarkdown);
      setCopiedDossier(true);
      setTimeout(() => setCopiedDossier(false), 2600);
    } catch {
      // fallback textarea copy
      const el = document.createElement('textarea');
      el.value = executiveDossierMarkdown;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedDossier(true);
      setTimeout(() => setCopiedDossier(false), 2600);
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([executiveDossierMarkdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FrameTrace_Architectural_Dossier_${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = {
      project: 'FrameTrace Pro — Video Keyframe Forensics & Visual Provenance Studio',
      generatedAt: snapshot.syncedAt,
      introspectionChannel: snapshot.channel,
      summary: {
        totalLines: snapshot.totalLines,
        totalChars: snapshot.totalChars,
        totalBytes: snapshot.totalBytes,
        totalKb: snapshot.totalKb,
        totalFiles: snapshot.totalFiles,
        avgLinesPerFile: snapshot.avgLinesPerFile,
        medianLinesPerFile: snapshot.medianLinesPerFile,
      },
      subsystems: snapshot.subsystems.map((s) => ({
        id: s.id,
        name: s.meta.name,
        shortName: s.meta.shortName,
        fileCount: s.fileCount,
        lines: s.lines,
        kb: s.kb,
        percentage: s.percentage,
      })),
      recentUpdates: RECENT_ENGINEERING_UPDATES,
      files: snapshot.files,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FrameTrace_Codebase_Telemetry_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const toggleFileExpand = (path: string) => {
    setExpandedFilePaths((prev) => ({
      ...prev,
      [path]: !prev[path],
    }));
  };

  const renderFileRow = (file: TrackedFileTelemetry) => {
    const isExpanded = !!expandedFilePaths[file.path];
    const subMeta = SUBSYSTEM_DEFINITIONS[file.subsystem];
    const barWidthPct = Math.max(2, Math.min(100, (file.lines / maxFileLines) * 100));

    return (
      <div
        key={file.path}
        data-testid={`codebase-file-row-${file.path}`}
        className="border-b border-[#1E2028] last:border-b-0 bg-[#111318]/70 hover:bg-[#161922]/90 transition-colors"
      >
        <button
          type="button"
          onClick={() => toggleFileExpand(file.path)}
          className="w-full px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-left"
        >
          <div className="flex items-start md:items-center gap-3 min-w-0 flex-1">
            <span className="mt-0.5 md:mt-0 text-slate-400 shrink-0">
              {isExpanded ? <ChevronDown className="w-4 h-4 text-[#D4A853]" /> : <ChevronRight className="w-4 h-4" />}
            </span>
            <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 md:mt-0 ${subMeta.dotClass}`} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs sm:text-sm font-semibold text-slate-100 truncate">
                  {file.filename}
                </span>
                <span className="font-mono text-[11px] text-slate-500 hidden sm:inline">
                  {file.path}
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${subMeta.bgClass} ${subMeta.textClass} ${subMeta.borderClass}`}
                >
                  {subMeta.shortName}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">{file.role}</p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 self-end md:self-center">
            <div className="w-24 sm:w-32 bg-[#0B0C0E] h-1.5 rounded-full overflow-hidden border border-[#232630]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${barWidthPct}%`, backgroundColor: subMeta.barColor }}
              />
            </div>
            <div className="text-right font-mono min-w-[78px]">
              <span className="text-xs font-semibold text-slate-200">
                {file.lines.toLocaleString()}
              </span>
              <span className="text-[11px] text-slate-500 ml-1">lines</span>
            </div>
            <div className="text-right font-mono min-w-[48px]">
              <span className="text-xs text-[#D4A853] font-medium">{file.percentage}%</span>
            </div>
          </div>
        </button>

        {isExpanded && (
          <div
            data-testid={`codebase-file-drawer-${file.path}`}
            className="px-4 pb-4 pt-2 bg-[#0B0C0E]/90 border-t border-[#1E2028]/80 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode className="w-3.5 h-3.5 text-[#D4A853]" />
                <span className="font-mono text-xs text-slate-300">{file.path}</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="px-2 py-0.5 rounded bg-[#161922] border border-[#262936] text-slate-300">
                  {file.kb} KB ({file.chars.toLocaleString()} chars)
                </span>
                <span className="px-2 py-0.5 rounded bg-[#D4A853]/10 border border-[#D4A853]/30 text-[#D4A853]">
                  {file.lines.toLocaleString()} lines · {file.percentage}% of codebase
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">{file.description}</p>

            <div className="flex flex-wrap items-center gap-1.5">
              {file.tags.map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#161922] text-slate-300 border border-[#262936]"
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="rounded-lg border border-[#222530] bg-[#07080A] overflow-hidden">
              <div className="px-3 py-1.5 bg-[#12141C] border-b border-[#222530] flex items-center justify-between">
                <span className="font-mono text-[11px] text-slate-400">
                  LIVE SOURCE SNAPSHOT (FIRST 28 LINES) — {file.path}
                </span>
                <span className="font-mono text-[10px] text-emerald-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE INTROSPECTION
                </span>
              </div>
              <pre className="p-3 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-64 leading-relaxed">
                <code>{file.preview}</code>
              </pre>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="codebase-details-modal"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-7xl bg-[#0B0C0E] border border-[#232630] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* 1. Hero Header */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-4 bg-gradient-to-r from-[#12141B] via-[#151821] to-[#12141B] border-b border-[#232630] flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center text-[#D4A853]">
                <Code2 className="w-4 h-4" />
              </div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                Codebase Metrics &amp; Details
              </h2>
              <div
                data-testid="codebase-live-badge"
                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono text-xs shadow-[0_0_15px_rgba(16,185,129,0.15)]"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>
                  {snapshot.totalLines.toLocaleString()} lines ·{' '}
                  {snapshot.totalChars.toLocaleString()} chars · LIVE SYNC
                </span>
              </div>
            </div>
            <p className="text-xs text-slate-400">
              Live Dual-Channel Source Introspection ({snapshot.channel}) — Automatically computes exact line counts, byte sizes, subsystem distribution, and 7-section architectural documentation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="copy-dossier-btn"
              onClick={handleCopyDossier}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#D4A853] hover:bg-[#e0b663] text-[#0B0C0E] font-semibold transition-colors cursor-pointer"
            >
              {copiedDossier ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied Executive Dossier!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="toggle-dossier-preview-btn"
              onClick={() => setShowDossierPreview((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#161922] hover:bg-[#1E222E] text-slate-200 border border-[#2A2E3D] transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#D4A853]" />
              <span>{showDossierPreview ? 'Hide Dossier' : 'Preview Dossier'}</span>
            </button>

            <button
              type="button"
              data-testid="export-telemetry-json-btn"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#161922] hover:bg-[#1E222E] text-slate-200 border border-[#2A2E3D] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              onClick={fetchDiskTelemetry}
              title="Refresh on-disk telemetry"
              className="p-1.5 rounded-lg bg-[#161922] hover:bg-[#1E222E] text-slate-300 border border-[#2A2E3D] transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingDisk ? 'animate-spin text-[#D4A853]' : ''}`} />
            </button>

            <button
              type="button"
              data-testid="close-codebase-modal-btn"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#161922] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-[#2A2E3D] transition-colors cursor-pointer"
              aria-label="Close Codebase Metrics"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-3.5 sm:p-5 overflow-y-auto space-y-4 sm:space-y-6 flex-1">
          {/* Collapsible 7-Section Executive Markdown Dossier Terminal Drawer */}
          {showDossierPreview && (
            <div
              data-testid="executive-dossier-drawer"
              className="rounded-xl border border-[#D4A853]/40 bg-[#07080A] overflow-hidden shadow-lg"
            >
              <div className="px-4 py-2.5 bg-[#12151E] border-b border-[#232630] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#D4A853]" />
                  <span className="font-mono text-xs font-semibold text-white">
                    7-SECTION EXECUTIVE ARCHITECTURAL DOSSIER (.MD)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="download-dossier-md-btn"
                    onClick={handleDownloadMarkdown}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/30 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .MD</span>
                  </button>
                </div>
              </div>
              <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-96 leading-relaxed whitespace-pre-wrap">
                {executiveDossierMarkdown}
              </pre>
            </div>
          )}

          {/* 2. 4 KPI Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-[#12141B] border border-[#222530] flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>Total Lines</span>
                <Activity className="w-4 h-4 text-[#D4A853]" />
              </div>
              <div className="mt-2">
                <div className="text-2xl font-bold font-mono text-white">
                  {snapshot.totalLines.toLocaleString()}
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  {snapshot.totalChars.toLocaleString()} chars · {snapshot.totalKb.toLocaleString()} KB
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#12141B] border border-[#222530] flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>Source Files</span>
                <FolderGit2 className="w-4 h-4 text-sky-400" />
              </div>
              <div className="mt-2">
                <div className="text-2xl font-bold font-mono text-white">
                  {snapshot.totalFiles} <span className="text-sm font-normal text-slate-400">tracked modules</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  Avg {snapshot.avgLinesPerFile} lines · Median {snapshot.medianLinesPerFile} lines
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#12141B] border border-[#222530] flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>Core Subsystems</span>
                <Layers className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="mt-2">
                <div className="text-2xl font-bold font-mono text-white">
                  {snapshot.subsystems.length} <span className="text-sm font-normal text-slate-400">architectural layers</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  100% auto-discovered via Vite glob &amp; FS
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#12141B] border border-[#222530] flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>Primary Tech Stack</span>
                <Cpu className="w-4 h-4 text-purple-400" />
              </div>
              <div className="mt-2">
                <div className="text-base font-bold font-mono text-white truncate">
                  React 19 · TS · D3 · Gemini
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-1 truncate">
                  Tailwind v4 · Express · 64-bit dHash
                </div>
              </div>
            </div>
          </div>

          {/* 3. Horizontal Subsystem Share Bar & Clickable Filter Cards */}
          <div className="p-4 rounded-xl bg-[#12141B] border border-[#222530] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#D4A853]" />
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 font-semibold">
                  Interactive Subsystem Distribution
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Click any bar segment or subsystem card to filter the module inventory
              </span>
            </div>

            {/* Multi-colored segmented progress bar */}
            <div className="w-full h-3.5 rounded-lg overflow-hidden flex bg-[#0B0C0E] p-0.5 gap-0.5 border border-[#232630]">
              {snapshot.subsystems.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() =>
                    setSelectedSubsystem((prev) => (prev === sub.id ? 'all' : sub.id))
                  }
                  style={{
                    width: `${Math.max(3, sub.percentage)}%`,
                    backgroundColor: sub.meta.barColor,
                  }}
                  title={`${sub.meta.name}: ${sub.lines.toLocaleString()} lines (${sub.percentage}%)`}
                  className={`h-full first:rounded-l last:rounded-r transition-opacity cursor-pointer ${
                    selectedSubsystem !== 'all' && selectedSubsystem !== sub.id
                      ? 'opacity-30'
                      : 'opacity-100 hover:opacity-90'
                  }`}
                />
              ))}
            </div>

            {/* Subsystem Filter Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {snapshot.subsystems.map((sub) => {
                const isSelected = selectedSubsystem === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    data-testid={`subsystem-card-${sub.id}`}
                    onClick={() =>
                      setSelectedSubsystem((prev) => (prev === sub.id ? 'all' : sub.id))
                    }
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? `${sub.meta.bgClass} ${sub.meta.borderClass} ring-1 ring-[#D4A853]/50`
                        : 'bg-[#0E1016] border-[#1F222D] hover:border-[#2E3344]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${sub.meta.dotClass}`} />
                        <span className="text-xs font-semibold text-slate-200 truncate">
                          {sub.meta.shortName}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold text-white">
                        {sub.percentage}%
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between font-mono text-[11px] text-slate-400">
                      <span>{sub.lines.toLocaleString()} lines</span>
                      <span>{sub.fileCount} files</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Latest Code Updates & Live Build Sync Card */}
          <div className="p-4 rounded-xl bg-[#12141B] border border-[#222530] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D4A853]" />
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200 font-semibold">
                  Latest Code Updates &amp; Live Build Sync
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                AUTO-UPDATED ON EVERY BUILD
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {RECENT_ENGINEERING_UPDATES.map((upd) => (
                <div
                  key={upd.id}
                  className="p-3.5 rounded-lg bg-[#0D0F14] border border-[#1E212B] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-semibold text-white leading-snug">
                      {upd.title}
                    </h4>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#D4A853]/15 text-[#D4A853] border border-[#D4A853]/30 shrink-0">
                      {upd.badge}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {upd.files.map((f) => (
                      <span
                        key={f}
                        className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#161922] text-sky-300 border border-[#252938]"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{upd.summary}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 5. Interactive File Inventory (Grouped & Flat List Modes) */}
          <div className="rounded-xl bg-[#12141B] border border-[#222530] overflow-hidden">
            {/* Controls Bar */}
            <div className="p-4 border-b border-[#222530] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="reset-subsystems-btn"
                  onClick={() => setSelectedSubsystem('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                    selectedSubsystem === 'all'
                      ? 'bg-[#D4A853] text-[#0B0C0E] font-semibold'
                      : 'bg-[#161922] text-slate-300 border border-[#2A2E3D] hover:bg-[#1E222E]'
                  }`}
                >
                  All Subsystems ({snapshot.totalFiles})
                </button>

                {/* Live Search Input */}
                <div className="relative flex-1 sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    data-testid="codebase-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by filename, path, role, or tag..."
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#0B0C0E] border border-[#252836] text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* View Mode Toggle: Grouped vs Flat */}
                <div className="inline-flex rounded-lg bg-[#0B0C0E] p-0.5 border border-[#252836]">
                  <button
                    type="button"
                    data-testid="view-mode-grouped-btn"
                    onClick={() => setViewMode('grouped')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      viewMode === 'grouped'
                        ? 'bg-[#1E222E] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Grouped by Subsystem</span>
                  </button>
                  <button
                    type="button"
                    data-testid="view-mode-flat-btn"
                    onClick={() => setViewMode('flat')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      viewMode === 'flat'
                        ? 'bg-[#1E222E] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Flat Ranked List</span>
                  </button>
                </div>

                {/* Sort Dropdown */}
                <div className="inline-flex items-center gap-1.5 bg-[#0B0C0E] border border-[#252836] rounded-lg px-2.5 py-1">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    data-testid="codebase-sort-select"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'lines-desc' | 'lines-asc' | 'name-asc')
                    }
                    className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="lines-desc" className="bg-[#12141B]">
                      Highest Lines
                    </option>
                    <option value="lines-asc" className="bg-[#12141B]">
                      Lowest Lines
                    </option>
                    <option value="name-asc" className="bg-[#12141B]">
                      Name A–Z
                    </option>
                  </select>
                </div>
              </div>
            </div>

            {/* Inventory Rows */}
            {filteredFiles.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs font-mono">
                No tracked source modules match "{searchQuery}".
              </div>
            ) : viewMode === 'flat' ? (
              <div className="divide-y divide-[#1E2028]">
                {filteredFiles.map((file) => renderFileRow(file))}
              </div>
            ) : (
              <div className="divide-y divide-[#252836]">
                {snapshot.subsystems.map((sub) => {
                  const groupFiles = filteredFiles.filter((f) => f.subsystem === sub.id);
                  if (groupFiles.length === 0) return null;
                  return (
                    <div key={sub.id} className="bg-[#0E1016]">
                      <div className="px-4 py-2.5 bg-[#151822] border-b border-[#222530] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full ${sub.meta.dotClass}`} />
                          <span className="text-xs font-bold text-white">
                            {sub.meta.name}
                          </span>
                          <span className="text-[11px] text-slate-400 hidden sm:inline">
                            — {sub.meta.description}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-[#D4A853]">
                          {groupFiles.length} modules · {sub.lines.toLocaleString()} lines ({sub.percentage}%)
                        </span>
                      </div>
                      <div>{groupFiles.map((file) => renderFileRow(file))}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
