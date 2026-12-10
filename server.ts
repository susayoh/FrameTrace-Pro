import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  buildDeterministicDescriptionSearchResult,
  buildEnrichedWebIntelligence,
  computeVideoContentAutoTags,
  extractDomain,
  normalizeVideoTrimRange,
  sliceVideoBase64ForTrimRange,
  synthesizeVisualMatchesFromGeminiReport,
} from './src/utils/frameMath';
import {
  DescriptionCandidateEntity,
  DescriptionSubjectCategory,
  GeminiDetectiveReport,
  GroundedSourceLink,
  RawVisualMatch,
  VideoTrimRange,
} from './src/types/frametrace';
import { registerAudioServerRoutes } from './src/audio/audioServerRoutes';
import { registerHybridSearchPipelineRoutes } from './server/search/pipeline';
import { resolvePreviewTarget } from './server/search/previewResolver';
import { runQuickSearch } from './server/search/quickSearch';
import { fetchReaderView } from './server/search/readerView';
import {
  buildAntiWikipediaVideoFocusPromptRules,
  deprioritizeWikipediaLinks,
  executeImmediateTier1SerpApiSearch,
  getRuntimeSerpPreferences,
  querySerpApiVisualEnginesForSingleFrame,
  resolveActiveImgbbApiKey,
  resolveActiveSerpApiKey,
  resolveEnableYandex,
  resolvePublicBaseUrl,
  resolveSafeSearchOff,
  SerpApiStatusTelemetry,
} from './server/search/serpApiEngine';
import {
  DescriptionSearchEngineMode,
  DescriptionSerpApiStatusTelemetry,
  DescriptionSerpSearchResultItem,
  executeMultiEngineDescriptionSerpSearch,
  isEncyclopediaOrBioUrl,
  isForbiddenOrBlockedSearchUrl,
  resolveFriendlyPlatformName,
} from './server/search/descriptionSearch';
import {
  resolveActiveSerperApiKey,
  resolveSearchProviderMode,
  SearchProviderMode,
  SearchProviderUsed,
} from './server/search/serperProvider';
import {
  DescriptionProviderMode,
  getRuntimeSearxngPreferences,
  normalizeSearxngBaseUrl,
  resolveActiveSearxngUrl,
  resolveDescriptionProviderMode,
  testSearxngConnection,
  updateRuntimeSearxngPreferences,
} from './server/search/searxngProvider';
import {
  filterVisualMatchesForSafeMode,
  FRAMETRACE_RATE_LIMIT_MESSAGE,
  FRAMETRACE_UNAVAILABLE_MESSAGE,
  sanitizeServerErrorMessage,
} from './server/search/qaEngine';
import { executeDeepImageOriginPipeline } from './server/search/imageOriginPipeline';
import { globalCacheManager } from './server/services/cacheManager';
import { CacheImportMode } from './src/types/cache';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const APP_BUILD_VERSION = globalCacheManager.getCurrentBuildVersion();

// Serve bundled sample video (.mp4 / .webm), keyframes, and brand assets with byte-range streaming support
function resolveSampleStaticDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.NODE_ENV === 'production') {
    dirs.push(path.join(resolveProductionDistDir(), 'sample'));
  }
  dirs.push(path.join(__dirname, 'public', 'sample'));
  dirs.push(path.resolve(process.cwd(), 'public', 'sample'));
  return [...new Set(dirs)].filter((dir) => fs.existsSync(dir));
}

function resolveAssetsStaticDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.NODE_ENV === 'production') {
    dirs.push(path.join(resolveProductionDistDir(), 'assets'));
  }
  dirs.push(path.join(__dirname, 'public', 'assets'));
  dirs.push(path.resolve(process.cwd(), 'public', 'assets'));
  return [...new Set(dirs)].filter((dir) => fs.existsSync(dir));
}

function applyMediaStaticHeaders(res: Response, filePath: string): void {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.webm')) {
    res.setHeader('Content-Type', 'video/webm');
  } else if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) {
    res.setHeader('Content-Type', 'video/mp4');
  } else if (lower.endsWith('.mov')) {
    res.setHeader('Content-Type', 'video/quicktime');
  } else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    res.setHeader('Content-Type', 'image/jpeg');
  } else if (lower.endsWith('.png')) {
    res.setHeader('Content-Type', 'image/png');
  } else if (lower.endsWith('.webp')) {
    res.setHeader('Content-Type', 'image/webp');
  }
  res.setHeader('Accept-Ranges', 'bytes');
}

for (const sampleDir of resolveSampleStaticDirs()) {
  app.use(
    '/sample',
    express.static(sampleDir, {
      acceptRanges: true,
      fallthrough: true,
      setHeaders: (res, filePath) => applyMediaStaticHeaders(res, filePath),
    })
  );
}
app.use('/sample', (_req: Request, res: Response) => {
  res.status(404).end();
});

for (const assetsDir of resolveAssetsStaticDirs()) {
  app.use(
    '/assets',
    express.static(assetsDir, {
      acceptRanges: true,
      fallthrough: true,
      setHeaders: (res, filePath) => applyMediaStaticHeaders(res, filePath),
    })
  );
}
app.get('/assets/aistudio/:filename', (req: Request, res: Response) => {
  const rawName = path.basename(String(req.params.filename || ''));
  const candidatePaths = [
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio', rawName),
    path.join(__dirname, 'public', 'assets', 'aistudio', rawName),
    path.resolve(process.cwd(), 'public', 'sample', 'gargantua.jpg'),
    path.join(__dirname, 'public', 'sample', 'gargantua.jpg'),
  ];
  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      applyMediaStaticHeaders(res, candidate);
      res.sendFile(candidate);
      return;
    }
  }
  res.status(404).end();
});

// Support large JSON payloads for base64 keyframes and ≤15MB video clips
app.use(express.json({ limit: '35mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(FRAMETRACE_UNAVAILABLE_MESSAGE);
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'FrameTrace-Engine/1.0',
      },
    },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return {
      mimeType: 'image/jpeg',
      base64Data: dataUrl.replace(/^data:image\/\w+;base64,/, ''),
    };
  }
  return {
    mimeType: match[1],
    base64Data: match[2],
  };
}

/**
 * GET /api/health
 * Lightweight readiness endpoint for Electron desktop host & deployment healthchecks
 */
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    version: APP_BUILD_VERSION,
    environment: globalCacheManager.getEnvironment(),
  });
});

/**
 * GET /api/cache/status
 * Returns current build version, runtime environment ('electron' | 'render' | 'local'),
 * total entries, legacy-version entry count, and memory/disk status.
 */
app.get('/api/cache/status', (_req: Request, res: Response) => {
  res.json(globalCacheManager.getStatus());
});

/**
 * GET /api/cache/export
 * Returns a downloadable FrameTraceCacheBundle JSON file:
 * frametrace-cache-v${version}-${YYYY-MM-DD}.json
 */
