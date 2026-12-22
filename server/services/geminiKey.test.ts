import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveActiveGeminiApiKey } from './geminiKey';

test('resolveActiveGeminiApiKey prefers explicit client key over header/body/env', () => {
  const prev = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'env-key';
  try {
    assert.equal(
      resolveActiveGeminiApiKey(
        { headers: { 'x-gemini-key': 'header-key' }, body: { clientGeminiApiKey: 'body-key' } },
        ' explicit-key '
      ),
      'explicit-key'
    );
    assert.equal(
      resolveActiveGeminiApiKey({
        headers: { 'x-gemini-key': 'header-key' },
        body: { clientGeminiApiKey: 'body-key' },
      }),
      'header-key'
    );
    assert.equal(
      resolveActiveGeminiApiKey({ body: { clientGeminiApiKey: 'body-key' } }),
      'body-key'
    );
    assert.equal(resolveActiveGeminiApiKey(null), 'env-key');
    assert.equal(
      resolveActiveGeminiApiKey({ headers: { 'x-gemini-key': 'MY_GEMINI_API_KEY' } }),
      'env-key'
    );
  } finally {
    if (prev === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prev;
  }
});

test('resolveActiveGeminiApiKey returns empty when nothing configured', () => {
  const prev = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    assert.equal(resolveActiveGeminiApiKey(null), '');
    assert.equal(resolveActiveGeminiApiKey({ headers: {}, body: {} }), '');
  } finally {
    if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
  }
});
