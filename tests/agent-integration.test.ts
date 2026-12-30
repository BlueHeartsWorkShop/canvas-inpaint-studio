import {
  createDefaultAgentRegistry,
  type CanvasAgentEvent,
  type CanvasToolName,
} from '@blueheartsworkshop/canvas-agent-kit';
import { buildInpaintBundle } from '@blueheartsworkshop/canvas-compositor';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InpaintRequest } from '../src/ai/plugin';
import { useStudioEngine } from '../src/studio/useStudioEngine';

vi.mock('../src/studio/sample-artwork', () => ({
  createSampleArtworkDataUrl: () => 'data:image/png;base64,c2FtcGxl',
  loadImageElement: async () => new Image(),
}));

// jsdom lacks the Canvas 2D image pipeline. Keep the actual studio stores and history.
vi.mock('@blueheartsworkshop/canvas-compositor', async (importOriginal) => ({
  ...await importOriginal<typeof import('@blueheartsworkshop/canvas-compositor')>(),
  buildInpaintBundle: vi.fn(),
}));

const tools: CanvasToolName[] = [
  'inspect_canvas', 'configure_outpaint', 'refine_mask', 'edit_text_or_crop', 'run_inpaint', 'evaluate_result',
];

function completedTools(events: CanvasAgentEvent[]) {
  return new Set(events.flatMap((event) => event.type === 'tool-end' ? [event.tool] : []));
}