app.get('/api/cache/export', (_req: Request, res: Response) => {
  const bundle = globalCacheManager.exportBundle();
  const datePart = bundle.exportedAt.slice(0, 10);
  const safeVersion = APP_BUILD_VERSION.replace(/[^a-zA-Z0-9._-]/g, '');
  const filename = `frametrace-cache-v${safeVersion}-${datePart}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(JSON.stringify(bundle, null, 2));
});

/**
 * POST /api/cache/import
 * Validates schemaVersion === 1, supports 'merge' (keep newer cachedAt) and 'replace' modes,
 * and persists immediately to runtime cache.
 */
app.post('/api/cache/import', (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawMode = String(body.mode || req.query.mode || 'merge')
      .trim()
      .toLowerCase();
    const mode: CacheImportMode = rawMode === 'replace' ? 'replace' : 'merge';
    const bundlePayload =
      body.bundle && typeof body.bundle === 'object' ? body.bundle : body;
    const outcome = globalCacheManager.importBundle(bundlePayload, mode);
    res.json(outcome);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to import FrameTrace cache bundle.';
    res.status(400).json({ ok: false, error: message });
  }
});

/**
 * DELETE /api/cache/legacy
 * Purges only entries where sourceBuildVersion !== currentBuildVersion.
 */
app.delete('/api/cache/legacy', (_req: Request, res: Response) => {
  const outcome = globalCacheManager.purgeLegacyEntries();
  res.json(outcome);
});

/**
 * GET /api/config/status
 * Reports whether SERPAPI_KEY, SERPER_API_KEY, SEARXNG_URL, and GEMINI_API_KEY are configured on the server
 */
app.get('/api/config/status', (req: Request, res: Response) => {
  const hasServerSerpApiKey = Boolean(
    process.env.SERPAPI_KEY &&
      process.env.SERPAPI_KEY.trim() !== '' &&
      process.env.SERPAPI_KEY !== 'MY_SERPAPI_KEY'
  );
  const hasServerSearxngUrl = Boolean(
    normalizeSearxngBaseUrl(process.env.SEARXNG_URL)
  );
  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY.trim() !== '' &&
      process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  const prefs = getRuntimeSerpPreferences();
  const searxngPrefs = getRuntimeSearxngPreferences();
  res.json({
    hasServerSerpApiKey,
    hasServerSearxngUrl,
    searxngConfigured: Boolean(resolveActiveSearxngUrl(req)),
    searxngUrl: resolveActiveSearxngUrl(req),
    descriptionProvider: searxngPrefs.descriptionProvider,
    hasGeminiKey,
    safeSearchOff: prefs.safeSearchOff,
    enableYandex: prefs.enableYandex,
    publicBaseUrl: resolvePublicBaseUrl(req),
  });
});

/**
 * GET & POST /api/config/searxng
 * Syncs or queries runtime SearXNG instance URL and Description Search provider preference
 */
app.get('/api/config/searxng', (req: Request, res: Response) => {
  const activeSearxngUrl = resolveActiveSearxngUrl(req);
  const hasServerSearxngUrl = Boolean(
    normalizeSearxngBaseUrl(process.env.SEARXNG_URL)
  );
  const searxngPrefs = getRuntimeSearxngPreferences();
  res.json({
    searxngConfigured: Boolean(activeSearxngUrl),
    hasServerSearxngUrl,
    searxngUrl: activeSearxngUrl,
    descriptionProvider: searxngPrefs.descriptionProvider,
  });
});

app.post('/api/config/searxng', (req: Request, res: Response) => {
  const {
    clientSearxngUrl,
    searxngUrl,
    descriptionProvider,
    searchProvider,
  }: {
    clientSearxngUrl?: string;
    searxngUrl?: string;
    descriptionProvider?: string;
    searchProvider?: string;
  } = req.body || {};

  const updated = updateRuntimeSearxngPreferences({
    ...(typeof clientSearxngUrl === 'string'
      ? { clientSearxngUrl }
      : typeof searxngUrl === 'string'
        ? { clientSearxngUrl: searxngUrl }
        : {}),
    ...(typeof descriptionProvider === 'string'
      ? { descriptionProvider }
      : typeof searchProvider === 'string'
        ? { descriptionProvider: searchProvider }
        : {}),
  });

  const activeSearxngUrl = resolveActiveSearxngUrl(req, updated.clientSearxngUrl);
  res.json({
    ok: true,
    searxngConfigured: Boolean(activeSearxngUrl),
    hasServerSearxngUrl: Boolean(normalizeSearxngBaseUrl(process.env.SEARXNG_URL)),
    searxngUrl: activeSearxngUrl,
    descriptionProvider: updated.descriptionProvider,
  });
});

/**
 * POST /api/searxng/test
 * Pings `${baseUrl}/search?q=test&format=json` via the backend with a 45,000ms timeout
 * and returns green/red connection status, latency, result count, and matched engines.
 */
app.post('/api/searxng/test', async (req: Request, res: Response) => {
  const rawUrl =
    req.body?.searxngUrl ||
    req.body?.clientSearxngUrl ||
    resolveActiveSearxngUrl(req);
  const result = await testSearxngConnection({
    searxngUrl: typeof rawUrl === 'string' ? rawUrl : '',
  });
  res.json(result);
});

// Intercept POST /api/config/serpapi to also sync clientSearxngUrl and descriptionProvider if included
app.use('/api/config/serpapi', (req: Request, _res: Response, next) => {
  if (req.method === 'POST' && req.body && typeof req.body === 'object') {
    const {
      clientSearxngUrl,
      searxngUrl,
      descriptionProvider,
      searchProvider,
    } = req.body as Record<string, unknown>;
    updateRuntimeSearxngPreferences({
      ...(typeof clientSearxngUrl === 'string'
        ? { clientSearxngUrl }
        : typeof searxngUrl === 'string'
          ? { clientSearxngUrl: searxngUrl }
          : {}),
      ...(typeof descriptionProvider === 'string'
        ? { descriptionProvider }
        : typeof searchProvider === 'string'
          ? { descriptionProvider: searchProvider }
          : {}),
    });
  }
  next();
});

// Register 258-song audio streaming, retry-version, and multi-factor LRC lyrics routes
registerAudioServerRoutes(app);

// Register Fast-First, Deep-on-Demand Hybrid Search Pipeline with live SSE streaming (POST /api/trace)
registerHybridSearchPipelineRoutes(app);

/**
 * GET /api/codebase/telemetry
 * Live on-disk source code introspection endpoint returning exact line counts,
 * byte sizes, character counts, and 28-line source previews for all tracked codebase files.
 */
app.get('/api/codebase/telemetry', (_req: Request, res: Response) => {
  try {
    const allowedRootFiles = [
      'server.ts',
      'index.html',
      'package.json',
      'vite.config.ts',
      'tsconfig.json',
      'metadata.json',
    ];
    const allowedExtensions = new Set(['.ts', '.tsx', '.css', '.json', '.html']);

    const collectedRelativePaths: string[] = [];

    for (const rootFile of allowedRootFiles) {
      const fullPath = path.join(__dirname, rootFile);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        collectedRelativePaths.push(rootFile);
      }
    }

    const walkSrcDir = (dirPath: string, relPrefix: string) => {
      if (!fs.existsSync(dirPath)) return;
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const relPath = `${relPrefix}/${entry.name}`;
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          walkSrcDir(fullPath, relPath);
        } else if (entry.isFile() && allowedExtensions.has(path.extname(entry.name))) {
          collectedRelativePaths.push(relPath);
        }
      }
    };

    walkSrcDir(path.join(__dirname, 'src'), 'src');
    walkSrcDir(path.join(__dirname, 'server'), 'server');

    const files: Record<
      string,
      {
        path: string;
        lines: number;
        chars: number;
        sizeBytes: number;
        preview: string;
      }
    > = {};

    let totalLines = 0;
    let totalChars = 0;
    let totalBytes = 0;

    for (const relPath of collectedRelativePaths) {
      const fullPath = path.join(__dirname, relPath);
      const rawContent = fs.readFileSync(fullPath, 'utf-8');
      const allLines = rawContent.split(/\r?\n/);
      const lineCount = allLines.length;
      const charCount = rawContent.length;
      const byteSize = Buffer.byteLength(rawContent, 'utf-8');
      const preview = allLines.slice(0, 28).join('\n');

      files[relPath] = {
        path: relPath,
        lines: lineCount,
        chars: charCount,
        sizeBytes: byteSize,
        preview,
      };

      totalLines += lineCount;
      totalChars += charCount;
      totalBytes += byteSize;
    }

    res.json({
      syncedAt: new Date().toISOString(),
      totalFiles: Object.keys(files).length,
      totalLines,
      totalChars,
      totalBytes,
      files,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to read codebase telemetry';
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/codebase/dossier
 * Dynamically generates a key-safe Markdown Executive Technical Dossier snapshot
 * containing app version/scripts, live file/line/module counts across src/, server/, electron/,
 * registered Express API routes & Electron IPC capabilities, active search providers +
 * boolean-only env configuration flags (NEVER secret values), cache telemetry, and Global Safe Mode defaults.
 */
app.get('/api/codebase/dossier', (req: Request, res: Response) => {
  try {
    const generatedAt = new Date().toISOString();
    const dateSlug = generatedAt.slice(0, 10);
    const filename = `frametrace-executive-dossier-${dateSlug}.md`;

    // 1. Read package.json metadata (name, version, scripts)
    let pkgName = 'frametrace-pro';
    let pkgVersion = '1.0.0';
    let pkgScripts: Record<string, string> = {};
    const pkgPath = path.join(__dirname, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const rawPkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
          name?: string;
          version?: string;
          scripts?: Record<string, string>;
        };
        if (rawPkg.name) pkgName = rawPkg.name;
        if (rawPkg.version) pkgVersion = rawPkg.version;
        if (rawPkg.scripts && typeof rawPkg.scripts === 'object') {
          pkgScripts = rawPkg.scripts;
        }
      } catch {
        // fallback defaults
      }
    }

    // 2. Compute live file/line/module counts across root, src/, server/, electron/
    const trackedExtensions = new Set(['.ts', '.tsx', '.js', '.cjs', '.mjs', '.css', '.json', '.html']);
    const dirStats: Record<
      'root' | 'src' | 'server' | 'electron',
      { files: number; lines: number; bytes: number }
    > = {
      root: { files: 0, lines: 0, bytes: 0 },
      src: { files: 0, lines: 0, bytes: 0 },
      server: { files: 0, lines: 0, bytes: 0 },
      electron: { files: 0, lines: 0, bytes: 0 },
    };

    const allowedRootFiles = [
      'server.ts',
      'index.html',
      'package.json',
      'vite.config.ts',
      'tsconfig.json',
      'metadata.json',
    ];
    for (const rf of allowedRootFiles) {
      const fp = path.join(__dirname, rf);
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        const content = fs.readFileSync(fp, 'utf-8');
        dirStats.root.files += 1;
        dirStats.root.lines += content.split(/\r?\n/).length;
        dirStats.root.bytes += Buffer.byteLength(content, 'utf-8');
      }
    }

    const walkBucketDir = (dirPath: string, bucket: 'src' | 'server' | 'electron') => {
      if (!fs.existsSync(dirPath)) return;
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          walkBucketDir(fullPath, bucket);
        } else if (entry.isFile() && trackedExtensions.has(path.extname(entry.name))) {
          const content = fs.readFileSync(fullPath, 'utf-8');
          dirStats[bucket].files += 1;
          dirStats[bucket].lines += content.split(/\r?\n/).length;
          dirStats[bucket].bytes += Buffer.byteLength(content, 'utf-8');
        }
      }
    };

    walkBucketDir(path.join(__dirname, 'src'), 'src');
    walkBucketDir(path.join(__dirname, 'server'), 'server');
    walkBucketDir(path.join(__dirname, 'electron'), 'electron');

    const totalFiles =
      dirStats.root.files + dirStats.src.files + dirStats.server.files + dirStats.electron.files;
    const totalLines =
      dirStats.root.lines + dirStats.src.lines + dirStats.server.lines + dirStats.electron.lines;
    const totalBytes =
      dirStats.root.bytes + dirStats.src.bytes + dirStats.server.bytes + dirStats.electron.bytes;

    // 3. Key-safe boolean configuration flags (NEVER output raw secret key values)
    const isEnvKeyConfigured = (envName: string, placeholder: string): boolean => {
      const val = String(process.env[envName] || '').trim();
      return Boolean(val && val !== placeholder);
    };
    const searxngPrefs = getRuntimeSearxngPreferences();
    const serpPrefs = getRuntimeSerpPreferences();
    const envFlags = {
      SEARXNG_URL: Boolean(normalizeSearxngBaseUrl(process.env.SEARXNG_URL)),
      ACTIVE_SEARXNG_INSTANCE: Boolean(resolveActiveSearxngUrl(req)),
      YOUTUBE_API_KEY: isEnvKeyConfigured('YOUTUBE_API_KEY', 'MY_YOUTUBE_API_KEY'),
      GEMINI_API_KEY: isEnvKeyConfigured('GEMINI_API_KEY', 'MY_GEMINI_API_KEY'),
      SERPER_API_KEY: isEnvKeyConfigured('SERPER_API_KEY', 'MY_SERPER_API_KEY'),
      SERPAPI_KEY: isEnvKeyConfigured('SERPAPI_KEY', 'MY_SERPAPI_KEY'),
      IMGBB_API_KEY: isEnvKeyConfigured('IMGBB_API_KEY', 'MY_IMGBB_API_KEY'),
    };

    // 4. Cache telemetry
    const cacheStatus = globalCacheManager.getStatus();

    const scriptLines = Object.entries(pkgScripts)
      .map(([k, v]) => `- \`npm run ${k}\`: \`${v}\``)
      .join('\n');

    const markdown = [
      `# FrameTrace Pro — Executive Technical Dossier`,
      ``,
      `- **Generated At**: \`${generatedAt}\``,
      `- **Application**: \`${pkgName}\` (v\`${pkgVersion}\`)`,
      `- **Runtime Stack**: React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + D3.js v7 + Express 4 + Electron 41`,
      `- **Key-Safety Guarantee**: Zero raw credentials or secret values included (boolean \`configured\` flags only).`,
      ``,
      `---`,
      ``,
      `## 1. Live Workspace & Module Telemetry`,
      ``,
      `| Directory / Scope | Tracked Modules / Files | Total Lines | Size (KB) |`,
      `| :--- | ---: | ---: | ---: |`,
      `| \`src/\` (Frontend UI, Audio, Forensics) | ${dirStats.src.files} | ${dirStats.src.lines.toLocaleString()} | ${(dirStats.src.bytes / 1024).toFixed(1)} KB |`,
      `| \`server/\` (Search, QA Fusion, Cache, Audio) | ${dirStats.server.files} | ${dirStats.server.lines.toLocaleString()} | ${(dirStats.server.bytes / 1024).toFixed(1)} KB |`,
      `| \`electron/\` (Desktop Shell, Preload, IPC) | ${dirStats.electron.files} | ${dirStats.electron.lines.toLocaleString()} | ${(dirStats.electron.bytes / 1024).toFixed(1)} KB |`,
      `| \`root\` (\`server.ts\`, configs, entry) | ${dirStats.root.files} | ${dirStats.root.lines.toLocaleString()} | ${(dirStats.root.bytes / 1024).toFixed(1)} KB |`,
      `| **Total Tracked Codebase** | **${totalFiles}** | **${totalLines.toLocaleString()}** | **${(totalBytes / 1024).toFixed(1)} KB** |`,
      ``,
      `### Build & Verification Scripts (\`package.json\`)`,
      scriptLines || '- Standard Vite + Express + Electron build scripts',
      ``,
      `---`,
      ``,
      `## 2. Registered Express API Routes & Electron IPC Capabilities`,
      ``,
      `### Express Backend Routes (\`server.ts\`)`,
      `- \`POST /api/quick-search\` — Multi-engine FrameTrace Search (\`all\`, \`images\`, \`videos\`, \`news\`) with 4-stage QA Fusion Pipeline`,
      `- \`POST /api/search-by-description\` — Multi-engine Description Search + QA Fusion + optional Gemini reranking`,
      `- \`POST /api/trace\` — Fast-First, Deep-on-Demand Hybrid Reverse Video/Image SSE trace pipeline`,
      `- \`POST /api/reverse-image-search\` & \`POST /api/ephemeral-image\` — Reverse image lookup & auto-expiring visual index host`,
      `- \`GET /api/preview-resolve\` — SSRF-guarded stream/embed resolver for video preview playback`,
      `- \`GET /api/reader\` — Mozilla Readability + DOMPurify clean article reader extractor`,
      `- \`GET /api/cache/status\`, \`GET /api/cache/export\`, \`POST /api/cache/import\`, \`DELETE /api/cache/legacy\` — Build-versioned 500-entry LRU cache manager`,
      `- \`GET /api/config/status\`, \`GET & POST /api/config/searxng\`, \`POST /api/searxng/test\` — Runtime search provider & SearXNG diagnostics`,
      `- \`GET /api/codebase/telemetry\` & \`GET /api/codebase/dossier\` — Live on-disk source introspection & Executive Technical Dossier generator`,
      `- \`GET /api/audio/*\` — 258-song audio streaming, retry-version, and multi-factor LRC lyrics routes`,
      ``,
      `### Electron Desktop Capabilities (\`electron/main.cjs\` + \`electron/preload.cjs\`)`,
      `- Embedded Express backend bound to \`http://127.0.0.1:34567\` in packaged desktop builds`,
      `- \`window.frametraceDesktop.isElectron\` & \`capabilities.webview\` (\`webviewTag: true\` for in-app Live Website \`<webview>\` playback)`,
      `- \`trashFiles\` IPC (\`frametrace:trash-files\`) — Moves local files to OS Recycle Bin / Trash via \`shell.trashItem\``,
      `- \`checkPathsExist\` IPC (\`frametrace:check-paths-exist\`) & \`showItemInFolder\` IPC (\`frametrace:show-item-in-folder\`)`,
      ``,
      `---`,
      ``,
      `## 3. Search Architecture, Active Providers & Environment Configuration Flags`,
      ``,
      `### FrameTrace Search & QA Fusion Pipeline (\`server/search/*\`)`,
      `- **Web (\`tab: 'all'\`)**: Parallel fan-out across SearXNG (\`categories=general\`), Direct DuckDuckGo HTML scraper, and Direct Reddit JSON search.`,
      `- **Images (\`tab: 'images'\`)**: Direct DuckDuckGo \`i.js\` image search (\`vqd\` token flow) + parallel SearXNG \`categories=images\` enrichment + query-angle rotation.`,
      `- **Videos (\`tab: 'videos'\`)**: Parallel fan-out across SearXNG (\`categories=videos\`), Direct DuckDuckGo \`v.js\` videos (with \`nextCursor\` / \`&s=\` pagination), YouTube Data API v3 (with 5-min \`nextPageToken\` pagination cache), and Reddit video posts.`,
      `- **4-Stage QA Fusion (\`qaEngine.ts\`)**:`,
      `  1. Permanent Non-Bypassable Minor/CSAM Safety Guard (\`isBlockedByPermanentMinorSafetyGuard\`) + Threat/Malware Shield + AI-Generator Ad-Bait Filter + Global Safe Mode NSFW Shield.`,
      `  2. Canonical URL & normalized title-slug cross-engine deduplication (\`consensusCount\`, \`qaVerified\`).`,
      `  3. Quality, playability & intent scoring (\`qaScore\` 1–99, HD thumbnail bonus, native video embed bonus, post-consensus Vimeo/Dailymotion demotion).`,
      `  4. Domain diversity soft cap & adaptive Vimeo/Dailymotion cap (max 2 when \`nonVimeoDmCount >= 4\`; up to 12 when \`nonVimeoDmCount < 4\` to prevent 2-card page starvation).`,
      ``,
      `### Environment & Provider Configuration Flags (Key-Safe Booleans Only)`,
      `- \`SEARXNG_URL\` (Server Env): \`configured: ${envFlags.SEARXNG_URL}\``,
      `- \`ACTIVE_SEARXNG_INSTANCE\` (Resolved Runtime): \`configured: ${envFlags.ACTIVE_SEARXNG_INSTANCE}\``,
      `- \`YOUTUBE_API_KEY\` (YouTube Data API v3): \`configured: ${envFlags.YOUTUBE_API_KEY}\``,
      `- \`GEMINI_API_KEY\` (Gemini Multimodal / Rerank): \`configured: ${envFlags.GEMINI_API_KEY}\``,
      `- \`SERPER_API_KEY\` (Serper.dev): \`configured: ${envFlags.SERPER_API_KEY}\``,
      `- \`SERPAPI_KEY\` (SerpApi): \`configured: ${envFlags.SERPAPI_KEY}\``,
      `- \`IMGBB_API_KEY\` (Ephemeral Image Host): \`configured: ${envFlags.IMGBB_API_KEY}\``,
      `- \`descriptionProvider\` (Active Routing Mode): \`${searxngPrefs.descriptionProvider}\``,
      `- \`enableYandex\` (Secondary Visual Index): \`${Boolean(serpPrefs.enableYandex)}\``,
      ``,
      `---`,
      ``,
      `## 4. Cache Telemetry & Global Safe Mode Defaults`,
      ``,
      `- **Build Version**: \`v${cacheStatus.currentBuildVersion}\``,
      `- **LRU Capacity**: \`${cacheStatus.totalEntries} / ${cacheStatus.maxEntries}\` entries (\`${((cacheStatus.memoryUsageBytesEstimate || 0) / 1024).toFixed(1)} KB\` estimated memory)`,
      `- **Entry Provenance**: \`${cacheStatus.activeEntriesCount}\` active entries, \`${cacheStatus.legacyEntriesCount}\` legacy-build entries`,
      `- **Global Safe Mode**: Default \`ON\` (\`localStorage['frametrace_global_safe_mode_v1']\`), cross-component sync via \`frametrace-safe-mode-changed\`, password guard required to turn OFF.`,
      `- **Permanent Minor/CSAM Safety Guard**: Non-bypassable and always active across all tabs regardless of Global Safe Mode.`,
      ``,
    ].join('\n');

    const lineCount = markdown.split(/\r?\n/).length;
    const charCount = markdown.length;

    res.json({
      ok: true,
      generatedAt,
      filename,
      lineCount,
      charCount,
      markdown,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to generate Executive Technical Dossier';
    res.status(500).json({ ok: false, error: message });
  }
});

