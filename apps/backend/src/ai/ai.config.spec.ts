import {
  DEFAULT_BASE_URL,
  DEFAULT_PRIMARY_MODEL,
  DEFAULT_REASONING_MODEL,
  META_BASE_URL,
  META_PRIMARY_MODEL,
  META_REASONING_MODEL,
  resolveAiConfig,
} from './ai.config';

function resolve(env: Record<string, string>) {
  return resolveAiConfig((key) => env[key]);
}

describe('resolveAiConfig provider switch', () => {
  it('defaults to openrouter with the pinned models when nothing is set', () => {
    const config = resolve({});
    expect(config.provider).toBe('openrouter');
    expect(config.apiKey).toBeUndefined();
    expect(config.baseUrl).toBe(DEFAULT_BASE_URL);
    expect(config.primaryModel).toBe(DEFAULT_PRIMARY_MODEL);
    expect(config.reasoningModel).toBe(DEFAULT_REASONING_MODEL);
  });

  it('uses the OpenRouter key and ignores the Meta key in openrouter mode', () => {
    const config = resolve({
      LLM_PROVIDER: 'openrouter',
      OPENROUTER_API_KEY: 'or-key',
      META_API_KEY: 'meta-key',
    });
    expect(config.provider).toBe('openrouter');
    expect(config.apiKey).toBe('or-key');
    expect(config.baseUrl).toBe(DEFAULT_BASE_URL);
    expect(config.primaryModel).toBe(DEFAULT_PRIMARY_MODEL);
    expect(config.reasoningModel).toBe(DEFAULT_REASONING_MODEL);
  });

  it('resolves Meta defaults when LLM_PROVIDER=meta', () => {
    const config = resolve({
      LLM_PROVIDER: 'meta',
      META_API_KEY: 'meta-key',
    });
    expect(config.provider).toBe('meta');
    expect(config.apiKey).toBe('meta-key');
    expect(config.baseUrl).toBe(META_BASE_URL);
    expect(config.baseUrl).toBe('https://api.meta.ai/v1');
    expect(config.primaryModel).toBe(META_PRIMARY_MODEL);
    expect(config.reasoningModel).toBe(META_REASONING_MODEL);
    expect(config.primaryModel).toBe('muse-wonder-1.0');
    expect(config.reasoningModel).toBe('muse-wonder-1.0');
  });

  it('ignores the OpenRouter key in meta mode', () => {
    const config = resolve({
      LLM_PROVIDER: 'meta',
      OPENROUTER_API_KEY: 'or-key',
    });
    expect(config.provider).toBe('meta');
    expect(config.apiKey).toBeUndefined();
  });

  it('lets LLM_BASE_URL and the model overrides win in both modes', () => {
    const meta = resolve({
      LLM_PROVIDER: 'meta',
      META_API_KEY: 'meta-key',
      LLM_BASE_URL: 'https://example.test/v1',
      LLM_MODEL_PRIMARY: 'custom/primary',
      LLM_MODEL_REASONING: 'custom/reasoning',
    });
    expect(meta.baseUrl).toBe('https://example.test/v1');
    expect(meta.primaryModel).toBe('custom/primary');
    expect(meta.reasoningModel).toBe('custom/reasoning');
    const openrouter = resolve({
      LLM_BASE_URL: 'https://example.test/v1',
      LLM_MODEL_PRIMARY: 'custom/primary',
    });
    expect(openrouter.baseUrl).toBe('https://example.test/v1');
    expect(openrouter.primaryModel).toBe('custom/primary');
    expect(openrouter.reasoningModel).toBe(DEFAULT_REASONING_MODEL);
  });

  it('treats LLM_PROVIDER case and surrounding whitespace loosely', () => {
    expect(resolve({ LLM_PROVIDER: ' Meta ' }).provider).toBe('meta');
    expect(resolve({ LLM_PROVIDER: 'OPENROUTER' }).provider).toBe('openrouter');
    expect(resolve({ LLM_PROVIDER: '  ' }).provider).toBe('openrouter');
  });

  it('fails loudly on an unrecognised LLM_PROVIDER instead of silently defaulting', () => {
    expect(() => resolve({ LLM_PROVIDER: 'groq' })).toThrow(
      'Invalid LLM_PROVIDER "groq": expected "openrouter" or "meta".',
    );
    expect(() => resolve({ LLM_PROVIDER: 'anthropic' })).toThrow(
      'Invalid LLM_PROVIDER',
    );
  });

  it('trims a blank key to undefined so the no-key fallback applies', () => {
    expect(
      resolve({ LLM_PROVIDER: 'meta', META_API_KEY: '   ' }).apiKey,
    ).toBeUndefined();
  });
});
