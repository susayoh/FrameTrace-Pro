import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { extractDomain } from './src/utils/frameMath';
import {
  GeminiDetectiveReport,
  GroundedSourceLink,
  RawVisualMatch,
} from './src/types/frametrace';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Support large JSON payloads for base64 keyframes and ≤15MB video clips
app.use(express.json({ limit: '35mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel in AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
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
 * GET /api/config/status
 * Reports whether SERPAPI_KEY and GEMINI_API_KEY are configured on the server
 */
app.get('/api/config/status', (_req: Request, res: Response) => {
  const hasServerSerpApiKey = Boolean(
    process.env.SERPAPI_KEY &&
      process.env.SERPAPI_KEY.trim() !== '' &&
      process.env.SERPAPI_KEY !== 'MY_SERPAPI_KEY'
  );
  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY.trim() !== '' &&
      process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  res.json({
    hasServerSerpApiKey,
    hasGeminiKey,
  });
});

/**
 * POST /api/search/gemini
 * Engine A — Gemini Multimodal Detective with Google Search Grounding
 */
app.post('/api/search/gemini', async (req: Request, res: Response) => {
  try {
    const {
      frames,
      videoBase64,
      videoMimeType,
      videoFilename,
    }: {
      frames: { id: string; timestamp: number; formattedTime: string; dataUrl: string }[];
      videoBase64?: string | null;
      videoMimeType?: string | null;
      videoFilename?: string;
    } = req.body;

    if (!Array.isArray(frames) || frames.length === 0) {
      res.status(400).json({ error: 'At least one keyframe is required for Gemini analysis.' });
      return;
    }

    const ai = getGeminiClient();
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    // Attach selected JPEG frames
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const { mimeType, base64Data } = parseDataUrl(f.dataUrl);
      parts.push({
        text: `Keyframe #${i + 1} captured at timestamp ${f.formattedTime}:`,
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
      const cleanBase64 = videoBase64.includes(';base64,')
        ? parseDataUrl(videoBase64).base64Data
        : videoBase64;
      // Verify <= 15 MB binary size
      const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
      if (approxBytes <= 15.5 * 1024 * 1024) {
        parts.push({
          text: `Full video clip with audio track attached (${videoFilename || 'clip'}): Listen carefully to spoken dialogue, background music lyrics, voiceovers, sound effects, and temporal motion cues.`,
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

    const detectivePrompt = `You are FrameTrace's Multimodal Reverse Video Detective.
Analyze the provided video keyframes${analyzedWithVideoAudio ? ' and the full video/audio clip' : ''} (filename hint: "${videoFilename || 'unknown_clip'}").
Use Google Search Grounding to verify the exact or most likely original source.

Identify and return a structured JSON report covering:
1. likelyTitle: The exact or most likely original title of the movie, show, anime, game, viral video, documentary, or artwork.
2. likelyCreatorOrSource: The original creator, studio, YouTube channel, TikTok account, or publisher.
3. confidenceLevel: One of "High", "Medium", or "Exploratory".
4. executiveSummary: A thorough 2-4 sentence forensic breakdown explaining how the visual frames${analyzedWithVideoAudio ? ' and audio/dialogue clues' : ''} identify the source.
5. visibleTextAndLogos: Array of all readable on-screen text, captions, watermarks, HUD overlays, signs, or brand logos seen across the frames.
6. spokenQuotesOrLyrics: Array of spoken dialogue lines, voiceover quotes, music lyrics, or subtitle quotes detected.
7. visualClues: Object with three string arrays:
   - peopleOrCharacters: Recognizable actors, creators, characters, or figures.
   - locationsOrSettings: Landmarks, architecture, biomes, or studio environments.
   - mediaOrGameElements: Game UI, animation style, camera era, props, or vehicle models.
8. searchQueriesSuggested: 3-4 high-precision search queries a researcher can use to locate exact uploads or re-edits.`;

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

    // Try primary model with exponential backoff, then fallback models if quota is exhausted
    const candidateModels = [
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite-preview',
      'gemini-2.5-flash',
    ];
    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastError: unknown = null;

    for (const modelName of candidateModels) {
      for (let attempt = 0; attempt < 2; attempt++) {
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
        } catch (err: unknown) {
          lastError = err;
          if (isQuotaError(err)) {
            if (attempt === 0) {
              await sleep(900);
              continue;
            }
            // Move to next fallback model in candidateModels
            break;
          }
          // Non-quota error on this model: try next model before failing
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

    const validConfidence =
      parsed.confidenceLevel === 'High' ||
      parsed.confidenceLevel === 'Medium' ||
      parsed.confidenceLevel === 'Exploratory'
        ? parsed.confidenceLevel
        : 'Medium';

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
    };

    res.json({ report });
  } catch (err: unknown) {
    const rawMessage = err instanceof Error ? err.message : 'Gemini analysis failed';
    const isQuota =
      rawMessage.includes('429') ||
      rawMessage.includes('RESOURCE_EXHAUSTED') ||
      rawMessage.toLowerCase().includes('quota');
    const isAuth =
      rawMessage.includes('403') ||
      rawMessage.includes('PERMISSION_DENIED') ||
      rawMessage.includes('API_KEY_INVALID');

    if (isQuota) {
      res.status(200).json({
        code: 'GEMINI_QUOTA_EXCEEDED',
        error:
          'Gemini API rate limit or free-tier quota reached (429 RESOURCE_EXHAUSTED). Wait a moment and retry, or select a billing-enabled API key in the AI Studio Settings > Secrets panel.',
      });
      return;
    }

    if (isAuth) {
      res.status(200).json({
        code: 'GEMINI_AUTH_ERROR',
        error:
          'Gemini API key permission denied or invalid. Please check or select your API key in the AI Studio Settings > Secrets panel.',
      });
      return;
    }

    res.status(200).json({ error: rawMessage });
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
    }: {
      frameId: string;
      timestamp: number;
      formattedTime: string;
      dataUrl: string;
      clientSerpApiKey?: string;
    } = req.body;

    if (!dataUrl) {
      res.status(200).json({ error: 'Missing frame JPEG dataUrl.' });
      return;
    }

    const envKey =
      process.env.SERPAPI_KEY && process.env.SERPAPI_KEY !== 'MY_SERPAPI_KEY'
        ? process.env.SERPAPI_KEY.trim()
        : '';
    const activeKey = (clientSerpApiKey || '').trim() || envKey;

    if (!activeKey) {
      res.status(200).json({
        code: 'MISSING_SERPAPI_KEY',
        error:
          'No SerpApi key found. Add SERPAPI_KEY in AI Studio Secrets or paste your SerpApi key in the FrameTrace Settings drawer.',
      });
      return;
    }

    const { mimeType, base64Data } = parseDataUrl(dataUrl);
    const binaryBuffer = Buffer.from(base64Data, 'base64');

    // Step 1: Upload JPEG via POST https://serpapi.com/image (multipart/form-data)
    const formData = new FormData();
    const blob = new Blob([binaryBuffer], { type: mimeType || 'image/jpeg' });
    formData.append('image', blob, `frame_${frameId || '0'}.jpg`);
    formData.append('api_key', activeKey);

    const uploadResponse = await fetch('https://serpapi.com/image', {
      method: 'POST',
      body: formData,
    });

    const uploadJson = (await uploadResponse.json().catch(() => ({}))) as {
      image_id?: string;
      error?: string;
    };

    if (!uploadResponse.ok || !uploadJson.image_id) {
      const errDetail =
        uploadJson.error || `SerpApi image upload returned HTTP ${uploadResponse.status}`;
      res.status(200).json({
        code: 'SERPAPI_UPLOAD_ERROR',
        error: `Google Lens image upload failed: ${errDetail}`,
      });
      return;
    }

    // Step 2: Query GET https://serpapi.com/search.json?engine=google_lens&image_id=...&api_key=...
    const searchUrl = new URL('https://serpapi.com/search.json');
    searchUrl.searchParams.set('engine', 'google_lens');
    searchUrl.searchParams.set('image_id', uploadJson.image_id);
    searchUrl.searchParams.set('api_key', activeKey);

    const lensResponse = await fetch(searchUrl.toString(), {
      method: 'GET',
    });

    const lensJson = (await lensResponse.json().catch(() => ({}))) as {
      visual_matches?: Array<{
        position?: number;
        title?: string;
        link?: string;
        source?: string;
        thumbnail?: string;
      }>;
      error?: string;
    };

    if (!lensResponse.ok || lensJson.error) {
      res.status(200).json({
        code: 'SERPAPI_SEARCH_ERROR',
        error: `Google Lens query failed: ${lensJson.error || `HTTP ${lensResponse.status}`}`,
      });
      return;
    }

    const visualMatches: RawVisualMatch[] = Array.isArray(lensJson.visual_matches)
      ? lensJson.visual_matches
          .filter((m) => Boolean(m && m.link))
          .map((m, idx) => ({
            title: m.title || m.source || 'Visual Match',
            link: m.link!,
            source: m.source,
            thumbnail: m.thumbnail,
            position: typeof m.position === 'number' ? m.position : idx + 1,
          }))
      : [];

    res.json({
      frameId,
      timestamp,
      formattedTime,
      imageId: uploadJson.image_id,
      matches: visualMatches,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Google Lens frame search failed';
    res.status(200).json({
      code: 'SERPAPI_NETWORK_ERROR',
      error: message,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FrameTrace server running on http://localhost:${PORT}`);
  });
}

startServer();