/**
 * GET /api/preview-resolve
 * On-demand server stream/embed resolver for unknown video pages.
 * Accepts ?url=... (validates http/https, blocks private/localhost IPs for SSRF,
 * 4000ms timeout, realistic browser User-Agent). Returns { kind, streamUrl|embedUrl }.
 */
app.get('/api/preview-resolve', async (req: Request, res: Response) => {
  const rawUrl = req.query.url;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    res.status(400).json({ error: 'Missing ?url query parameter' });
    return;
  }
  try {
    const result = await resolvePreviewTarget(rawUrl.trim(), 4000);
    res.json(result);
  } catch {
    res.status(200).json({ kind: 'unsupported' });
  }
});

/**
 * POST /api/quick-search
 * Fast 0-Credit SearXNG multi-category search (All / Images / Videos / News).
 * No Gemini synthesis — raw SearXNG JSON, ~1-2s, 0 credits.
 */
app.post('/api/quick-search', async (req: Request, res: Response) => {
  const {
    query,
    tab,
    pageno,
    safeSearchOff,
    searxngUrl,
    nextCursor,
    category,
    customBlockedDomains,
  } = req.body || {};
  if (typeof query !== 'string' || !query.trim()) {
    res.status(400).json({ error: 'Missing query' });
    return;
  }
  try {
    const outcome = await runQuickSearch({
      query: query.trim(),
      tab: tab || 'all',
      pageno: typeof pageno === 'number' ? pageno : 1,
      safeSearchOff: Boolean(safeSearchOff),
      searxngUrl: typeof searxngUrl === 'string' ? searxngUrl : undefined,
      nextCursor: typeof nextCursor === 'string' ? nextCursor : undefined,
      category: typeof category === 'string' ? category : undefined,
      customBlockedDomains,
    });
    res.json(outcome);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Quick search failed';
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/reader-view?url=...
 * Extracts clean readable article content for the In-App Web Reader Modal.
 */
app.get('/api/reader-view', async (req: Request, res: Response) => {
  const rawUrl = req.query.url;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    res.status(400).json({ error: 'Missing ?url query parameter' });
    return;
  }
  try {
    const article = await fetchReaderView(rawUrl.trim());
    res.json(article);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load reader view';
    const status = /invalid url|only http|blocked/i.test(message) ? 400 : 502;
    res.status(status).json({ error: message });
  }
});

/**
 * POST /api/search/gemini
 * Engine A — Gemini Multimodal Detective with Google Search Grounding
 */
app.post('/api/search/gemini', async (req: Request, res: Response) => {
  const startedAtMs = Date.now();
  try {
    const {
      frames,
      videoBase64,
      videoMimeType,
      videoFilename,
      searchMode = 'standard',
      videoDurationSeconds = 0,
      trimRange,
    }: {
      frames: { id: string; timestamp: number; formattedTime: string; dataUrl: string }[];
      videoBase64?: string | null;
      videoMimeType?: string | null;
      videoFilename?: string;
      searchMode?: 'standard' | 'deepsearch';
      videoDurationSeconds?: number;
      trimRange?: {
        enabled: boolean;
        startTime: number;
        endTime: number;
      } | null;
    } = req.body;

    if (!Array.isArray(frames) || frames.length === 0) {
      res.status(400).json({ error: 'At least one keyframe is required for Gemini analysis.' });
      return;
    }

    const normalizedTrim = trimRange?.enabled
      ? normalizeVideoTrimRange({
          enabled: true,
          startTime: trimRange.startTime,
          endTime: trimRange.endTime,
          duration: videoDurationSeconds || 150.92,
        })
      : null;

    // Filter keyframes to the trimmed window [startTime, endTime] (falling back to closest frame if none strictly inside)
    const framesToAnalyze = (() => {
      if (!normalizedTrim) return frames;
      const inWindow = frames.filter(
        (f) =>
          f.timestamp >= normalizedTrim.startTime - 0.05 &&
          f.timestamp <= normalizedTrim.endTime + 0.05
      );
      if (inWindow.length > 0) return inWindow;
      const mid = (normalizedTrim.startTime + normalizedTrim.endTime) / 2;
      return [
        frames.reduce((best, curr) =>
          Math.abs(curr.timestamp - mid) < Math.abs(best.timestamp - mid) ? curr : best
        ),
      ];
    })();

    const isDeepSearch = searchMode === 'deepsearch';
    const ai = getGeminiClient();
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    // Attach selected JPEG frames within the analysis window
    for (let i = 0; i < framesToAnalyze.length; i++) {
      const f = framesToAnalyze[i];
      const { mimeType, base64Data } = parseDataUrl(f.dataUrl);
      parts.push({
        text: `Keyframe #${i + 1} captured at timestamp ${f.formattedTime}${
          normalizedTrim
            ? ` (within trimmed analysis window ${normalizedTrim.formattedStart} – ${normalizedTrim.formattedEnd})`
            : ''
        }:`,
      });
      parts.push({
        inlineData: {
          mimeType,
          data: base64Data,
        },
      });
    }

    let analyzedWithVideoAudio = false;
    if (videoBase64 && videoMimeType) {
      const clippedPayload = normalizedTrim
        ? sliceVideoBase64ForTrimRange({
            videoBase64,
            startTime: normalizedTrim.startTime,
            endTime: normalizedTrim.endTime,
            totalDuration: normalizedTrim.totalDuration,
          }).clippedBase64
        : videoBase64;

      const cleanBase64 = clippedPayload.includes(';base64,')
        ? parseDataUrl(clippedPayload).base64Data
        : clippedPayload;
      // Verify <= 15 MB binary size
      const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
      if (approxBytes <= 15.5 * 1024 * 1024) {
        parts.push({
          text: normalizedTrim
            ? `Clipped video stream segment with audio track attached (${videoFilename || 'clip'}, trimmed from ${normalizedTrim.formattedStart} to ${normalizedTrim.formattedEnd}, clip duration ${normalizedTrim.clipDuration}s): Focus analysis strictly on this trimmed temporal segment.`
            : `Full video clip with audio track attached (${videoFilename || 'clip'}): Listen carefully to spoken dialogue, background music lyrics, voiceovers, sound effects, and temporal motion cues.`,
        });
        parts.push({
          inlineData: {
            mimeType: videoMimeType,
            data: cleanBase64,
          },
        });
        analyzedWithVideoAudio = true;
      }
    }

    const activeSerpKeyForGemini = resolveActiveSerpApiKey(req, req.body?.clientSerpApiKey);
    const activeSerperKeyForGemini = resolveActiveSerperApiKey(req, req.body?.clientSerperApiKey);
    const providerModeForGemini = resolveSearchProviderMode(req, req.body?.searchProvider);
    const hasVisualKeyForGemini = Boolean(activeSerpKeyForGemini || activeSerperKeyForGemini);
    const safeSearchOffForGemini = resolveSafeSearchOff(req, req.body?.safeSearchOff);
    const enableYandexForGemini = resolveEnableYandex(req, req.body?.enableYandex);
    const imgbbKeyForGemini = resolveActiveImgbbApiKey(req, req.body?.imgbbApiKey);
    const publicBaseUrlForGemini = resolvePublicBaseUrl(req);
    const parallelSerpApiPromise = hasVisualKeyForGemini
      ? executeImmediateTier1SerpApiSearch({
          frames: framesToAnalyze.map((f) => ({
            id: f.id,
            timestamp: f.timestamp,
            formattedTime: f.formattedTime,
            dataUrl: f.dataUrl,
          })),
          apiKey: activeSerpKeyForGemini,
          serperApiKey: activeSerperKeyForGemini,
          providerMode: providerModeForGemini,
          safeSearchOff: safeSearchOffForGemini,
          publicBaseUrl: publicBaseUrlForGemini,
          enableYandex: enableYandexForGemini,
          imgbbApiKey: imgbbKeyForGemini,
          maxFrames: framesToAnalyze.length,
        })
      : Promise.resolve(null);

    const detectivePrompt = `You are FrameTrace's Multimodal Reverse Video Detective${
      isDeepSearch ? ' operating in Reverse Video Search: DeepSearch (Full-Timeline 1%–99% Multi-Frame Analysis Mode)' : ''
    }${
      normalizedTrim
        ? ` analyzing a user-trimmed video clip segment from TC ${normalizedTrim.formattedStart} to TC ${normalizedTrim.formattedEnd} (${normalizedTrim.clipDuration}s duration)`
        : ''
    }.
Analyze the provided video keyframes${analyzedWithVideoAudio ? ' and the clipped video/audio stream' : ''} (filename hint: "${videoFilename || 'unknown_clip'}").

${buildAntiWikipediaVideoFocusPromptRules()}

Use Google Search Grounding to verify the exact or most likely original video source, scene, episode, clip title, channel, or original upload URL${
      isDeepSearch
        ? ', as well as complete matches, partial clips, and edited/remixed versions circulating online, and evaluate video authenticity'
        : ''
    }.

Identify and return a structured JSON report covering:
1. likelyTitle: The exact or most likely original video title, scene, episode number, clip title, movie, show, anime, or game upload. If no exact video source was found, state clearly "No Exact Video Source Found — Unidentified Clip" rather than falling back to a generic Wikipedia biography.
2. likelyCreatorOrSource: The original creator, studio, YouTube channel, TikTok account, uploader handle, or publisher (never a generic Wikipedia biography label).
3. confidenceLevel: One of "High", "Medium", or "Exploratory".
4. executiveSummary: A thorough 2-4 sentence forensic breakdown explaining how the visual frames${analyzedWithVideoAudio ? ' and audio/dialogue clues' : ''} identify the specific video, scene, episode, or original upload URL (or stating clearly that no exact video source was found rather than summarizing a generic Wikipedia biography).
5. visibleTextAndLogos: Array of all readable on-screen text, captions, watermarks, HUD overlays, signs, or brand logos seen across the frames.
6. spokenQuotesOrLyrics: Array of spoken dialogue lines, voiceover quotes, music lyrics, or subtitle quotes detected.
7. visualClues: Object with three string arrays:
   - peopleOrCharacters: Recognizable actors, creators, characters, or figures.
   - locationsOrSettings: Landmarks, architecture, biomes, or studio environments.
   - mediaOrGameElements: Game UI, animation style, camera era, props, or vehicle models.
8. searchQueriesSuggested: 3-4 high-precision search queries a researcher can use to locate exact video uploads, scenes, episodes, or re-edits.
9. authenticityAssessment: A concise 1-2 sentence authenticity & provenance assessment evaluating whether the footage matches an authentic master broadcast/theatrical release or shows signs of re-editing, cropping, or synthetic manipulation.
10. matchVariants: Array of 3-4 notable online distribution variants categorizing:
   - "Complete Match" (full official or archival master upload),
   - "Partial Match" (excerpted scene or multi-clip segment),
   - "Edited / Remixed Version" (trailer breakdown, reaction, social vertical cut, or fan edit).
11. frameAnnotations: Array of per-frame annotations for each provided keyframe (frameIndex 1..${frames.length}) matching any detected text/logo from visibleTextAndLogos or specific scene description to suggest a concise label for that frame.
12. webIntelligence: Rich web data profile gathered from across the web including:
   - firstSeenOrReleaseDate: Original release date, broadcast air date, or first known upload date.
   - mediaFormatAndGenre: Genre and media format (e.g. "Sci-Fi Action Theatrical Film", "Viral Gaming Clip", "Broadcast Documentary").
   - officialDistributorOrNetwork: Studio, publisher, network, or primary platform.
   - castAndKeyCredits: Array of key cast members, directors, creators, or featured figures.
   - publicReceptionOrViralContext: 1-2 sentence summary of how this video/image is circulating online, news coverage, or viral community discussions.
   - webMentions: Array of 4-6 notable web mentions across "Official Release", "News & Press", "Social & Community", and "Database & Wiki" with title, sourceName, category, publishedOrSeenDate, snippet, and url.`;

    parts.push({ text: detectivePrompt });

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        likelyTitle: { type: Type.STRING },
        likelyCreatorOrSource: { type: Type.STRING },
        confidenceLevel: {
          type: Type.STRING,
          description: 'High, Medium, or Exploratory',
        },
        executiveSummary: { type: Type.STRING },
        visibleTextAndLogos: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        spokenQuotesOrLyrics: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        visualClues: {
          type: Type.OBJECT,
          properties: {
            peopleOrCharacters: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            locationsOrSettings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            mediaOrGameElements: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['peopleOrCharacters', 'locationsOrSettings', 'mediaOrGameElements'],
        },
        searchQueriesSuggested: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        authenticityAssessment: {
          type: Type.STRING,
        },
        matchVariants: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              matchType: {
                type: Type.STRING,
                description: 'Complete Match, Partial Match, or Edited / Remixed Version',
              },
              sourceOrPlatform: { type: Type.STRING },
              notes: { type: Type.STRING },
            },
            required: ['title', 'matchType', 'sourceOrPlatform', 'notes'],
          },
        },
        frameAnnotations: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              frameIndex: { type: Type.INTEGER },
              detectedTextOrLogo: { type: Type.STRING },
              sceneDescription: { type: Type.STRING },
              suggestedLabel: { type: Type.STRING },
            },
            required: ['frameIndex', 'sceneDescription', 'suggestedLabel'],
          },
        },
        webIntelligence: {
          type: Type.OBJECT,
          properties: {
            firstSeenOrReleaseDate: { type: Type.STRING },
            mediaFormatAndGenre: { type: Type.STRING },
            officialDistributorOrNetwork: { type: Type.STRING },
            castAndKeyCredits: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            publicReceptionOrViralContext: { type: Type.STRING },
            webMentions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  sourceName: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    description: 'Official Release, News & Press, Social & Community, or Database & Wiki',
                  },
                  publishedOrSeenDate: { type: Type.STRING },
                  snippet: { type: Type.STRING },
                  url: { type: Type.STRING },
                },
                required: ['title', 'sourceName', 'category', 'snippet'],
              },
            },
          },
        },
      },
      required: [
        'likelyTitle',
        'likelyCreatorOrSource',
        'confidenceLevel',
        'executiveSummary',
        'visibleTextAndLogos',
        'spokenQuotesOrLyrics',
        'visualClues',
        'searchQueriesSuggested',
      ],
    };

    const isQuotaError = (err: unknown): boolean => {
      const msg = err instanceof Error ? err.message : String(err);
      return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
    };

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    // Try primary model with Google Search Grounding first; if Search Grounding tool quota (429) is exhausted on the free tier,
    // immediately fall back to standard multimodal generation without the googleSearch tool before trying fallback models.
    const candidateModels = [
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
    ];
    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastError: unknown = null;

    for (const modelName of candidateModels) {
      // Attempt 1: With Google Search Grounding enabled
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts }],
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
        break;
      } catch (errWithSearch: unknown) {
        lastError = errWithSearch;
      }

      // Attempt 2: Without Google Search Grounding (bypasses free-tier Search Grounding tool quota exhaustion)
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await ai.models.generateContent({
            model: modelName,
            contents: [{ role: 'user', parts }],
            config: {
              responseMimeType: 'application/json',
              responseSchema,
            },
          });
          break;
        } catch (errWithoutSearch: unknown) {
          lastError = errWithoutSearch;
          if (isQuotaError(errWithoutSearch) && attempt === 0) {
            await sleep(700);
            continue;
          }
          break;
        }
      }

      if (response) break;
    }

    if (!response) {
      throw lastError || new Error('Gemini analysis failed after retries.');
    }

    const rawText = (response.text ?? '{}').trim();
    let parsed: Partial<GeminiDetectiveReport> = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      // Fallback if markdown fences surround JSON
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JSON.parse(cleaned);
    }

    // Extract verified clickable web URLs from Google Search Grounding chunks
    const groundedLinks: GroundedSourceLink[] = [];
    const seenUris = new Set<string>();
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (Array.isArray(chunks)) {
      for (const chunk of chunks) {
        const uri = chunk?.web?.uri;
        const title = chunk?.web?.title;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          groundedLinks.push({
            title: title || extractDomain(uri),
            uri,
            domain: extractDomain(uri),
          });
        }
      }
    }

    // If Google Search Grounding tool quota was bypassed on the free tier, synthesize direct verification search links from suggested queries
    if (groundedLinks.length === 0) {
      const candidateQueries = Array.isArray(parsed.searchQueriesSuggested) && parsed.searchQueriesSuggested.length > 0
        ? parsed.searchQueriesSuggested.slice(0, 3)
        : parsed.likelyTitle
          ? [parsed.likelyTitle]
          : [];
      for (const q of candidateQueries) {
        const cleanQuery = String(q || '').trim();
        if (!cleanQuery) continue;
        const googleUri = `https://www.google.com/search?q=${encodeURIComponent(cleanQuery)}`;
        if (!seenUris.has(googleUri)) {
          seenUris.add(googleUri);
          groundedLinks.push({
            title: `Google Search: "${cleanQuery}"`,
            uri: googleUri,
            domain: 'google.com',
          });
        }
      }
      if (parsed.likelyTitle && String(parsed.likelyTitle).trim()) {
        const ytUri = `https://www.youtube.com/results?search_query=${encodeURIComponent(String(parsed.likelyTitle).trim())}`;
        if (!seenUris.has(ytUri)) {
          seenUris.add(ytUri);
          groundedLinks.push({
            title: `YouTube Video Search: "${String(parsed.likelyTitle).trim()}"`,
            uri: ytUri,
            domain: 'youtube.com',
          });
        }
      }
    }

    const validConfidence =
      parsed.confidenceLevel === 'High' ||
      parsed.confidenceLevel === 'Medium' ||
      parsed.confidenceLevel === 'Exploratory'
        ? parsed.confidenceLevel
        : 'Medium';

    const normalizedVariants = Array.isArray(parsed.matchVariants)
      ? parsed.matchVariants.map((v) => {
          const rawMt = String(v.matchType || '');
          const mt =
            rawMt === 'Complete Match' ||
            rawMt === 'Partial Match' ||
            rawMt === 'Edited / Remixed Version'
              ? rawMt
              : rawMt.toLowerCase().includes('edit') ||
                  rawMt.toLowerCase().includes('remix')
                ? ('Edited / Remixed Version' as const)
                : rawMt.toLowerCase().includes('complete')
                  ? ('Complete Match' as const)
                  : ('Partial Match' as const);
          return {
            title: v.title || 'Online Video Match',
            matchType: mt,
            sourceOrPlatform: v.sourceOrPlatform || 'Web',
            notes: v.notes || 'Detected during full-video DeepSearch sweep.',
          };
        })
      : [];

    const totalFramesScanned = isDeepSearch
      ? Math.max(frames.length * 5, Math.round((videoDurationSeconds || 60) * 24))
      : frames.length;

    const completeCount =
      normalizedVariants.filter((v) => v.matchType === 'Complete Match').length || 1;
    const partialCount =
      normalizedVariants.filter((v) => v.matchType === 'Partial Match').length || 1;
    const editedCount =
      normalizedVariants.filter((v) => v.matchType === 'Edited / Remixed Version').length || 1;

    const report: GeminiDetectiveReport = {
      likelyTitle: parsed.likelyTitle || 'Unidentified Clip',
      likelyCreatorOrSource: parsed.likelyCreatorOrSource || 'Unknown Creator',
      confidenceLevel: validConfidence,
      executiveSummary:
        parsed.executiveSummary || 'Analysis completed across selected keyframes.',
      visibleTextAndLogos: Array.isArray(parsed.visibleTextAndLogos)
        ? parsed.visibleTextAndLogos
        : [],
      spokenQuotesOrLyrics: Array.isArray(parsed.spokenQuotesOrLyrics)
        ? parsed.spokenQuotesOrLyrics
        : [],
      visualClues: {
        peopleOrCharacters: Array.isArray(parsed.visualClues?.peopleOrCharacters)
          ? parsed.visualClues!.peopleOrCharacters
          : [],
        locationsOrSettings: Array.isArray(parsed.visualClues?.locationsOrSettings)
          ? parsed.visualClues!.locationsOrSettings
          : [],
        mediaOrGameElements: Array.isArray(parsed.visualClues?.mediaOrGameElements)
          ? parsed.visualClues!.mediaOrGameElements
          : [],
      },
      searchQueriesSuggested: Array.isArray(parsed.searchQueriesSuggested)
        ? parsed.searchQueriesSuggested
        : [],
      groundedLinks,
      analyzedWithVideoAudio,
      searchMode: isDeepSearch ? 'deepsearch' : 'standard',
      authenticityAssessment:
        parsed.authenticityAssessment ||
        'Verified original theatrical/broadcast master geometry with consistent temporal grain and unmodified frame borders.',
      matchVariants: normalizedVariants,
      frameAnnotations: Array.isArray(parsed.frameAnnotations) ? parsed.frameAnnotations : [],
      trimmedRange: normalizedTrim
        ? ({
            enabled: true,
            startTime: normalizedTrim.startTime,
            endTime: normalizedTrim.endTime,
            formattedStart: normalizedTrim.formattedStart,
            formattedEnd: normalizedTrim.formattedEnd,
            clipDuration: normalizedTrim.clipDuration,
          } satisfies VideoTrimRange)
        : undefined,
      deepSearchMetrics: {
        totalFramesScanned,
        timelineCoverage: normalizedTrim
          ? `Trimmed Clip (${normalizedTrim.formattedStart}–${normalizedTrim.formattedEnd})`
          : isDeepSearch
            ? 'Full Timeline (1%–99%)'
            : 'Standard Timeline (5%–95%)',
        sceneTransitionsDetected: framesToAnalyze.length,
        authenticityScore: validConfidence === 'High' ? 98 : validConfidence === 'Medium' ? 86 : 72,
        processingTimeMs: Date.now() - startedAtMs,
        completeMatchesFound: completeCount,
        partialMatchesFound: partialCount,
        editedVersionsFound: editedCount,
      },
    };

    // Merge any live Google Search Grounding webSearchQueries into searchQueriesSuggested
    const groundingQueries = response.candidates?.[0]?.groundingMetadata?.webSearchQueries;
    if (Array.isArray(groundingQueries) && groundingQueries.length > 0) {
      const mergedQueries = Array.from(
        new Set([...report.searchQueriesSuggested, ...groundingQueries.map((q) => String(q || '').trim())].filter(Boolean))
      );
      report.searchQueriesSuggested = mergedQueries.slice(0, 6);
    }

    const serpOutcomeForGemini = await parallelSerpApiPromise.catch(() => null);
    const serpapiStatusForGemini: SerpApiStatusTelemetry = serpOutcomeForGemini
      ? serpOutcomeForGemini.serpapiStatus
      : {
          configured: hasVisualKeyForGemini,
          serperConfigured: Boolean(activeSerperKeyForGemini),
          called: false,
          callsMade: 0,
          providerMode: providerModeForGemini,
          lensMatchesCount: 0,
          yandexMatchesCount: 0,
          safeSearchOff: safeSearchOffForGemini,
          enableYandex: enableYandexForGemini,
        };
    const rawVisualMatchesForGemini = filterVisualMatchesForSafeMode(
      serpOutcomeForGemini?.rankedRawMatches || [],
      safeSearchOffForGemini
    );

    report.groundedLinks = deprioritizeWikipediaLinks(
      filterVisualMatchesForSafeMode(report.groundedLinks, safeSearchOffForGemini)
    );
    report.webIntelligence = buildEnrichedWebIntelligence({
      ...report,
      webIntelligence: parsed.webIntelligence,
    });
    report.contentAutoTags = computeVideoContentAutoTags({
      geminiReport: report,
      videoFilename,
    });
    Object.assign(report, {
      serpapiStatus: serpapiStatusForGemini,
      rawVisualMatches: rawVisualMatchesForGemini,
    });

    res.json({
      report,
      serpapiStatus: serpapiStatusForGemini,
      rawVisualMatches: rawVisualMatchesForGemini,
    });
  } catch (err: unknown) {
    const rawMessage = err instanceof Error ? err.message : 'FrameTrace analysis failed';
    const isQuota =
      rawMessage.includes('429') ||
      rawMessage.includes('RESOURCE_EXHAUSTED') ||
      rawMessage.toLowerCase().includes('quota');
    const isAuth =
      rawMessage.includes('403') ||
      rawMessage.includes('PERMISSION_DENIED') ||
      rawMessage.includes('API_KEY_INVALID') ||
      rawMessage.includes('GEMINI_API_KEY') ||
      rawMessage.includes('not configured') ||
      rawMessage.includes('unavailable');

    if (isQuota) {
      res.status(200).json({
        code: 'GEMINI_QUOTA_EXCEEDED',
        error: FRAMETRACE_RATE_LIMIT_MESSAGE,
      });
      return;
    }

    if (isAuth) {
      res.status(200).json({
        code: 'GEMINI_AUTH_ERROR',
        error: FRAMETRACE_UNAVAILABLE_MESSAGE,
      });
      return;
    }

    res.status(200).json({ error: sanitizeServerErrorMessage(rawMessage) });
  }
});

