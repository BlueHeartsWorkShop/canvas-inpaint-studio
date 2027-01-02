import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOrExplain } from '../src/ai/errors';
import { fitOpenAISize } from '../src/ai/image-size';
import { openAIImagesProvider, sdWebUiProvider } from '../src/ai/providers';
import { testOpenAIConnection } from '../src/ai/providers/openai-provider';
import { testSdConnection } from '../src/ai/providers/sd-webui-provider';

const request = {
  imageBlob: new Blob(['i'], { type: 'image/png' }),
  maskBlob: new Blob(['m'], { type: 'image/png' }),
  width: 768,
  height: 512,
  prompt: 'moon',
  mode: 'inpaint' as const,
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('AI connection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fits sizes into the OpenAI limits', () => {
    for (const [w, h] of [[768, 512], [1024, 1024], [4000, 3000], [900, 300]] as const) {
      const size = fitOpenAISize(w, h);
      expect(size.width % 16).toBe(0);
      expect(size.height % 16).toBe(0);
      expect(size.width * size.height).toBeGreaterThanOrEqual(655_360);
    }
    expect(() => fitOpenAISize(1000, 200)).toThrow();
  });

  it('replaces a retired saved model and sends a valid size', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: [{ b64_json: btoa('x') }] }));
    await openAIImagesProvider.execute({ ...request, settings: { apiKey: 'sk', model: 'gpt-image-1' } });
    const form = spy.mock.calls[0]![1]!.body as FormData;
    expect(form.get('model')).toBe('gpt-image-2.6-flare');
    expect(form.get('size')).toBe('992x672');
  });

  it('explains a rejected OpenAI key', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ error: { message: 'bad key' } }, 401));
    await expect(testOpenAIConnection({ apiKey: 'sk' })).rejects.toThrow('올바르지 않습니다');
  });

  it('tells a CORS block from a server that is down', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.mode === 'no-cors') return new Response(null);
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchOrExplain('http://127.0.0.1:7860')).rejects.toThrow('CORS');
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchOrExplain('http://127.0.0.1:7860')).rejects.toThrow('연결할 수 없습니다');
  });

  it('checks a Stable Diffusion server and reads its img2img result', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({}, 404));
    await expect(testSdConnection({})).resolves.toMatchObject({ ok: false });
    vi.mocked(fetch).mockResolvedValueOnce(json({ images: [btoa('png')] }));
    const result = await sdWebUiProvider.execute({ ...request, settings: {} });
    expect(result.imageBlob.size).toBe(3);
    const [url, init] = vi.mocked(fetch).mock.calls[1]!;
    expect(url).toBe('http://127.0.0.1:7860/sdapi/v1/img2img');
    expect(JSON.parse(String(init!.body))).toMatchObject({ width: 768, height: 512, inpainting_fill: 1 });
  });
});
