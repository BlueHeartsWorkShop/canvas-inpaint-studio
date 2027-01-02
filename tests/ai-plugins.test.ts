import { afterEach, describe, expect, it, vi } from 'vitest';
import { InpaintPluginRegistry } from '../src/ai/plugin';
import {
  createDefaultPluginRegistry,
  customHttpProvider,
  localDemoProvider,
  openAIImagesProvider,
} from '../src/ai/providers';

describe('AI inpainting plugin registry & providers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers, switches, and unregisters plugins cleanly', () => {
    const registry = createDefaultPluginRegistry();
    expect(registry.list().map((p) => p.id)).toEqual(['local-demo', 'openai-images', 'sd-webui', 'custom-http']);
    expect(registry.getActiveId()).toBe('local-demo');

    registry.setActiveId('openai-images');
    expect(registry.getActive()?.id).toBe('openai-images');

    expect(() => registry.setActiveId('non-existent')).toThrow();

    registry.unregister('openai-images');
    expect(registry.getActiveId()).toBe('local-demo');
  });

  it('validates provider settings and executes local-demo simulator', async () => {
    expect(openAIImagesProvider.validateSettings({})).not.toBeNull();
    expect(openAIImagesProvider.validateSettings({ apiKey: 'sk-test' })).toBeNull();

    expect(customHttpProvider.validateSettings({})).not.toBeNull();
    expect(customHttpProvider.validateSettings({ endpoint: 'not-a-url' })).not.toBeNull();
    expect(customHttpProvider.validateSettings({ endpoint: 'https://example.com/inpaint' })).toBeNull();

    const res = await localDemoProvider.execute({
      imageBlob: new Blob(['img'], { type: 'image/png' }),
      maskBlob: new Blob(['msk'], { type: 'image/png' }),
      width: 64,
      height: 64,
      prompt: 'test sky',
      mode: 'inpaint',
      settings: { latencyMs: 0 },
    });
    expect(res.imageBlob).toBeInstanceOf(Blob);
    expect(res.revisedPrompt).toContain('test sky');
  });

  it('posts multipart FormData for openai-images and parses b64_json', async () => {
    const fakePngBase64 = btoa('PNGDATA');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: [{ b64_json: fakePngBase64, revised_prompt: 'edited' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const res = await openAIImagesProvider.execute({
      imageBlob: new Blob(['i'], { type: 'image/png' }),
      maskBlob: new Blob(['m'], { type: 'image/png' }),
      width: 256,
      height: 256,
      prompt: 'neon city',
      mode: 'inpaint',
      settings: { apiKey: 'sk-demo', model: 'gpt-image-1', baseUrl: 'https://api.openai.com/v1' },
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res.revisedPrompt).toBe('edited');
    expect(res.imageBlob).toBeInstanceOf(Blob);
  });

  it('supports custom-http JSON response with imageBase64', async () => {
    const registry = new InpaintPluginRegistry();
    registry.register(customHttpProvider);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ imageBase64: btoa('CUSTOM') }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const res = await customHttpProvider.execute({
      imageBlob: new Blob(['i'], { type: 'image/png' }),
      maskBlob: new Blob(['m'], { type: 'image/png' }),
      width: 128,
      height: 128,
      prompt: 'mountain',
      mode: 'outpaint',
      settings: { endpoint: 'http://localhost:8080/inpaint', format: 'multipart' },
    });
    expect(res.imageBlob).toBeInstanceOf(Blob);
  });
});