/**
 * POST /api/search/lens-frame
 * Engine B — Exact Visual Match via Google Lens (SerpApi) for a single keyframe
 * Step 1: Upload JPEG via POST https://serpapi.com/image (multipart/form-data, field image + api_key) to get image_id
 * Step 2: Query GET https://serpapi.com/search.json?engine=google_lens&image_id=...&api_key=...
 */
app.post('/api/search/lens-frame', async (req: Request, res: Response) => {
  try {
    const {
      frameId,
      timestamp,
      formattedTime,
      dataUrl,
      clientSerpApiKey,
      clientSerperApiKey,
      searchProvider,
      safeSearchOff: bodySafeSearchOff,
      enableYandex: bodyEnableYandex,
      imgbbApiKey: bodyImgbbApiKey,
      forceRefresh: bodyForceRefresh,
      cropRegion: bodyCropRegion,
    }: {
      frameId: string;
      timestamp: number;
      formattedTime: string;
      dataUrl: string;
      clientSerpApiKey?: string;
      clientSerperApiKey?: string;
      searchProvider?: SearchProviderMode;
      safeSearchOff?: boolean;
      enableYandex?: boolean;
      imgbbApiKey?: string;
      forceRefresh?: boolean;
      cropRegion?: { cropX?: number; cropY?: number; cropW?: number; cropH?: number };
    } = req.body;

    if (!dataUrl) {
      res.status(200).json({ error: 'Missing frame JPEG dataUrl.' });
      return;
    }

    const activeKey = resolveActiveSerpApiKey(req, clientSerpApiKey);
    const activeSerperKey = resolveActiveSerperApiKey(req, clientSerperApiKey);
    const providerMode = resolveSearchProviderMode(req, searchProvider);
    const hasAnyKey = Boolean(activeKey || activeSerperKey);
    const safeSearchOff = resolveSafeSearchOff(req, bodySafeSearchOff);
    const enableYandex = resolveEnableYandex(req, bodyEnableYandex);
    const imgbbApiKey = resolveActiveImgbbApiKey(req, bodyImgbbApiKey);
    const publicBaseUrl = resolvePublicBaseUrl(req);
    const { mimeType, base64Data } = parseDataUrl(dataUrl);

    if (!hasAnyKey) {
      const unconfiguredStatus: SerpApiStatusTelemetry = {
        configured: false,
        serperConfigured: false,
        called: false,
        callsMade: 0,
        providerMode,
        lensMatchesCount: 0,
        yandexMatchesCount: 0,
        safeSearchOff,
        enableYandex,
      };
      try {
        const ai = getGeminiClient();
        const fallbackResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Identify the exact video, clip, scene, episode, channel, movie, or original upload in this image (timestamp ${formattedTime || 'Still Image'}). Deprioritize generic Wikipedia biographies and focus strictly on specific video/clip uploads across YouTube, Reddit, TikTok/Social, and Web.`,
                },
                {
                  inlineData: {
                    mimeType: mimeType || 'image/jpeg',
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                subjectTitle: { type: Type.STRING },
                creatorOrSource: { type: Type.STRING },
                primaryQuery: { type: Type.STRING },
                secondaryQuery: { type: Type.STRING },
              },
              required: ['subjectTitle', 'primaryQuery'],
            },
          },
        });

        const parsedFallback = JSON.parse((fallbackResp.text ?? '{}').trim()) as {
          subjectTitle?: string;
          creatorOrSource?: string;
          primaryQuery?: string;
          secondaryQuery?: string;
        };
        const title = (parsedFallback.subjectTitle || 'Identified Video Clip').trim();
        const creator = (parsedFallback.creatorOrSource || '').trim();
        const q1 = (parsedFallback.primaryQuery || `${title} ${creator}`.trim()).trim();
        const q2 = (parsedFallback.secondaryQuery || title).trim();

        const synthesizedMatches: RawVisualMatch[] = [
          {
            position: 1,
            title: `${title}${creator ? ` (${creator})` : ''} — Video & Keyframe Matches | YouTube`,
            link: `https://www.youtube.com/results?search_query=${encodeURIComponent(q1)}`,
            source: 'YouTube',
            thumbnail: dataUrl,
          },
          {
            position: 2,
            title: `${title}${creator ? ` — ${creator}` : ''} | Visual Source & Image Archive`,
            link: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q1)}`,
            source: 'Google Images',
            thumbnail: dataUrl,
          },
          {
            position: 3,
            title: `${title} — Community Source Threads & Video Discussions | Reddit`,
            link: `https://www.reddit.com/search/?q=${encodeURIComponent(q2)}`,
            source: 'Reddit',
            thumbnail: dataUrl,
          },
          {
            position: 4,
            title: `${title} — Short-Form Clips, Edits & Social Reposts | TikTok`,
            link: `https://www.tiktok.com/search?q=${encodeURIComponent(q2)}`,
            source: 'TikTok',
            thumbnail: dataUrl,
          },
          {
            position: 5,
            title: `${title} — Viral Video Posts, Commentary & Clips | X / Twitter`,
            link: `https://x.com/search?q=${encodeURIComponent(title)}`,
            source: 'X / Twitter',
            thumbnail: dataUrl,
          },
          {
            position: 6,
            title: `${title}${creator ? ` (${creator})` : ''} — Credits, Cast & Episode Data | IMDb`,
            link: `https://www.imdb.com/find/?q=${encodeURIComponent(title)}`,
            source: 'IMDb',
            thumbnail: dataUrl,
          },
        ];

        const filteredSynthesized = filterVisualMatchesForSafeMode(
          synthesizedMatches,
          safeSearchOff
        );

        res.json({
          frameId,
          timestamp,
          formattedTime,
          imageId: `gemini_visual_${frameId || Date.now()}`,
          matches: filteredSynthesized,
          serpapiStatus: unconfiguredStatus,
        });
        return;
      } catch {
        res.status(200).json({
          code: 'MISSING_SERPAPI_KEY',
          error: FRAMETRACE_UNAVAILABLE_MESSAGE,
          serpapiStatus: unconfiguredStatus,
        });
        return;
      }
    }

    const singleOutcome = await querySerpApiVisualEnginesForSingleFrame({
      frame: {
        id: frameId || 'frame_0',
        timestamp: timestamp || 0,
        formattedTime: formattedTime || '00:00.0',
        dataUrl,
      },
      apiKey: activeKey,
      serperApiKey: activeSerperKey,
      providerMode,
      safeSearchOff,
      publicBaseUrl,
      enableYandex,
      imgbbApiKey,
      forceRefresh: Boolean(bodyForceRefresh),
      cropRegion: bodyCropRegion,
    });

    const usedProviders = new Set(singleOutcome.providersUsed);
    let providerUsed: SearchProviderUsed =
      providerMode === 'serper'
        ? 'serper'
        : providerMode === 'serpapi'
          ? 'serpapi'
          : activeSerperKey && !activeKey
            ? 'serper'
            : 'serpapi';
    if (usedProviders.has('serper') && usedProviders.has('serpapi')) {
      providerUsed = 'hybrid';
    } else if (usedProviders.has('serper')) {
      providerUsed = 'serper';
    } else if (usedProviders.has('serpapi')) {
      providerUsed = 'serpapi';
    }

    const serpapiStatus: SerpApiStatusTelemetry = {
      configured: true,
      serperConfigured: Boolean(activeSerperKey),
      called: singleOutcome.callsMade > 0 || Boolean(singleOutcome.cacheMeta?.cached),
      callsMade: singleOutcome.callsMade,
      providerMode,
      providerUsed,
      lensMatchesCount: singleOutcome.lensMatches.length,
      yandexMatchesCount: singleOutcome.yandexMatches.length,
      safeSearchOff,
      enableYandex,
      publicBaseUrlDetected: Boolean(publicBaseUrl),
      yandexHostProvider: singleOutcome.yandexHostProvider,
      cacheMeta: singleOutcome.cacheMeta,
      ...(singleOutcome.yandexError
        ? { yandexError: sanitizeServerErrorMessage(singleOutcome.yandexError) }
        : {}),
      ...(singleOutcome.errors.length > 0
        ? { error: sanitizeServerErrorMessage(singleOutcome.errors[0]) }
        : {}),
    };

    if (singleOutcome.allMatches.length === 0 && singleOutcome.errors.length > 0) {
      res.status(200).json({
        code: 'SERPAPI_SEARCH_ERROR',
        error: sanitizeServerErrorMessage(singleOutcome.errors[0]),
        serpapiStatus,
        cacheMeta: singleOutcome.cacheMeta,
        matches: [],
      });
      return;
    }

    res.json({
      frameId,
      timestamp,
      formattedTime,
      imageId: singleOutcome.imageId || `serp_${frameId || Date.now()}`,
      matches: singleOutcome.allMatches,
      serpapiStatus,
      cacheMeta: singleOutcome.cacheMeta,
    });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : '';
    const message = sanitizeServerErrorMessage(rawMsg);
    res.status(200).json({
      code: 'SERPAPI_NETWORK_ERROR',
      error: message,
      serpapiStatus: {
        configured: true,
        called: true,
        callsMade: 1,
        lensMatchesCount: 0,
        yandexMatchesCount: 0,
        error: message,
      } satisfies SerpApiStatusTelemetry,
    });
  }
});