describe('studio canvas agent integration', () => {
  let root: Root;
  let engine: ReturnType<typeof useStudioEngine>;
  const execute = vi.fn(async (request: InpaintRequest) => ({
    imageBlob: request.imageBlob,
    revisedPrompt: request.prompt,
  }));

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('Path2D', class {
      moveTo() {}
      lineTo() {}
      closePath() {}
    });
    vi.mocked(buildInpaintBundle).mockImplementation(async (_layers, { width, height, crop, outpaintPadding }) => ({
      imageCanvas: document.createElement('canvas'),
      maskCanvas: document.createElement('canvas'),
      imageBlob: new Blob(['image'], { type: 'image/png' }),
      maskBlob: new Blob(['mask'], { type: 'image/png' }),
      width: (crop?.rect.width ?? width) + (outpaintPadding?.left ?? 0) + (outpaintPadding?.right ?? 0),
      height: (crop?.rect.height ?? height) + (outpaintPadding?.top ?? 0) + (outpaintPadding?.bottom ?? 0),
      maskedPixelCount: 1,
      totalPixelCount: width * height,
      alphaRatio: 1 / (width * height),
    }));
    execute.mockClear();
    root = createRoot(document.createElement('div'));
    function Harness() {
      engine = useStudioEngine();
      return null;
    }
    await act(async () => root.render(createElement(Harness)));
    await act(async () => {
      engine.registry.register({ id: 'test-provider', name: 'Test provider', description: '', fields: [], validateSettings: () => null, execute });
      engine.selectProvider('test-provider');
    });
    const alpha = engine.maskEngineRef.current.getAlphaMask();
    alpha.data[20 * alpha.width + 20] = 255;
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  function studioSnapshot() {
    return {
      doc: engine.doc,
      crop: engine.cropState,
      mode: engine.mode,
      padding: engine.outpaintPadding,
      mask: new Uint8Array(engine.maskEngineRef.current.getAlphaMask().data),
    };
  }

  async function expectUndoRestores(before: ReturnType<typeof studioSnapshot>) {
    expect(engine.core.history.getSnapshot().undoCount).toBe(1);
    await act(async () => engine.core.history.undo());
    expect(studioSnapshot()).toEqual(before);
    expect(engine.core.history.getSnapshot().canUndo).toBe(false);
  }

  it('executes all six tools with the default local planner and undoes the turn', async () => {
    expect(engine.agentRegistry.list().map(({ id }) => id)).toEqual(['local-planner', 'pi-agent', 'deep-agents']);
    expect(engine.activeAgentId).toBe('local-planner');
    const before = studioSnapshot();
    const instruction = '16:9 비율로 아웃페인트 확장하고 마스크를 팽창하고 텍스트 "Aurora" 추가';
    await act(async () => engine.setAgentInstruction(instruction));
    await act(async () => engine.runAgent());

    expect(engine.agentStatus.error).toBeNull();
    expect(completedTools(engine.agentEvents)).toEqual(new Set(tools));
    expect(engine.agentEvents.at(-1)?.type).toBe('done');
    expect(engine.doc.layers).toHaveLength(before.doc.layers.length + 2);
    expect(engine.outpaintPadding).toEqual({ top: 0, right: 71, bottom: 0, left: 71 });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ mode: 'outpaint', prompt: instruction, width: 910, height: 512 }));
    expect(studioSnapshot().mask).not.toEqual(before.mask);
    const after = studioSnapshot();
    await expectUndoRestores(before);
    await act(async () => engine.core.history.redo());
    expect(studioSnapshot()).toEqual(after);
  });

  it('runs the default Deep Agents orchestrator with the studio host', async () => {
    const before = studioSnapshot();
    await act(async () => engine.selectAgent('deep-agents'));
    expect(engine.agentSettingsMap['deep-agents']?.maxRetries).toBe(2);
    await act(async () => engine.runAgent());

    expect(engine.agentStatus.error).toBeNull();
    expect(completedTools(engine.agentEvents)).toEqual(new Set(tools.filter((tool) => tool !== 'edit_text_or_crop')));
    expect(execute).toHaveBeenCalledOnce();
    await expectUndoRestores(before);
  });

  it('executes all six tools through the Deep Agents factory and joins a nested transaction', async () => {
    const adapter = createDefaultAgentRegistry({
      deepAgents: {
        deepAgentFactory: async ({ tools: registered, request }) => {
          const call = async (name: CanvasToolName, input: object = {}) => {
            const tool = registered.find((entry) => entry.name === name);
            if (!tool) throw new Error(`Missing tool ${name}`);
            return JSON.parse(await tool.func(input));
          };
          const inspection = await call('inspect_canvas');
          expect(inspection).toMatchObject({
            width: 768, height: 512, mode: 'inpaint',
            maskAlphaRatio: 1 / (768 * 512), maskBounds: { x: 20, y: 20, width: 1, height: 1 },
          });
          await call('configure_outpaint', { padding: { top: 25, left: 12 } });
          await request.host.runInTransaction('Retouch', async () => {
            await call('refine_mask', { operation: 'dilate', iterations: 2 });
            await call('edit_text_or_crop', { action: 'update-text', layerId: 'text-title', text: 'New title', color: '#00ff00' });
            await call('edit_text_or_crop', { action: 'crop-rotate', degrees: 90 });
            await call('edit_text_or_crop', { action: 'crop-flip-x' });
            const result = await call('run_inpaint', {
              mode: 'outpaint', prompt: 'A dark sky', outpaintPadding: { bottom: 35 }, negativePrompt: 'clouds', strength: 0,
            });
            expect(result).toMatchObject({ ok: true, layerId: expect.any(String), revisedPrompt: 'A dark sky' });
            expect(await call('evaluate_result', { instruction: request.instruction, expectedMode: 'outpaint' }))
              .toMatchObject({ pass: true, score: 1 });
          });
          return 'Completed the edit';
        },
      },
    }).get('deep-agents')!;
    await act(async () => {
      engine.agentRegistry.register(adapter);
      engine.selectAgent(adapter.id);
    });
    const before = studioSnapshot();
    await act(async () => engine.runAgent());

    expect(engine.agentStatus).toEqual({ busy: false, error: null, message: 'Completed the edit' });
    expect(completedTools(engine.agentEvents)).toEqual(new Set(tools));
    expect(engine.cropState).toMatchObject({ rotation: 90, flipX: true });
    expect(engine.doc.layers.find(({ id }) => id === 'text-title'))
      .toMatchObject({ textData: { text: 'New title', fill: '#00ff00' } });
    expect(engine.outpaintPadding).toEqual({ top: 25, right: 64, bottom: 35, left: 12 });
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'outpaint', prompt: 'A dark sky', negativePrompt: 'clouds', strength: 0,
    }));
    expect(buildInpaintBundle).toHaveBeenLastCalledWith(expect.any(Array), expect.objectContaining({
      outpaintPadding: engine.outpaintPadding, crop: expect.objectContaining({ rotation: 90, flipX: true }),
    }));
    await expectUndoRestores(before);
  });

  it('aborts a running provider and rolls back the pending agent edits', async () => {
    const before = studioSnapshot();
    let providerStarted!: () => void;
    const started = new Promise<void>((resolve) => { providerStarted = resolve; });
    execute.mockImplementationOnce((request) => new Promise((_resolve, reject) => {
      request.signal?.addEventListener('abort', () => reject(request.signal?.reason), { once: true });
      providerStarted();
    }));

    await act(async () => {
      const turn = engine.runAgent();
      await started;
      engine.cancelAgent();
      await turn;
    });

    expect(engine.agentStatus).toEqual({ busy: false, error: null, message: '작업이 취소되었습니다.' });
    expect(studioSnapshot()).toEqual(before);
    expect(engine.core.history.getSnapshot().canUndo).toBe(false);
  });
});
