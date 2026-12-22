import { GoogleGenAI } from '@google/genai';
import { FRAMETRACE_UNAVAILABLE_MESSAGE } from '../search/qaEngine';

/**
 * Bring-your-own-key resolution for Gemini (web deployment).
 *
 * Precedence: explicit client key argument, then the `x-gemini-key` request
 * header, then `clientGeminiApiKey` in the JSON body, then the server's
 * GEMINI_API_KEY environment variable. The key is used for this request only
 * and is never persisted server-side.
 */
export function resolveActiveGeminiApiKey(
  req?: {
    headers?: Record<string, string | string[] | undefined>;
    body?: Record<string, unknown>;
  } | null,
  explicitClientKey?: string | null
): string {
  const clean = (value: unknown): string => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return trimmed && trimmed !== 'MY_GEMINI_API_KEY' ? trimmed : '';
  };

  const fromExplicit = clean(explicitClientKey);
  if (fromExplicit) return fromExplicit;

  const headers = req?.headers || {};
  const headerVal = headers['x-gemini-key'] || headers['gemini-api-key'];
  const fromHeader = clean(Array.isArray(headerVal) ? headerVal[0] : headerVal);
  if (fromHeader) return fromHeader;

  const fromBody = clean(req?.body?.clientGeminiApiKey);
  if (fromBody) return fromBody;

  return clean(process.env.GEMINI_API_KEY);
}

export function hasActiveGeminiApiKey(
  req?: {
    headers?: Record<string, string | string[] | undefined>;
    body?: Record<string, unknown>;
  } | null
): boolean {
  return resolveActiveGeminiApiKey(req) !== '';
}

export function getGeminiClient(
  req?: {
    headers?: Record<string, string | string[] | undefined>;
    body?: Record<string, unknown>;
  } | null
): GoogleGenAI {
  const apiKey = resolveActiveGeminiApiKey(req);
  if (!apiKey) {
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