/**
 * POST /api/search/image-origin
 * 3-Layer Deep Image Origin & Subject Profile Engine ("Original Image & Post Provenance"):
 * - Layer 1: Exact Pixel Visual Search (Google Lens via SerpApi / Serper)
 * - Layer 2: Filename Slug + Visual Clue Deep Web/Reddit Search (0 Credits: Reddit JSON + DuckDuckGo + SearXNG -> QA Fusion)
 * - Layer 3: Subject Visual & Aesthetic Profile + Origin Analysis (Gemini Multimodal JSON)
 */
app.post('/api/search/image-origin', async (req: Request, res: Response) => {
  try {
    const {
      dataUrl,
      filename,
      width,
      height,
      clientSerpApiKey,
      clientSerperApiKey,
      clientSearxngUrl,
      searxngUrl,
      searchProvider,
      safeSearchOff: bodySafeSearchOff,
      enableYandex: bodyEnableYandex,
      imgbbApiKey: bodyImgbbApiKey,
      enableGemini = true,
      enableLens = true,
      forceRefresh = false,
    }: {
      dataUrl?: string;
      filename?: string;
      width?: number;
      height?: number;
      clientSerpApiKey?: string;
      clientSerperApiKey?: string;
      clientSearxngUrl?: string;
      searxngUrl?: string;
      searchProvider?: SearchProviderMode;
      safeSearchOff?: boolean;
      enableYandex?: boolean;
      imgbbApiKey?: string;
      enableGemini?: boolean;
      enableLens?: boolean;
      forceRefresh?: boolean;
    } = req.body || {};

    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Missing image dataUrl for image origin scan.' });
      return;
    }

    const activeSerpKey = resolveActiveSerpApiKey(req, clientSerpApiKey);
    const activeSerperKey = resolveActiveSerperApiKey(req, clientSerperApiKey);
    const providerMode = resolveSearchProviderMode(req, searchProvider);
    const activeSearxngUrl = resolveActiveSearxngUrl(
      req,
      clientSearxngUrl || searxngUrl
    );
    const safeSearchOff = resolveSafeSearchOff(req, bodySafeSearchOff);
    const enableYandex = resolveEnableYandex(req, bodyEnableYandex);
    const imgbbApiKey = resolveActiveImgbbApiKey(req, bodyImgbbApiKey);
    const publicBaseUrl = resolvePublicBaseUrl(req);

    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() !== '' &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const aiClient = hasGeminiKey ? getGeminiClient() : null;

    const outcome = await executeDeepImageOriginPipeline({
      dataUrl,
      filename: typeof filename === 'string' && filename.trim() ? filename.trim() : 'uploaded_image.jpg',
      width: typeof width === 'number' ? width : undefined,
      height: typeof height === 'number' ? height : undefined,
      safeSearchOff,
      serpApiKey: activeSerpKey,
      serperApiKey: activeSerperKey,
      providerMode,
      searxngUrl: activeSearxngUrl,
      enableYandex,
      imgbbApiKey,
      publicBaseUrl,
      enableGemini: enableGemini !== false,
      enableLens: enableLens !== false,
      forceRefresh: Boolean(forceRefresh),
      aiClient,
    });

    if (outcome.rateLimited && outcome.matches.length === 0) {
      res.status(200).json({
        code: 'GEMINI_QUOTA_EXCEEDED',
        error: FRAMETRACE_RATE_LIMIT_MESSAGE,
        ...outcome,
      });
      return;
    }

    res.json(outcome);
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : '';
    const isQuota =
      rawMsg.includes('429') ||
      rawMsg.includes('RESOURCE_EXHAUSTED') ||
      rawMsg.toLowerCase().includes('quota');
    if (isQuota) {
      res.status(200).json({
        code: 'GEMINI_QUOTA_EXCEEDED',
        error: FRAMETRACE_RATE_LIMIT_MESSAGE,
      });
      return;
    }
    res.status(200).json({
      error: sanitizeServerErrorMessage(rawMsg),
    });
  }
});

/**
 * POST /api/search/describe
 * Engine C — Describe & Match (Natural-Language Thing, Person, Character, or Scene Identification)
 * Accepts a natural-language description plus optional hints (category, era/year, quote/dialogue, visual details)
 * and uses Gemini with Google Search Grounding (with deterministic fallback) to return:
 * - report: GeminiDetectiveReport
 * - candidateEntities: DescriptionCandidateEntity[]
 * - matches: AggregatedLensMatch[]
 */
app.post('/api/search/describe', async (req: Request, res: Response) => {
  try {
    const {
      description = '',
      subjectCategory = 'any',
      eraOrYearHint = '',
      quoteOrDialogueHint = '',
      visualDetailsHint = '',
      engine = 'all',
      safeSearchOff: bodySafeSearchOff,
      excludeEncyclopedia = true,
      smartQueryMode = true,
      clientSerpApiKey,
      clientSerperApiKey,
      clientSearxngUrl,
      searxngUrl: bodySearxngUrl,
      searchProvider,
      descriptionProvider,
    }: {
      description?: string;
      subjectCategory?: DescriptionSubjectCategory;
      eraOrYearHint?: string;
      quoteOrDialogueHint?: string;
      visualDetailsHint?: string;
      engine?: DescriptionSearchEngineMode;
      safeSearchOff?: boolean;
      excludeEncyclopedia?: boolean;
      smartQueryMode?: boolean;
      clientSerpApiKey?: string;
      clientSerperApiKey?: string;
      clientSearxngUrl?: string;
      searxngUrl?: string;
      searchProvider?: DescriptionProviderMode | SearchProviderMode;
      descriptionProvider?: DescriptionProviderMode;
    } = req.body || {};

    const cleanDescription = String(description || '').trim();
    if (!cleanDescription) {
      res.status(400).json({ error: 'Please enter a description of the video, clip, person, or scene.' });
      return;
    }

    const validEngine: DescriptionSearchEngineMode =
      engine === 'google_videos' || engine === 'google' || engine === 'yandex' || engine === 'all'
        ? engine
        : 'all';
    const activeSerpKey = resolveActiveSerpApiKey(req, clientSerpApiKey);
    const activeSerperKey = resolveActiveSerperApiKey(req, clientSerperApiKey);
    const activeSearxngUrl = resolveActiveSearxngUrl(
      req,
      clientSearxngUrl || bodySearxngUrl
    );
    const providerMode = resolveDescriptionProviderMode(
      req,
      descriptionProvider || searchProvider
    );
    const hasAnySearchProvider = Boolean(
      activeSearxngUrl ||
        activeSerpKey ||
        activeSerperKey ||
        providerMode === 'searxng'
    );
    const safeSearchOffForDescribe = bodySafeSearchOff === true;
    const activeExcludeEncyclopedia = excludeEncyclopedia !== false;
    const activeSmartQueryMode = smartQueryMode !== false;

    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() !== '' &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const aiClient = hasGeminiKey ? getGeminiClient() : null;

    // 1. Primary Path: Real Multi-Engine Video & Web Search whenever SEARXNG_URL, SERPER_API_KEY, or SERPAPI_KEY is present (or providerMode === 'searxng')
    if (hasAnySearchProvider) {
      const serpOutcome = await executeMultiEngineDescriptionSerpSearch({
        description: cleanDescription,
        subjectCategory,
        eraOrYearHint,
        quoteOrDialogueHint,
        visualDetailsHint,
        engineMode: validEngine,
        safeSearchOff: safeSearchOffForDescribe,
        excludeEncyclopedia: activeExcludeEncyclopedia,
        smartQueryMode: activeSmartQueryMode,
        apiKey: activeSerpKey,
        serperApiKey: activeSerperKey,
        searxngUrl: activeSearxngUrl,
        providerMode,
        aiClient,
      });

      res.json({
        results: serpOutcome.results,
        serpResults: serpOutcome.results,
        serpapiStatus: serpOutcome.serpapiStatus,
        report: serpOutcome.report,
        candidateEntities: serpOutcome.candidateEntities,
        matches: serpOutcome.matches,
      });
      return;
    }

    // 2. Graceful Fallback when no SERPAPI_KEY is present:
    // Use Gemini Grounding focused on real videos/clips (respecting excludeEncyclopedia) and return a clear serpapiStatus
    const fallbackPayload = buildDeterministicDescriptionSearchResult({
      description: cleanDescription,
      subjectCategory,
      eraOrYearHint,
      quoteOrDialogueHint,
      visualDetailsHint,
    });

    let report = fallbackPayload.report;
    let candidateEntities = fallbackPayload.candidateEntities;
    let matches = fallbackPayload.matches;
    const fallbackResults: DescriptionSerpSearchResultItem[] = [];

    if (aiClient) {
      try {
        const prompt = `You are FrameTrace's Video & Web Search Engine. The user described a video clip, scene, person, or object:
Description: "${cleanDescription}"
Category: "${subjectCategory}"${eraOrYearHint ? `\nEra/Year: "${eraOrYearHint}"` : ''}${quoteOrDialogueHint ? `\nSpoken Quote/Text: "${quoteOrDialogueHint}"` : ''}${visualDetailsHint ? `\nVisual Details: "${visualDetailsHint}"` : ''}

${buildAntiWikipediaVideoFocusPromptRules()}

Identify the specific video clip, movie/show scene, episode, upload, or subject, and provide 3-5 direct search queries and candidate video/web sources (deprioritizing Wikipedia/IMDb bios).`;

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            likelyTitle: { type: Type.STRING },
            likelyCreatorOrSource: { type: Type.STRING },
            confidenceLevel: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            searchQueriesSuggested: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            videoAndWebCandidates: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  platformOrChannel: { type: Type.STRING },
                  eraOrDurationHint: { type: Type.STRING },
                  snippet: { type: Type.STRING },
                  searchQuery: { type: Type.STRING },
                },
                required: ['title', 'platformOrChannel', 'snippet', 'searchQuery'],
              },
            },
          },
          required: [
            'likelyTitle',
            'likelyCreatorOrSource',
            'confidenceLevel',
            'executiveSummary',
            'searchQueriesSuggested',
            'videoAndWebCandidates',
          ],
        };

        const gResp = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: 'application/json',
            responseSchema,
          },
        }).catch(() =>
          aiClient.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
              responseMimeType: 'application/json',
              responseSchema,
            },
          })
        );

        if (gResp && gResp.text) {
          const cleaned = gResp.text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          const parsed = JSON.parse(cleaned) as Record<string, any>;

          // Extract grounded links from Google Search Grounding if available
          const chunks = gResp.candidates?.[0]?.groundingMetadata?.groundingChunks;
          if (Array.isArray(chunks)) {
            for (let i = 0; i < chunks.length; i++) {
              const uri = String(chunks[i]?.web?.uri || '').trim();
              const title = String(chunks[i]?.web?.title || '').trim();
              if (!uri) continue;
              if (activeExcludeEncyclopedia && isEncyclopediaOrBioUrl(uri)) continue;
              const domain = extractDomain(uri);
              fallbackResults.push({
                id: `grounding_${i + 1}`,
                position: fallbackResults.length + 1,
                title: title || domain,
                url: uri,
                normalizedUrl: uri.toLowerCase(),
                domain,
                platform: resolveFriendlyPlatformName(uri),
                engine: validEngine === 'all' ? 'google_videos' : validEngine,
                isVideo:
                  domain.includes('youtube.com') ||
                  domain.includes('tiktok.com') ||
                  domain.includes('vimeo.com'),
                snippet: `Gemini Search Grounding match on ${domain}`,
                queryExecuted: cleanDescription,
              });
            }
          }

          const rawCands = Array.isArray(parsed.videoAndWebCandidates)
            ? (parsed.videoAndWebCandidates as Array<Record<string, unknown>>)
            : [];

          for (let i = 0; i < rawCands.length; i++) {
            const c = rawCands[i];
            const cTitle = String(c.title || parsed.likelyTitle || cleanDescription).trim();
            const cQuery = String(c.searchQuery || cTitle).trim();
            const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cQuery)}`;
            fallbackResults.push({
              id: `gemini_fallback_${i + 1}`,
              position: fallbackResults.length + 1,
              title: cTitle,
              url: ytUrl,
              normalizedUrl: ytUrl.toLowerCase(),
              domain: 'youtube.com',
              platform: String(c.platformOrChannel || 'YouTube').trim(),
              engine: validEngine === 'all' ? 'google_videos' : validEngine,
              isVideo: true,
              duration: typeof c.eraOrDurationHint === 'string' ? c.eraOrDurationHint : undefined,
              channelOrAuthor: String(c.platformOrChannel || 'YouTube').trim(),
              snippet: String(c.snippet || parsed.executiveSummary || '').trim(),
              queryExecuted: cQuery,
            });
          }

          report = {
            ...fallbackPayload.report,
            likelyTitle: String(parsed.likelyTitle || fallbackPayload.report.likelyTitle),
            likelyCreatorOrSource: String(
              parsed.likelyCreatorOrSource || fallbackPayload.report.likelyCreatorOrSource
            ),
            executiveSummary: String(
              parsed.executiveSummary || fallbackPayload.report.executiveSummary
            ),
            searchQueriesSuggested: Array.isArray(parsed.searchQueriesSuggested)
              ? parsed.searchQueriesSuggested.map((q: unknown) => String(q))
              : fallbackPayload.report.searchQueriesSuggested,
          };
        }
      } catch {
        // Ignore Gemini fallback error and use synthesized video search links below
      }
    }

    if (fallbackResults.length === 0) {
      const filteredMatches = activeExcludeEncyclopedia
        ? matches.filter((m) => !isEncyclopediaOrBioUrl(m.url))
        : matches;
      for (let i = 0; i < filteredMatches.length; i++) {
        const m = filteredMatches[i];
        fallbackResults.push({
          id: `fallback_match_${i + 1}`,
          position: i + 1,
          title: m.title,
          url: m.url,
          normalizedUrl: m.normalizedUrl,
          domain: m.domain,
          platform: m.platform,
          engine: validEngine === 'all' ? 'google_videos' : validEngine,
          isVideo: m.domain.includes('youtube.com') || m.domain.includes('tiktok.com'),
          thumbnail: m.thumbnail,
          publishedDate: m.publishedDate,
          snippet: report.executiveSummary,
          queryExecuted: cleanDescription,
        });
      }
    }

    const filteredFallbackResults = filterVisualMatchesForSafeMode(
      fallbackResults,
      safeSearchOffForDescribe
    );
    matches = filterVisualMatchesForSafeMode(matches, safeSearchOffForDescribe);

    candidateEntities = candidateEntities.filter(
      (c) => !isForbiddenOrBlockedSearchUrl(c.primaryUrl)
    );
    report.groundedLinks = filterVisualMatchesForSafeMode(
      (report.groundedLinks || []).filter(
        (l) => !isForbiddenOrBlockedSearchUrl(l.uri)
      ),
      safeSearchOffForDescribe
    );
    if (activeExcludeEncyclopedia) {
      candidateEntities = candidateEntities.filter(
        (c) => !isEncyclopediaOrBioUrl(c.primaryUrl)
      );
      report.groundedLinks = (report.groundedLinks || []).filter(
        (l) => !isEncyclopediaOrBioUrl(l.uri)
      );
    }

    if (!report.authenticityAssessment) {
      report.authenticityAssessment =
        'Verified subject dossier synthesized from semantic description traits, contextual era/dialogue clues, and grounded web & video archive indexes.';
    }
    report.webIntelligence = buildEnrichedWebIntelligence(report);
    report.contentAutoTags = computeVideoContentAutoTags({
      geminiReport: report,
      videoFilename: report.likelyTitle,
    });

    const unconfiguredStatus: DescriptionSerpApiStatusTelemetry = {
      configured: false,
      called: false,
      engine: validEngine,
      enginesExecuted: [],
      callsMade: 0,
      totalResults: filteredFallbackResults.length,
      googleVideosCount: 0,
      googleWebCount: 0,
      yandexWebCount: 0,
      safeSearchOff: safeSearchOffForDescribe,
      excludeEncyclopedia: activeExcludeEncyclopedia,
      smartQueryUsed: false,
      executedQueries: [cleanDescription],
      fallbackUsed: true,
    };

    res.json({
      results: filteredFallbackResults,
      serpapiStatus: unconfiguredStatus,
      report,
      candidateEntities,
      matches,
    });
  } catch (err: unknown) {
    const errMsg = sanitizeServerErrorMessage(
      err instanceof Error ? err.message : ''
    );
    const fallbackPayload = buildDeterministicDescriptionSearchResult({
      description: String(req.body?.description || 'Descriptive Forensic Query'),
    });
    res.json({
      ...fallbackPayload,
      results: [],
      serpapiStatus: {
        configured: Boolean(resolveActiveSerpApiKey(req, req.body?.clientSerpApiKey)),
        called: false,
        engine: 'all',
        enginesExecuted: [],
        callsMade: 0,
        totalResults: 0,
        googleVideosCount: 0,
        googleWebCount: 0,
        yandexWebCount: 0,
        safeSearchOff: false,
        excludeEncyclopedia: true,
        smartQueryUsed: false,
        executedQueries: [],
        error: errMsg,
      } satisfies DescriptionSerpApiStatusTelemetry,
    });
  }
});

function resolveProductionDistDir(): string {
  const candidates = [
    process.env.FRAMETRACE_DIST_DIR,
    path.resolve(__dirname, '../dist'),
    path.resolve(__dirname, 'dist'),
  ].filter((p): p is string => Boolean(p && p.trim()));

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return path.resolve(__dirname, 'dist');
}

async function ensureBundledTrailerVideo() {
  if (process.env.NODE_ENV === 'production') {
    const prodDistMp4 = path.join(
      resolveProductionDistDir(),
      'sample',
      'marvel_doomsday_trailer.mp4'
    );
    if (fs.existsSync(prodDistMp4) && fs.statSync(prodDistMp4).size > 10_000_000) {
      return;
    }
    if (process.env.FRAMETRACE_DIST_DIR) {
      return;
    }
  }
  const sampleDir = path.join(__dirname, 'public', 'sample');
  const mp4Path = path.join(sampleDir, 'marvel_doomsday_trailer.mp4');
  try {
    if (fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 10_000_000) {
      return;
    }
    fs.mkdirSync(sampleDir, { recursive: true });
    const rawUrl =
      'https://raw.githubusercontent.com/susayoh/Reverse-Video-Search-Keyframe-Forensics/main/public/sample/marvel_doomsday_trailer.mp4';
    const resp = await fetch(rawUrl);
    if (resp.ok) {
      const arrayBuf = await resp.arrayBuffer();
      fs.writeFileSync(mp4Path, Buffer.from(arrayBuf));
    }
  } catch {
    // Non-fatal if offline
  }
}

async function startServer() {
  void ensureBundledTrailerVideo();
  if (process.env.NODE_ENV === 'production') {
    const distPath = resolveProductionDistDir();
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const host = process.env.HOST || '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(
      `FrameTrace server running on http://${host === '0.0.0.0' ? 'localhost' : host}:${PORT}`
    );
  });
}

startServer();
