import {
  createDefaultAgentRegistry,
  type AgentSettings,
  type CanvasAgentEvent,
  type CanvasAgentHost,
  type EvaluateResultOutput,
  type OutpaintPadding,
} from '@blueheartsworkshop/canvas-agent-kit';
import {
  buildInpaintBundle,
  type CompositorCropTransform,
  type CompositorLayer,
  exportCompositeBlob,
} from '@blueheartsworkshop/canvas-compositor';
import {
  CanvasEditableTextController,
  type EditableTextSnapshot,
} from '@blueheartsworkshop/canvas-editable-text';
import {
  addLayer,
  type BlendMode,
  type CanvasDocument,
  type CanvasLayer,
  createDocument,
  duplicateLayer,
  LayerDocumentStore,
  removeLayer,
  reorderLayer,
  setLayerBlendMode,
  setLayerLocked,
  setLayerOpacity,
  setLayerVisibility,
  type TextLayer,
  updateLayer,
} from '@blueheartsworkshop/canvas-layer-model';
import {
  combineMasks,
  contoursToPath2D,
  dilateMask,
  erodeMask,
  floodFill,
  invertMask,
  simplifyContours,
  traceContours,
} from '@blueheartsworkshop/canvas-magic-wand';
import {
  type BrushMode,
  type BrushSettings,
  isEmptyBounds,
  MaskBrushEngine,
} from '@blueheartsworkshop/canvas-mask-brush';
import { CropperController, type CropState, ViewportController, type ViewportState } from 'canvas-viewport-cropper';
import { EditorCore, type ToolDefinition, type TransactionContext } from 'editor-command-core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { blobToDataURL, type InpaintProviderSettings } from '../ai/plugin';
import { createDefaultPluginRegistry } from '../ai/providers';
import { canvasToBlob, renderComparisonCanvas } from './compare-export';
import { clipResultImageToMask, extractMaskAlphaFromBlob } from './mask-composite';
import { MAX_PROJECT_FILE_BYTES, parseStudioProject, serializeStudioProject } from './project-io';
import { createSampleArtworkDataUrl, loadImageElement } from './sample-artwork';

export type StudioToolId = 'select' | 'pan' | 'crop' | 'magic-wand' | 'brush' | 'eraser' | 'text';

const DEFAULT_WIDTH = 768;
const DEFAULT_HEIGHT = 512;

export interface MagicWandOptions {
  tolerance: number;
  contiguous: boolean;
  combineOp: 'replace' | 'add' | 'subtract';
}

export type OutpaintPaddingState = OutpaintPadding;

interface InpaintOverrides {
  prompt?: string;
  mode?: 'inpaint' | 'outpaint';
  outpaintPadding?: OutpaintPaddingState;
  signal?: AbortSignal;
  negativePrompt?: string;
  strength?: number;
}

interface InpaintResult {
  ok: boolean;
  layerId?: string;
  revisedPrompt?: string;
  message: string;
}

const ASPECT_RATIOS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:3': 4 / 3 };
const PADDING_SIDES = ['top', 'right', 'bottom', 'left'] as const;

function mergePadding(current: OutpaintPadding, patch?: Partial<OutpaintPadding>): OutpaintPadding {
  const padding = { ...current };
  for (const side of PADDING_SIDES) {
    const value = patch?.[side];
    if (value !== undefined && Number.isFinite(value)) padding[side] = Math.max(0, Math.round(value));
  }
  return padding;
}

export interface StudioStatus {
  busy: boolean;
  message: string;
  error: string | null;
}

const STORAGE_KEY = 'canvas-inpaint-studio:v1';

function readJsonStorage(storage: Storage | undefined, key: string): Record<string, unknown> {
  try {
    if (!storage) return {};
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeJsonStorage(storage: Storage | undefined, key: string, value: unknown): void {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function stripSecrets<T extends { id: string; fields: readonly { key: string; type: string }[] }>(
  items: readonly T[],
  map: Record<string, Record<string, unknown>>,
) {
  const publicMap: Record<string, Record<string, unknown>> = {};
  for (const item of items) {
    const secretKeys = new Set(item.fields.filter((f) => f.type === 'password').map((f) => f.key));
    const src = map[item.id] ?? {};
    const pub: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(src)) {
      if (!secretKeys.has(k)) pub[k] = v;
    }
    publicMap[item.id] = pub;
  }
  return publicMap;
}

const TOOL_DEFINITIONS: ToolDefinition<StudioToolId, unknown>[] = [
  { id: 'select', label: '선택', shortcut: 'v' },
  { id: 'pan', label: '팬 (이동)', shortcut: 'h', holdShortcut: 'Space' },
  { id: 'crop', label: '크롭', shortcut: 'c' },
  { id: 'magic-wand', label: '매직 완드', shortcut: 'w' },
  { id: 'brush', label: '마스크 브러시', shortcut: 'b' },
  { id: 'eraser', label: '마스크 지우개', shortcut: 'e' },
  { id: 'text', label: '텍스트', shortcut: 't' },
];

/** Resizes a text box to its content so the whole text is clickable. */
function fitTextBox(data: EditableTextSnapshot): EditableTextSnapshot {
  const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ctx) return data;
  ctx.font = `${data.fontStyle} ${data.fontSize}px ${data.fontFamily}`;
  const lines = data.text.split('\n');
  const pad = data.padding * 2;
  const width = Math.max(40, Math.ceil(Math.max(...lines.map((line) => ctx.measureText(line).width))) + pad);
  const height = Math.ceil(lines.length * data.fontSize * data.lineHeight) + pad;
  return { ...data, width, height };
}

export function useStudioEngine() {
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const agentRegistry = useMemo(() => createDefaultAgentRegistry(), []);
  const registry = useMemo(() => createDefaultPluginRegistry(), []);
  const core = useMemo(
    () =>
      new EditorCore<StudioToolId, unknown>({
        history: { maxDepth: 100 },
        toolset: {
          initialTool: 'brush',
          tools: TOOL_DEFINITIONS,
          context: {},
        },
      }),
    [],
  );

  const docStore = useMemo(
    () =>
      new LayerDocumentStore(
        createDocument({
          name: 'Studio Project',
          width: DEFAULT_WIDTH,
          height: DEFAULT_HEIGHT,
          backgroundColor: '#0f172a',
        }),
      ),
    [],
  );

  const viewport = useMemo(
    () =>
      new ViewportController({
        minZoom: 0.2,
        maxZoom: 12,
      }),
    [],
  );

  const cropper = useMemo(
    () =>
      new CropperController({
        width: DEFAULT_WIDTH,
        height: DEFAULT_HEIGHT,
      }),
    [],
  );

  const maskEngineRef = useRef<MaskBrushEngine>(new MaskBrushEngine(DEFAULT_WIDTH, DEFAULT_HEIGHT));
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const contourPathRef = useRef<Path2D | null>(null);
  const textControllerRef = useRef<CanvasEditableTextController | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const agentAbortRef = useRef<AbortController | null>(null);
  const agentTransactionDepth = useRef(0);
  const nextLayerNumber = useRef(0);
  const importSeqRef = useRef(0);

  const pruneImageCache = useCallback((snapshot: CanvasDocument) => {
    const keep = new Set<string>();
    for (const layer of snapshot.layers) {
      if ((layer.kind === 'image' || layer.kind === 'raster') && layer.src) {
        keep.add(layer.src);
      }
    }
    for (const key of imageCacheRef.current.keys()) {
      if (!keep.has(key)) imageCacheRef.current.delete(key);
    }
  }, []);
  const [activeAgentId, setActiveAgentId] = useState(() => {
    if (typeof window === 'undefined') return 'local-planner';
    const saved = readJsonStorage(window.localStorage, STORAGE_KEY);
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('agent');
    if (fromQuery && agentRegistry.get(fromQuery)) {
      agentRegistry.setActiveId(fromQuery);
      return fromQuery;
    }
    const fromSaved = typeof saved.activeAgentId === 'string' ? saved.activeAgentId : '';
    if (fromSaved && agentRegistry.get(fromSaved)) {
      agentRegistry.setActiveId(fromSaved);
      return fromSaved;
    }
    return 'local-planner';
  });
  const [agentSettingsMap, setAgentSettingsMap] = useState<Record<string, AgentSettings>>(() => {
    const saved = typeof window !== 'undefined' ? readJsonStorage(window.localStorage, STORAGE_KEY) : {};
    const savedAgents = (saved.agentSettings ?? {}) as Record<string, AgentSettings>;
    const map: Record<string, AgentSettings> = {};
    for (const adapter of agentRegistry.list()) {
      map[adapter.id] = {
        ...agentRegistry.getDefaultSettings(adapter.id),
        ...(savedAgents[adapter.id] ?? {}),
      };
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const agentEndpoint = params.get('agentEndpoint');
      const agentModel = params.get('agentModel');
      const current = agentRegistry.get(activeAgentId);
      const targetId = current?.fields.some((f) => f.key === 'endpointUrl') ? current.id : 'pi-agent';
      if (map[targetId]) {
        if (agentEndpoint) map[targetId] = { ...map[targetId], endpointUrl: agentEndpoint };
        if (agentModel) map[targetId] = { ...map[targetId], model: agentModel };
      }
    }
    return map;
  });
  const [agentInstruction, setAgentInstruction] = useState('16:9 비율로 아웃페인트 확장하고 마스크를 살짝 팽창해줘');
  const [agentEvents, setAgentEvents] = useState<CanvasAgentEvent[]>([]);
  const [agentStatus, setAgentStatus] = useState<StudioStatus>({ busy: false, message: '준비됨', error: null });

  const [primaryColor, setPrimaryColor] = useState('#38bdf8');
  const [brushSettings, setBrushSettings] = useState<Omit<BrushSettings, 'mode'>>({
    radius: 26,
    hardness: 0.65,
    opacity: 0.9,
    spacing: 0.22,
    pressureSensitivity: true,
  });
  const [wandOptions, setWandOptions] = useState<MagicWandOptions>({
    tolerance: 36,
    contiguous: true,
    combineOp: 'replace',
  });
  const [maskVisible, setMaskVisible] = useState(true);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(0.5);
  const [peekOriginal, setPeekOriginal] = useState(false);
  const [fitTrigger, setFitTrigger] = useState(0);
  const requestFitViewport = useCallback(() => setFitTrigger((v) => v + 1), []);
  const [clipToMask, setClipToMaskState] = useState(() => {
    if (typeof window === 'undefined') return true;
    const saved = readJsonStorage(window.localStorage, STORAGE_KEY);
    return typeof saved.clipToMask === 'boolean' ? saved.clipToMask : true;
  });
  const [maskFeatherPx, setMaskFeatherPxState] = useState(() => {
    if (typeof window === 'undefined') return 6;
    const saved = readJsonStorage(window.localStorage, STORAGE_KEY);
    const v = saved.maskFeatherPx;
    if (typeof v === 'number' && Number.isFinite(v)) {
      return Math.max(0, Math.min(32, Math.round(v)));
    }
    return 6;
  });
  const clipToMaskRef = useRef(clipToMask);
  const maskFeatherPxRef = useRef(maskFeatherPx);
  const setClipToMask = useCallback((next: boolean) => {
    clipToMaskRef.current = next;
    setClipToMaskState(next);
  }, []);
  const setMaskFeatherPx = useCallback((next: number) => {
    const clamped = Number.isFinite(next) ? Math.max(0, Math.min(32, Math.round(next))) : 6;
    maskFeatherPxRef.current = clamped;
    setMaskFeatherPxState(clamped);
  }, []);
  const [activeProviderId, setActiveProviderId] = useState<string>(() => {
    if (typeof window === 'undefined') return registry.getActiveId() ?? 'local-demo';
    const saved = readJsonStorage(window.localStorage, STORAGE_KEY);
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('provider');
    const registered = new Set(registry.list().map((p) => p.id));
    if (fromQuery && registered.has(fromQuery)) {
      registry.setActiveId(fromQuery);
      return fromQuery;
    }
    const fromSaved = typeof saved.activeProviderId === 'string' ? saved.activeProviderId : '';
    if (fromSaved && registered.has(fromSaved)) {
      registry.setActiveId(fromSaved);
      return fromSaved;
    }
    return registry.getActiveId() ?? 'local-demo';
  });
  const [providerSettingsMap, setProviderSettingsMap] = useState<Record<string, InpaintProviderSettings>>(() => {
    const saved = typeof window !== 'undefined' ? readJsonStorage(window.localStorage, STORAGE_KEY) : {};
    const savedProviders = (saved.providerSettings ?? {}) as Record<string, InpaintProviderSettings>;
    const map: Record<string, InpaintProviderSettings> = {};
    for (const plugin of registry.list()) {
      map[plugin.id] = {
        ...registry.getDefaultSettings(plugin),
        ...(savedProviders[plugin.id] ?? {}),
      };
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const endpoint = params.get('endpoint');
      const format = params.get('format');
      if (map['custom-http']) {
        if (endpoint) map['custom-http'] = { ...map['custom-http'], endpoint };
        if (format === 'multipart' || format === 'json') {
          map['custom-http'] = { ...map['custom-http'], format };
        }
      }
    }
    return map;
  });

  // Read through a ref so a run started right after connecting sees the new settings.
  const providerSettingsRef = useRef(providerSettingsMap);
  providerSettingsRef.current = providerSettingsMap;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    writeJsonStorage(window.localStorage, STORAGE_KEY, {
      activeProviderId,
      providerSettings: stripSecrets(registry.list(), providerSettingsMap),
      activeAgentId,
      agentSettings: stripSecrets(agentRegistry.list(), agentSettingsMap),
      clipToMask,
      maskFeatherPx,
    });
  }, [registry, agentRegistry, activeProviderId, providerSettingsMap, activeAgentId, agentSettingsMap, clipToMask, maskFeatherPx]);
  const [prompt, setPrompt] = useState('산 위로 빛나는 오로라 하늘');
  const [mode, setModeState] = useState<'inpaint' | 'outpaint'>('inpaint');
  const [outpaintPadding, setOutpaintPaddingState] = useState<OutpaintPaddingState>({
    top: 0,
    right: 64,
    bottom: 0,
    left: 64,
  });
  const modeRef = useRef(mode);
  const paddingRef = useRef(outpaintPadding);
  const setMode = useCallback((next: typeof mode) => {
    modeRef.current = next;
    setModeState(next);
  }, []);
  const setOutpaintPadding = useCallback((
    update: OutpaintPaddingState | ((previous: OutpaintPaddingState) => OutpaintPaddingState),
  ) => {
    const next = typeof update === 'function' ? update(paddingRef.current) : update;
    paddingRef.current = next;
    setOutpaintPaddingState(next);
  }, []);
  const [status, setStatus] = useState<StudioStatus>({
    busy: false,
    message: '준비됨',
    error: null,
  });

  const [hasMask, setHasMask] = useState(false);
  const refreshContours = useCallback(() => {
    const binary = maskEngineRef.current.toBinaryMask(128);
    if (isEmptyBounds(binary.bounds)) {
      contourPathRef.current = null;
      setHasMask(false);
      return;
    }
    setHasMask(true);
    const contours = simplifyContours(traceContours(binary), 1.2);
    contourPathRef.current = contoursToPath2D(contours);
  }, []);

  // Load initial sample artwork once
  useEffect(() => {
    const sampleUrl = createSampleArtworkDataUrl(DEFAULT_WIDTH, DEFAULT_HEIGHT);
    if (!sampleUrl) return;
    let cancelled = false;
    loadImageElement(sampleUrl)
      .then((img) => {
        if (cancelled) return;
        imageCacheRef.current.set(sampleUrl, img);
        docStore.dispatch((doc) => {
          if (doc.layers.length > 0) return doc;
          let next = addLayer(doc, {
            id: 'bg-sample',
            kind: 'image',
            name: '원본 이미지',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: 0,
            y: 0,
            rotation: 0,
            width: DEFAULT_WIDTH,
            height: DEFAULT_HEIGHT,
            src: sampleUrl,
          });
          next = addLayer(next, {
            id: 'mask-main',
            kind: 'mask',
            name: '인페인트 마스크',
            visible: true,
            locked: false,
            opacity: 0.5,
            blendMode: 'source-over',
            x: 0,
            y: 0,
            rotation: 0,
            width: DEFAULT_WIDTH,
            height: DEFAULT_HEIGHT,
            tintColor: '#fb7185',
          });
          next = addLayer(next, {
            id: 'text-title',
            kind: 'text',
            name: '제목 텍스트',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: 42,
            y: 420,
            rotation: 0,
            textData: {
              version: 1,
              id: 'text-title',
              text: 'Canvas Inpaint Studio',
              x: 42,
              y: 420,
              width: 340,
              height: 48,
              fontSize: 30,
              fontFamily: 'system-ui, sans-serif',
              fontStyle: 'bold',
              fill: '#f8fafc',
              align: 'left',
              lineHeight: 1.2,
              padding: 6,
              rotation: 0,
            },
          });
          return next;
        });
        bump();
      })
      .catch(() => {
        // Ignore in headless test environment
      });
    return () => {
      cancelled = true;
    };
  }, [docStore, bump]);

  const runInpaintRef = useRef<(() => void) | null>(null);
  const deleteLayerRef = useRef<((id: string) => void) | null>(null);
  const selectedLayerIdRef = useRef<string | null>(selectedLayerId);
  selectedLayerIdRef.current = selectedLayerId;

  // Subscribe to core stores & bind keyboard shortcuts
  useEffect(() => {
    const unsubDoc = docStore.subscribe(bump);
    const unsubVp = viewport.subscribe(bump);
    const unsubCrop = cropper.subscribe(bump);
    const unsubTool = core.toolset.subscribe(bump);
    const unsubHist = core.history.subscribe(bump);
    const unsubReg = registry.subscribe(() => {
      setActiveProviderId(registry.getActiveId() ?? 'local-demo');
      bump();
    });
    const unbindShortcuts = core.toolset.bindShortcuts(window);

    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // A modal dialog owns the keyboard while it is open.
      if (document.querySelector('dialog[open]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        runInpaintRef.current?.();
        return;
      }
      if (isEditableTarget(e.target)) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (agentAbortRef.current) return;
        if (e.shiftKey) void core.history.redo();
        else void core.history.undo();
        return;
      }
      if (e.key === '[') {
        e.preventDefault();
        setBrushSettings((prev) => ({ ...prev, radius: Math.max(2, prev.radius - 4) }));
        return;
      }
      if (e.key === ']') {
        e.preventDefault();
        setBrushSettings((prev) => ({ ...prev, radius: Math.min(120, prev.radius + 4) }));
        return;
      }
      if (e.key === '0' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setFitTrigger((v) => v + 1);
        return;
      }
      if (e.key === '1' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        viewport.zoomAt({ x: viewport.getState().x, y: viewport.getState().y }, 1);
        return;
      }
      if (e.key === 'Escape') {
        setCompareMode(false);
        return;
      }
      if (e.key === '\\') {
        setPeekOriginal(true);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey) {
        const id = selectedLayerIdRef.current;
        const tool = core.toolset.getSnapshot().activeTool;
        if (!id || (tool !== 'select' && tool !== 'text')) return;
        const layer = docStore.getSnapshot().layers.find((l) => l.id === id);
        if (layer && layer.kind === 'text' && !layer.locked) {
          e.preventDefault();
          deleteLayerRef.current?.(id);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === '\\') {
        setPeekOriginal(false);
      }
    };
    const onBlur = () => setPeekOriginal(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      agentAbortRef.current?.abort();
      activeAbortRef.current?.abort();
      unsubDoc();
      unsubVp();
      unsubCrop();
      unsubTool();
      unsubHist();
      unsubReg();
      unbindShortcuts();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      textControllerRef.current?.destroy();
      textControllerRef.current = null;
    };
  }, [core, docStore, viewport, cropper, registry, bump]);

  const doc = docStore.getSnapshot();
  const activeTool = core.toolset.getSnapshot().activeTool;
  const viewportState: ViewportState = viewport.getState();
  const cropState: CropState = cropper.getState();

  const setTool = useCallback(
    (tool: StudioToolId) => {
      core.toolset.activate(tool);
      bump();
    },
    [core, bump],
  );

  const buildCompositorLayers = useCallback(
    (snapshot: CanvasDocument, includeMasks = false): CompositorLayer[] => {
      const result: CompositorLayer[] = [];
      for (const layer of snapshot.layers) {
        if (!layer.visible || layer.opacity <= 0) continue;
        if (layer.kind === 'image' || layer.kind === 'raster') {
          if (!layer.src) continue;
          const img = imageCacheRef.current.get(layer.src);
          if (!img) continue;
          result.push({
            kind: layer.kind,
            source: img,
            x: layer.x,
            y: layer.y,
            width: layer.width,
            height: layer.height,
            rotation: layer.rotation,
            opacity: layer.opacity,
            blendMode: layer.blendMode,
            visible: layer.visible,
          });
        } else if (layer.kind === 'text') {
          result.push({
            kind: 'text',
            textData: layer.textData,
            opacity: layer.opacity,
            blendMode: layer.blendMode,
            visible: layer.visible,
          });
        } else if (layer.kind === 'mask' && includeMasks) {
          result.push({
            kind: 'mask',
            data: maskEngineRef.current.getAlphaMask().data,
            width: maskEngineRef.current.width,
            height: maskEngineRef.current.height,
            isBinary: false,
            tintColor: [251, 113, 133],
            opacity: layer.opacity,
            visible: layer.visible,
          });
        }
      }
      return result;
    },
    [],
  );

  const commitDocumentChange = useCallback(
    (label: string, updater: (prev: CanvasDocument) => CanvasDocument, tx?: TransactionContext) => {
      if (!tx && agentAbortRef.current) return;
      const before = docStore.getSnapshot();
      const after = updater(before);
      if (after === before) return;
      const command = {
        label,
        execute: () => {
          docStore.setSnapshot(after);
          bump();
        },
        undo: () => {
          docStore.setSnapshot(before);
          bump();
        },
      };
      return tx ? tx.execute(command) : core.history.execute(command);
    },
    [core, docStore, bump],
  );

  const loadImageFile = useCallback(
    async (file: File) => {
      if (agentAbortRef.current || activeAbortRef.current) {
        const err = new Error('AI 작업이 실행 중일 때는 이미지를 불러올 수 없습니다.');
        setStatus({ busy: false, message: '', error: err.message });
        throw err;
      }
      const reqId = ++importSeqRef.current;
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error ?? new Error('파일 읽기 실패'));
          reader.readAsDataURL(file);
        });
        const img = await loadImageElement(dataUrl);
        if (agentAbortRef.current || activeAbortRef.current || reqId !== importSeqRef.current) return;

        const scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));

        const nextDoc = createDocument({
          name: file.name,
          width: w,
          height: h,
          backgroundColor: '#0f172a',
          layers: [
            {
              id: `img-${Date.now()}`,
              kind: 'image',
              name: file.name,
              visible: true,
              locked: false,
              opacity: 1,
              blendMode: 'source-over',
              x: 0,
              y: 0,
              rotation: 0,
              width: w,
              height: h,
              src: dataUrl,
            },
            {
              id: 'mask-main',
              kind: 'mask',
              name: '인페인트 마스크',
              visible: true,
              locked: false,
              opacity: 0.5,
              blendMode: 'source-over',
              x: 0,
              y: 0,
              rotation: 0,
              width: w,
              height: h,
              tintColor: '#fb7185',
            },
          ],
        });

        core.history.clear();
        maskEngineRef.current = new MaskBrushEngine(w, h);
        contourPathRef.current = null;
        cropper.setImageSize({ width: w, height: h });
        cropper.reset();
        setHasMask(false);
        setMaskVisible(true);
        docStore.setSnapshot(nextDoc);
        imageCacheRef.current.clear();
        imageCacheRef.current.set(dataUrl, img);
        setSelectedLayerId(null);
        setCompareMode(false);
        requestFitViewport();
        setStatus({ busy: false, message: `이미지 로드됨 (${w}×${h})`, error: null });
        bump();
      } catch (err) {
        if (reqId === importSeqRef.current) {
          const message = err instanceof Error ? err.message : String(err);
          setStatus({ busy: false, message: '', error: `이미지 불러오기 실패: ${message}` });
        }
        throw err;
      }
    },
    [core, docStore, cropper, requestFitViewport, bump],
  );

  const runMagicWand = useCallback(
    async (worldX: number, worldY: number, options = wandOptions, tx?: TransactionContext) => {
      if (!tx && agentAbortRef.current) return false;
      const currentDoc = docStore.getSnapshot();
      const seedX = Math.floor(worldX);
      const seedY = Math.floor(worldY);
      if (!Number.isFinite(seedX) || !Number.isFinite(seedY) ||
          seedX < 0 || seedY < 0 || seedX >= currentDoc.width || seedY >= currentDoc.height) return false;

      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = currentDoc.width;
      sampleCanvas.height = currentDoc.height;
      const sctx = sampleCanvas.getContext('2d');
      if (!sctx) return false;
      sctx.fillStyle = currentDoc.backgroundColor;
      sctx.fillRect(0, 0, currentDoc.width, currentDoc.height);
      for (const layer of currentDoc.layers) {
        if (!layer.visible || layer.kind !== 'image') continue;
        const img = imageCacheRef.current.get(layer.src);
        if (img) sctx.drawImage(img, layer.x, layer.y, layer.width, layer.height);
      }

      const imgData = sctx.getImageData(0, 0, currentDoc.width, currentDoc.height);
      let beforeMask: Uint8Array;
      const command = {
        label: '매직 완드 선택',
        execute: () => {
          beforeMask = new Uint8Array(maskEngineRef.current.getAlphaMask().data);
          const hit = floodFill(
            { data: imgData.data, width: currentDoc.width, height: currentDoc.height },
            seedX,
            seedY,
            {
              tolerance: options.tolerance,
              contiguous: options.contiguous,
              connectivity: 4,
              colorMetric: 'max-channel',
            },
          );
          const combined = combineMasks(maskEngineRef.current.toBinaryMask(128), hit, options.combineOp);
          const nextEngine = new MaskBrushEngine(currentDoc.width, currentDoc.height, combined);
          maskEngineRef.current.getAlphaMask().data.set(nextEngine.getAlphaMask().data);
          refreshContours();
          bump();
        },
        undo: () => {
          maskEngineRef.current.getAlphaMask().data.set(beforeMask);
          refreshContours();
          bump();
        },
      };
      if (tx) await tx.execute(command);
      else await core.executeQueued(command).promise;
      setMaskVisible(true);
      setStatus({ busy: false, message: `매직 완드 선택 완료 (허용오차 ${options.tolerance})`, error: null });
      return true;
    },
    [core, docStore, wandOptions, refreshContours, bump],
  );

  const applyMaskMorphology = useCallback(
    (op: 'dilate' | 'erode' | 'invert' | 'clear', iterations = 1, tx?: TransactionContext) => {
      if (!tx && agentAbortRef.current) return;
      const count = Math.min(8, Math.max(1, Math.trunc(iterations) || 1));
      const before = new Uint8Array(maskEngineRef.current.getAlphaMask().data);
      const after = new Uint8Array(before.length);
      if (op !== 'clear') {
        let binary = maskEngineRef.current.toBinaryMask(128);
        if (op === 'invert') binary = invertMask(binary);
        else {
          const morph = op === 'dilate' ? dilateMask : erodeMask;
          for (let i = 0; i < count; i++) binary = morph(binary, 4);
        }
        for (let i = 0; i < binary.data.length; i++) {
          after[i] = (binary.data[i] ?? 0) !== 0 ? 255 : 0;
        }
      }
      const command = {
        label: `마스크 ${op}`,
        execute: () => {
          maskEngineRef.current.getAlphaMask().data.set(after);
          refreshContours();
          bump();
        },
        undo: () => {
          maskEngineRef.current.getAlphaMask().data.set(before);
          refreshContours();
          bump();
        },
      };
      const result = tx ? tx.execute(command) : core.history.execute(command);
      if (op !== 'clear') setMaskVisible(true);
      return result;
    },
    [core, refreshContours, bump],
  );

  const startBrushStroke = useCallback(
    (worldX: number, worldY: number, modeOverride?: BrushMode, pressure = 1) => {
      if (agentAbortRef.current) return;
      const modeToUse: BrushMode = modeOverride ?? (activeTool === 'eraser' ? 'erase' : 'paint');
      maskEngineRef.current.beginStroke({ x: worldX, y: worldY, pressure }, { ...brushSettings, mode: modeToUse });
      setMaskVisible(true);
      bump();
    },
    [activeTool, brushSettings, bump],
  );

  const moveBrushStroke = useCallback(
    (worldX: number, worldY: number, pressure = 1) => {
      if (!maskEngineRef.current.isStroking) return;
      maskEngineRef.current.moveStroke({ x: worldX, y: worldY, pressure });
      bump();
    },
    [bump],
  );

  const endBrushStroke = useCallback(() => {
    const res = maskEngineRef.current.endStroke();
    if (!res || isEmptyBounds(res.dirtyBounds)) {
      refreshContours();
      bump();
      return;
    }
    refreshContours();
    const { dirtyBounds, beforePatch, afterPatch, stroke } = res;
    void core.history.execute({
      label: stroke.mode === 'erase' ? '마스크 지우개' : '마스크 브러시',
      execute: () => {
        maskEngineRef.current.applyPatch(dirtyBounds, afterPatch);
        refreshContours();
        bump();
      },
      undo: () => {
        maskEngineRef.current.applyPatch(dirtyBounds, beforePatch);
        refreshContours();
        bump();
      },
    });
  }, [core, refreshContours, bump]);

  const createTextLayer = useCallback((
    text = '새 텍스트',
    color = primaryColor,
    tx?: TransactionContext,
    pos?: { x: number; y: number },
  ) => {
    const x = pos ? Math.round(pos.x) : 60;
    const y = pos ? Math.round(pos.y) : 100;
    const id = `text-${Date.now()}-${++nextLayerNumber.current}`;
    const newLayer: TextLayer = {
      id,
      kind: 'text',
      name: '새 텍스트',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'source-over',
      x,
      y,
      rotation: 0,
      textData: {
        version: 1,
        id,
        text,
        x,
        y,
        width: 180,
        height: 44,
        fontSize: 28,
        fontFamily: 'system-ui, sans-serif',
        fontStyle: 'bold',
        fill: color,
        align: 'left',
        lineHeight: 1.2,
        padding: 6,
        rotation: 0,
      },
    };
    newLayer.textData = fitTextBox(newLayer.textData);
    const res = commitDocumentChange('텍스트 추가', (d) => addLayer(d, newLayer), tx);
    setSelectedLayerId(id);
    return { id, done: res };
  }, [primaryColor, commitDocumentChange]);

  const addTextLayer = useCallback((pos?: { x: number; y: number }) => {
    if (agentAbortRef.current) return null;
    const snapshot = docStore.getSnapshot();
    const { id } = createTextLayer(
      undefined,
      undefined,
      undefined,
      pos ?? { x: snapshot.width / 2 - 70, y: snapshot.height / 2 - 22 },
    );
    setTool('text');
    return id;
  }, [createTextLayer, docStore, setTool]);

  const commitTextContent = useCallback(
    (layerId: string, text: string) => {
      if (agentAbortRef.current) return;
      commitDocumentChange('텍스트 수정', (d) => {
        const layer = d.layers.find((l): l is TextLayer => l.id === layerId && l.kind === 'text');
        if (!layer || layer.locked || layer.textData.text === text) return d;
        return updateLayer<TextLayer>(d, layerId, { textData: fitTextBox({ ...layer.textData, text }) });
      });
    },
    [commitDocumentChange],
  );

  /** Records an already-applied live edit (e.g. a drag) as one undo step. */
  const recordDocumentChange = useCallback(
    (label: string, before: CanvasDocument) => {
      const after = docStore.getSnapshot();
      if (after === before || agentAbortRef.current) return;
      void core.history.execute({
        label,
        execute: () => {
          docStore.setSnapshot(after);
          bump();
        },
        undo: () => {
          docStore.setSnapshot(before);
          bump();
        },
      });
    },
    [core, docStore, bump],
  );

  const updateTextSnapshot = useCallback(
    (layerId: string, snapshot: EditableTextSnapshot) => {
      if (agentAbortRef.current) return;
      docStore.dispatch((d) =>
        updateLayer<TextLayer>(d, layerId, {
          x: snapshot.x,
          y: snapshot.y,
          rotation: snapshot.rotation,
          textData: snapshot,
        }),
      );
      bump();
    },
    [docStore, bump],
  );

  const updateTextStyle = useCallback(
    (
      layerId: string,
      patch: Partial<Pick<EditableTextSnapshot, 'fontSize' | 'fontStyle' | 'align' | 'fill'>>,
    ) => {
      if (agentAbortRef.current) return;
      commitDocumentChange('텍스트 스타일', (d) => {
        const layer = d.layers.find((l): l is TextLayer => l.id === layerId && l.kind === 'text');
        if (!layer || layer.locked) return d;
        return updateLayer<TextLayer>(d, layerId, {
          textData: fitTextBox({ ...layer.textData, ...patch }),
        });
      });
    },
    [commitDocumentChange],
  );

  const toggleLayerVisibility = useCallback(
    (id: string, visible: boolean) => {
      commitDocumentChange('레이어 가시성', (d) => setLayerVisibility(d, id, visible));
    },
    [commitDocumentChange],
  );

  const changeLayerOpacity = useCallback(
    (id: string, opacity: number) => {
      if (agentAbortRef.current) return;
      docStore.dispatch((d) => setLayerOpacity(d, id, opacity));
      bump();
    },
    [docStore, bump],
  );

  const changeLayerBlendMode = useCallback(
    (id: string, blendMode: BlendMode) => {
      commitDocumentChange('블렌드 모드 변경', (d) => setLayerBlendMode(d, id, blendMode));
    },
    [commitDocumentChange],
  );

  const toggleLayerLock = useCallback(
    (id: string, locked: boolean) => {
      commitDocumentChange('레이어 잠금', (d) => setLayerLocked(d, id, locked));
    },
    [commitDocumentChange],
  );

  const duplicateLayerById = useCallback(
    (id: string) => {
      const nextId = `${id}-copy-${++nextLayerNumber.current}`;
      commitDocumentChange('레이어 복제', (d) => duplicateLayer(d, id, nextId));
      setSelectedLayerId(nextId);
    },
    [commitDocumentChange],
  );

  const deleteLayer = useCallback(
    (id: string) => {
      commitDocumentChange('레이어 삭제', (d) => removeLayer(d, id));
      setSelectedLayerId((prev) => (prev === id ? null : prev));
    },
    [commitDocumentChange],
  );
  deleteLayerRef.current = deleteLayer;

  const renameLayer = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commitDocumentChange('레이어 이름 변경', (d) => {
        const layer = d.layers.find((l) => l.id === id);
        if (!layer || layer.name === trimmed) return d;
        return updateLayer(d, id, { name: trimmed });
      });
    },
    [commitDocumentChange],
  );

  const moveLayer = useCallback(
    (id: string, toIndex: number) => {
      commitDocumentChange('레이어 순서 변경', (d) => {
        const clamped = Math.max(0, Math.min(d.layers.length - 1, toIndex));
        return reorderLayer(d, id, clamped);
      });
    },
    [commitDocumentChange],
  );

  const updateProviderSettings = useCallback((providerId: string, settings: InpaintProviderSettings) => {
    setProviderSettingsMap((prev) => ({
      ...prev,
      [providerId]: { ...prev[providerId], ...settings },
    }));
  }, []);

  const selectProvider = useCallback(
    (providerId: string) => {
      registry.setActiveId(providerId);
      setActiveProviderId(providerId);
    },
    [registry],
  );

  /** Applies settings from the connect dialog and switches to that provider. */
  const connectProvider = useCallback(
    (providerId: string, settings: InpaintProviderSettings) => {
      providerSettingsRef.current = {
        ...providerSettingsRef.current,
        [providerId]: { ...providerSettingsRef.current[providerId], ...settings },
      };
      setProviderSettingsMap(providerSettingsRef.current);
      selectProvider(providerId);
      setStatus({ busy: false, message: '준비됨', error: null });
    },
    [selectProvider],
  );

  const cancelInpaint = useCallback(() => {
    activeAbortRef.current?.abort();
  }, []);

  const runInpaint = useCallback(async (overrides: InpaintOverrides = {}, tx?: TransactionContext): Promise<InpaintResult> => {
    const fail = (message: string) => {
      setStatus({ busy: false, message: '', error: message });
      return { ok: false, message };
    };
    if (activeAbortRef.current || (!tx && agentAbortRef.current)) {
      return { ok: false, message: '다른 AI 작업이 실행 중입니다.' };
    }
    const plugin = registry.getActive();
    if (!plugin) return fail('선택된 AI 프로바이더가 없습니다.');

    const settings = providerSettingsRef.current[plugin.id] ?? {};
    const validationError = plugin.validateSettings(settings);
    if (validationError) return fail(validationError);

    const requestMode = overrides.mode ?? modeRef.current;
    const padding = overrides.outpaintPadding ?? paddingRef.current;
    const abortController = new AbortController();
    const abort = () => abortController.abort();
    overrides.signal?.addEventListener('abort', abort, { once: true });
    activeAbortRef.current = abortController;
    setStatus({ busy: true, message: `${plugin.name} 실행 중...`, error: null });

    try {
      overrides.signal?.throwIfAborted();
      const currentDoc = docStore.getSnapshot();
      const compLayers = buildCompositorLayers(currentDoc, false);
      const cropState = cropper.getState();
      // Crop is non-destructive: inpaint always works on the full document.
      const cropTransform: CompositorCropTransform | undefined =
        requestMode === 'outpaint' && (cropState.rotation !== 0 ||
        cropState.flipX ||
        cropState.flipY ||
        cropState.rect.x !== 0 ||
        cropState.rect.y !== 0 ||
        cropState.rect.width !== currentDoc.width ||
        cropState.rect.height !== currentDoc.height)
          ? cropState
          : undefined;

      const bundle = await buildInpaintBundle(compLayers, {
        width: currentDoc.width,
        height: currentDoc.height,
        mask: maskEngineRef.current.getAlphaMask().data,
        maskIsBinary: false,
        maskThreshold: 64,
        backgroundColor: currentDoc.backgroundColor,
        crop: cropTransform,
        outpaintPadding: requestMode === 'outpaint' ? padding : undefined,
        preferOffscreen: false,
      });
      if (requestMode === 'inpaint' && bundle.maskedPixelCount === 0) {
        return fail('마스크가 비어 있습니다. 브러시(B)나 매직 완드(W)로 영역을 먼저 지정하세요.');
      }
      abortController.signal.throwIfAborted();

      const response = await plugin.execute({
        imageBlob: bundle.imageBlob,
        maskBlob: bundle.maskBlob,
        width: bundle.width,
        height: bundle.height,
        prompt: overrides.prompt ?? prompt,
        negativePrompt: overrides.negativePrompt,
        strength: overrides.strength,
        mode: requestMode,
        signal: abortController.signal,
        settings,
      });

      abortController.signal.throwIfAborted();
      const resultDataUrl = await blobToDataURL(response.imageBlob);
      const resultImg = await loadImageElement(resultDataUrl);
      abortController.signal.throwIfAborted();
      imageCacheRef.current.set(resultDataUrl, resultImg);

      const offsetX = requestMode === 'outpaint' ? -padding.left : 0;
      const offsetY = requestMode === 'outpaint' ? -padding.top : 0;
      const layerWidth = requestMode === 'outpaint' ? bundle.width : currentDoc.width;
      const layerHeight = requestMode === 'outpaint' ? bundle.height : currentDoc.height;

      let finalSrc = resultDataUrl;
      if (clipToMaskRef.current) {
        let maskAlpha: Uint8Array | null;
        let maskWidth: number;
        let maskHeight: number;
        if (requestMode === 'inpaint' && !cropTransform) {
          const alphaMask = maskEngineRef.current.getAlphaMask();
          maskAlpha = alphaMask.data;
          maskWidth = alphaMask.width;
          maskHeight = alphaMask.height;
        } else {
          maskAlpha = await extractMaskAlphaFromBlob(bundle.maskBlob, layerWidth, layerHeight);
          maskWidth = layerWidth;
          maskHeight = layerHeight;
        }
        if (maskAlpha) {
          abortController.signal.throwIfAborted();
          const clipped = await clipResultImageToMask({
            resultImage: resultImg,
            targetWidth: layerWidth,
            targetHeight: layerHeight,
            maskAlpha,
            maskWidth,
            maskHeight,
            featherPx: maskFeatherPxRef.current,
          });
          abortController.signal.throwIfAborted();
          if (clipped) {
            const clippedImg = await loadImageElement(clipped);
            abortController.signal.throwIfAborted();
            if (clipped !== resultDataUrl) {
              imageCacheRef.current.delete(resultDataUrl);
            }
            finalSrc = clipped;
            imageCacheRef.current.set(clipped, clippedImg);
          }
        }
      }

      const newLayer: CanvasLayer = {
        id: `ai-${Date.now()}-${++nextLayerNumber.current}`,
        kind: 'image',
        name: `AI (${plugin.id === 'local-demo' ? 'Demo' : 'Result'})`,
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: offsetX,
        y: offsetY,
        rotation: 0,
        width: layerWidth,
        height: layerHeight,
        src: finalSrc,
      };

      await commitDocumentChange('AI 인페인팅 적용', (d) => addLayer(d, newLayer), tx);
      setSelectedLayerId(newLayer.id);
      // Get the mask out of the way so the result is visible.
      setMaskVisible(false);
      if (!tx && requestMode === 'inpaint') {
        const { bounds } = maskEngineRef.current.toBinaryMask(128);
        if (!isEmptyBounds(bounds)) {
          const center = (bounds.minX + bounds.maxX) / 2 / currentDoc.width;
          setCompareSplit(Math.max(0.1, Math.min(0.9, center)));
          setCompareMode(true);
        }
      }
      const message =
        plugin.id === 'local-demo'
          ? '완료! 가운데 선을 움직여 전후를 비교해 보세요.'
          : response.revisedPrompt
            ? `완료: ${response.revisedPrompt}`
            : 'AI 인페인팅 완료';
      setStatus({ busy: false, message, error: null });
      return { ok: true, layerId: newLayer.id, revisedPrompt: response.revisedPrompt, message };
    } catch (err) {
      if (abortController.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        const message = '작업이 취소되었습니다.';
        setStatus({ busy: false, message, error: null });
        return { ok: false, message };
      }
      return fail(err instanceof Error ? err.message : String(err));
    } finally {
      overrides.signal?.removeEventListener('abort', abort);
      activeAbortRef.current = null;
    }
  }, [registry, docStore, buildCompositorLayers, cropper, prompt, commitDocumentChange]);

  const createStudioAgentHost = (signal?: AbortSignal): CanvasAgentHost => {
    let transaction: TransactionContext | undefined;
    let resultLayerId: string | undefined;

    const requireTransaction = () => {
      signal?.throwIfAborted();
      if (!transaction) throw new Error('에이전트 편집에는 트랜잭션이 필요합니다.');
      return transaction;
    };

    const inspectCanvas: CanvasAgentHost['inspectCanvas'] = async () => {
      const { width, height, layers } = docStore.getSnapshot();
      const alpha = maskEngineRef.current.getAlphaMask();
      let minX = alpha.width;
      let minY = alpha.height;
      let maxX = -1;
      let maxY = -1;
      let sum = 0;
      for (let i = 0; i < alpha.data.length; i++) {
        const value = alpha.data[i] ?? 0;
        if (!value) continue;
        sum += value;
        const x = i % alpha.width;
        const y = Math.floor(i / alpha.width);
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      return {
        width,
        height,
        mode: modeRef.current,
        layers: layers.map(({ id, kind, name, visible, opacity }) => ({ id, kind, name, visible, opacity })),
        maskAlphaRatio: alpha.data.length ? sum / (255 * alpha.data.length) : 0,
        maskBounds: maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
      };
    };

    const configureMode = async (nextMode: typeof mode, padding: OutpaintPadding) => {
      const tx = requireTransaction();
      const previousMode = modeRef.current;
      const previousPadding = paddingRef.current;
      if (nextMode === previousMode && PADDING_SIDES.every((side) => padding[side] === previousPadding[side])) return;
      await tx.execute({
        label: 'AI 생성 설정',
        execute: () => {
          setMode(nextMode);
          setOutpaintPadding(padding);
        },
        undo: () => {
          setMode(previousMode);
          setOutpaintPadding(previousPadding);
        },
      });
    };

    return {
      inspectCanvas,
      async refineMask({ operation, iterations, point, tolerance, contiguous }) {
        const tx = requireTransaction();
        let ok = true;
        if (operation === 'magic-wand') {
          ok = !!point && await runMagicWand(point.x, point.y, {
            tolerance: tolerance ?? wandOptions.tolerance,
            contiguous: contiguous ?? wandOptions.contiguous,
            combineOp: 'replace',
          }, tx);
        } else {
          await applyMaskMorphology(operation, iterations, tx);
        }
        return {
          ok,
          operation,
          maskAlphaRatio: (await inspectCanvas()).maskAlphaRatio,
          message: ok ? '마스크 편집 완료' : '캔버스에서 매직 완드를 적용할 좌표가 필요합니다.',
        };
      },
      async configureOutpaint({ aspectRatio, padding: patch }) {
        const { width, height } = docStore.getSnapshot();
        let padding = paddingRef.current;
        if (aspectRatio) {
          const ratio = ASPECT_RATIOS[aspectRatio];
          const extraWidth = Math.max(0, Math.round(height * ratio) - width);
          const extraHeight = Math.max(0, Math.round(width / ratio) - height);
          const left = Math.floor(extraWidth / 2);
          const top = Math.floor(extraHeight / 2);
          padding = { top, right: extraWidth - left, bottom: extraHeight - top, left };
        }
        padding = mergePadding(padding, patch);
        await configureMode('outpaint', padding);
        return {
          ok: true,
          mode: 'outpaint',
          padding,
          targetWidth: width + padding.left + padding.right,
          targetHeight: height + padding.top + padding.bottom,
        };
      },
      async runInpaint(input) {
        const tx = requireTransaction();
        const requestMode = input.mode ?? modeRef.current;
        const padding = mergePadding(paddingRef.current, input.outpaintPadding);
        const result = await runInpaint({ ...input, mode: requestMode, outpaintPadding: padding, signal }, tx);
        if (result.ok) {
          resultLayerId = result.layerId;
          await configureMode(requestMode, padding);
        }
        return { ...result, mode: requestMode, prompt: input.prompt };
      },
      async evaluateResult({ expectedMode }): Promise<EvaluateResultOutput> {
        const snapshot = await inspectCanvas();
        const alpha = maskEngineRef.current.getAlphaMask();
        if (snapshot.width !== alpha.width || snapshot.height !== alpha.height ||
            alpha.data.length !== snapshot.width * snapshot.height) {
          return { pass: false, score: 0, feedback: '마스크와 캔버스 크기가 일치하지 않습니다.' };
        }
        if (expectedMode && snapshot.mode !== expectedMode) {
          return { pass: false, score: 0.3, feedback: '현재 생성 모드가 요청과 일치하지 않습니다.' };
        }
        const visible = snapshot.layers.filter((layer) => layer.visible && layer.opacity > 0 && layer.kind !== 'mask');
        if (!visible.length || (resultLayerId && !visible.some((layer) => layer.id === resultLayerId))) {
          return { pass: false, score: 0.3, feedback: '표시할 결과 레이어가 없습니다.' };
        }
        if (resultLayerId && snapshot.mode === 'inpaint' && snapshot.maskAlphaRatio === 0) {
          return { pass: false, score: 0.5, feedback: '인페인팅 마스크가 비어 있습니다.', suggestedMaskOp: 'dilate' };
        }
        if (resultLayerId && snapshot.mode === 'inpaint' && snapshot.maskAlphaRatio === 1) {
          return { pass: false, score: 0.5, feedback: '인페인팅 마스크가 캔버스 전체를 덮고 있습니다.', suggestedMaskOp: 'erode' };
        }
        return { pass: true, score: 1, feedback: '레이어와 마스크 상태를 확인했습니다.' };
      },
      async editTextOrCrop({ action, text, layerId, color, degrees }) {
        const tx = requireTransaction();
        if (action === 'add-text') {
          await createTextLayer(text, color, tx).done;
        } else if (action === 'update-text') {
          const layer = docStore.getSnapshot().layers.find((candidate) =>
            candidate.kind === 'text' && (layerId ? candidate.id === layerId : !candidate.locked),
          );
          if (!layer || layer.kind !== 'text' || layer.locked) {
            return { ok: false, action, message: '편집할 수 있는 텍스트 레이어가 없습니다.' };
          }
          await commitDocumentChange('텍스트 수정', (d) => updateLayer<TextLayer>(d, layer.id, {
            textData: { ...layer.textData, text: text ?? layer.textData.text, fill: color ?? layer.textData.fill },
          }), tx);
        } else {
          const before = cropper.getState();
          await tx.execute({
            label: '크롭 편집',
            execute: () => {
              if (action === 'crop-rotate') cropper.rotateBy(degrees ?? 90);
              else if (action === 'crop-flip-x') cropper.toggleFlipX();
              else cropper.reset();
            },
            undo: () => {
              cropper.setRotation(before.rotation);
              cropper.setFlip(before.flipX, before.flipY);
              cropper.setAspectRatio(before.aspectRatio);
              cropper.setRect(before.rect);
            },
          });
        }
        return { ok: true, action, message: '편집 완료' };
      },
      async runInTransaction<T>(label: string, fn: () => Promise<T>): Promise<T> {
        signal?.throwIfAborted();
        if (agentTransactionDepth.current > 0) return fn();
        return core.transactionQueued(label, async (tx) => {
          transaction = tx;
          agentTransactionDepth.current++;
          try {
            signal?.throwIfAborted();
            const result = await fn();
            signal?.throwIfAborted();
            return result;
          } finally {
            agentTransactionDepth.current--;
            transaction = undefined;
          }
        }).promise;
      },
    };
  };

  const selectAgent = (id: string) => {
    agentRegistry.setActiveId(id);
    setActiveAgentId(id);
  };

  const updateAgentSettings = (id: string, settings: AgentSettings) => {
    setAgentSettingsMap((previous) => ({ ...previous, [id]: { ...previous[id], ...settings } }));
  };

  const clearAgentEvents = () => setAgentEvents([]);

  const cancelAgent = () => {
    if (!agentAbortRef.current) return;
    setAgentStatus({ busy: true, message: '취소 중…', error: null });
    agentAbortRef.current.abort();
  };

  const runAgent = async () => {
    if (agentAbortRef.current || activeAbortRef.current || maskEngineRef.current.isStroking) return;
    const adapter = agentRegistry.get(activeAgentId);
    const instruction = agentInstruction.trim();
    if (!adapter || !instruction) return;
    const settings = agentSettingsMap[adapter.id] ?? {};
    const abortController = new AbortController();
    agentAbortRef.current = abortController;
    setAgentStatus({ busy: true, message: `${adapter.name} 실행 중…`, error: null });
    const onEvent = (event: CanvasAgentEvent) => setAgentEvents((previous) => [...previous, event]);
    try {
      const validationError = adapter.validateSettings(settings);
      if (validationError) throw new Error(validationError);
      const result = await adapter.run({
        instruction,
        settings,
        host: createStudioAgentHost(abortController.signal),
        signal: abortController.signal,
        onEvent,
      });
      if (!abortController.signal.aborted) {
        setAgentStatus({ busy: false, message: result.ok ? result.summary : '', error: result.ok ? null : result.summary });
      }
    } catch (error) {
      if (!abortController.signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        onEvent({ type: 'error', message, timestamp: Date.now() });
        setAgentStatus({ busy: false, message: '', error: message });
      }
    } finally {
      agentAbortRef.current = null;
      if (abortController.signal.aborted) {
        setAgentStatus({ busy: false, message: '작업이 취소되었습니다.', error: null });
      }
    }
  };

  const exportFinalImage = useCallback(
    async (mimeType: 'image/png' | 'image/webp' = 'image/png') => {
      const currentDoc = docStore.getSnapshot();
      const compLayers = buildCompositorLayers(currentDoc, false);
      return exportCompositeBlob(compLayers, {
        width: currentDoc.width,
        height: currentDoc.height,
        backgroundColor: currentDoc.backgroundColor,
        crop: cropState,
        mimeType,
        quality: 0.92,
        preferOffscreen: false,
      });
    },
    [docStore, buildCompositorLayers, cropState],
  );

  const exportInpaintPair = useCallback(async () => {
    const currentDoc = docStore.getSnapshot();
    const compLayers = buildCompositorLayers(currentDoc, false);
    return buildInpaintBundle(compLayers, {
      width: currentDoc.width,
      height: currentDoc.height,
      mask: maskEngineRef.current.getAlphaMask().data,
      maskIsBinary: false,
      maskThreshold: 64,
      backgroundColor: currentDoc.backgroundColor,
      outpaintPadding: mode === 'outpaint' ? outpaintPadding : undefined,
      preferOffscreen: false,
    });
  }, [docStore, buildCompositorLayers, mode, outpaintPadding]);

  const exportComparisonImage = useCallback(
    async (
      layout: 'split' | 'side-by-side' = 'split',
      mimeType: 'image/png' | 'image/webp' = 'image/png',
    ): Promise<Blob> => {
      const currentDoc = docStore.getSnapshot();
      const hasAi = currentDoc.layers.some((l) => l.id.startsWith('ai-') && l.visible);
      if (!hasAi) {
        throw new Error('비교할 AI 결과 레이어가 없습니다. 먼저 AI 인페인팅을 실행하세요.');
      }
      const beforeDoc: CanvasDocument = {
        ...currentDoc,
        layers: currentDoc.layers.filter((l) => !l.id.startsWith('ai-')),
      };
      const beforeLayers = buildCompositorLayers(beforeDoc, false);
      const afterLayers = buildCompositorLayers(currentDoc, false);
      const currentCrop = cropper.getState();

      const [beforeBlob, afterBlob] = await Promise.all([
        exportCompositeBlob(beforeLayers, {
          width: currentDoc.width,
          height: currentDoc.height,
          backgroundColor: currentDoc.backgroundColor,
          crop: currentCrop,
          mimeType: 'image/png',
          quality: 1,
          preferOffscreen: false,
        }),
        exportCompositeBlob(afterLayers, {
          width: currentDoc.width,
          height: currentDoc.height,
          backgroundColor: currentDoc.backgroundColor,
          crop: currentCrop,
          mimeType: 'image/png',
          quality: 1,
          preferOffscreen: false,
        }),
      ]);

      let beforeSource: CanvasImageSource;
      let afterSource: CanvasImageSource;
      let cleanup: () => void = () => {};

      if (typeof createImageBitmap === 'function') {
        const [beforeBmp, afterBmp] = await Promise.all([
          createImageBitmap(beforeBlob),
          createImageBitmap(afterBlob),
        ]);
        beforeSource = beforeBmp;
        afterSource = afterBmp;
        const w = beforeBmp.width || currentDoc.width;
        const h = beforeBmp.height || currentDoc.height;
        cleanup = () => {
          beforeBmp.close();
          afterBmp.close();
        };
        try {
          const canvas = renderComparisonCanvas(beforeSource, afterSource, w, h, {
            layout,
            splitRatio: compareSplit,
          });
          return await canvasToBlob(canvas, mimeType, 0.92);
        } finally {
          cleanup();
        }
      }

      const beforeUrl = URL.createObjectURL(beforeBlob);
      const afterUrl = URL.createObjectURL(afterBlob);
      try {
        const [beforeImg, afterImg] = await Promise.all([
          loadImageElement(beforeUrl),
          loadImageElement(afterUrl),
        ]);
        const w = beforeImg.naturalWidth || currentDoc.width;
        const h = beforeImg.naturalHeight || currentDoc.height;
        const canvas = renderComparisonCanvas(beforeImg, afterImg, w, h, {
          layout,
          splitRatio: compareSplit,
        });
        return await canvasToBlob(canvas, mimeType, 0.92);
      } finally {
        URL.revokeObjectURL(beforeUrl);
        URL.revokeObjectURL(afterUrl);
      }
    },
    [docStore, buildCompositorLayers, cropper, compareSplit],
  );

  const exportProjectJson = useCallback((): Blob => {
    const currentDoc = docStore.getSnapshot();
    const alphaMask = maskEngineRef.current.getAlphaMask();
    const json = serializeStudioProject({
      document: currentDoc,
      maskAlpha: alphaMask.data,
      maskWidth: alphaMask.width,
      maskHeight: alphaMask.height,
      crop: cropper.getState(),
      settings: {
        clipToMask: clipToMaskRef.current,
        maskFeatherPx: maskFeatherPxRef.current,
        mode: modeRef.current,
        outpaintPadding: paddingRef.current,
        prompt,
      },
    });
    return new Blob([json], { type: 'application/json' });
  }, [docStore, cropper, prompt]);

  const importProjectFile = useCallback(
    async (file: File): Promise<void> => {
      if (agentAbortRef.current || activeAbortRef.current) {
        const err = new Error('AI 작업이 실행 중일 때는 프로젝트를 불러올 수 없습니다.');
        setStatus({ busy: false, message: '', error: err.message });
        throw err;
      }
      if (file.size > MAX_PROJECT_FILE_BYTES) {
        const err = new Error(`프로젝트 파일 크기가 제한(${Math.round(MAX_PROJECT_FILE_BYTES / 1024 / 1024)}MB)을 초과했습니다.`);
        setStatus({ busy: false, message: '', error: err.message });
        throw err;
      }
      const reqId = ++importSeqRef.current;
      try {
        const text = await file.text();
        const { project, maskAlpha } = parseStudioProject(text);

        // Atomically preload all layer images before mutating studio state
        const loadedImages = new Map<string, HTMLImageElement>();
        for (const layer of project.document.layers) {
          if ((layer.kind === 'image' || layer.kind === 'raster') && layer.src && !loadedImages.has(layer.src)) {
            const img = await loadImageElement(layer.src);
            loadedImages.set(layer.src, img);
          }
        }

        if (agentAbortRef.current || activeAbortRef.current || reqId !== importSeqRef.current) {
          return;
        }

        // Validate/prepare mask engine and cropper before committing state
        const nextMaskEngine = new MaskBrushEngine(project.document.width, project.document.height);
        nextMaskEngine.getAlphaMask().data.set(maskAlpha);

        const nextCropper = new CropperController({
          width: project.document.width,
          height: project.document.height,
        });
        if (project.crop) {
          nextCropper.setRotation(project.crop.rotation);
          nextCropper.setFlip(project.crop.flipX, project.crop.flipY);
          nextCropper.setAspectRatio(project.crop.aspectRatio);
          nextCropper.setRect(project.crop.rect);
        }
        const validatedCrop = nextCropper.getState();

        core.history.clear();
        for (const [src, img] of loadedImages) {
          imageCacheRef.current.set(src, img);
        }
        pruneImageCache(project.document);

        maskEngineRef.current = nextMaskEngine;
        refreshContours();

        cropper.setImageSize({ width: project.document.width, height: project.document.height });
        cropper.reset();
        cropper.setRotation(validatedCrop.rotation);
        cropper.setFlip(validatedCrop.flipX, validatedCrop.flipY);
        cropper.setAspectRatio(validatedCrop.aspectRatio);
        cropper.setRect(validatedCrop.rect);

        if (project.settings) {
          if (project.settings.clipToMask !== undefined) setClipToMask(project.settings.clipToMask);
          if (project.settings.maskFeatherPx !== undefined) setMaskFeatherPx(project.settings.maskFeatherPx);
          if (project.settings.mode) setMode(project.settings.mode);
          if (project.settings.outpaintPadding) setOutpaintPadding(project.settings.outpaintPadding);
          if (project.settings.prompt !== undefined) setPrompt(project.settings.prompt);
        }

        docStore.setSnapshot(project.document);
        setSelectedLayerId(null);
        setCompareMode(false);
        requestFitViewport();
        setStatus({
          busy: false,
          message: `프로젝트 불러옴: ${project.document.name} (${project.document.width}×${project.document.height})`,
          error: null,
        });
        bump();
      } catch (err) {
        if (reqId === importSeqRef.current) {
          const message = err instanceof Error ? err.message : String(err);
          setStatus({ busy: false, message: '', error: `프로젝트 불러오기 실패: ${message}` });
        }
        throw err;
      }
    },
    [core, docStore, cropper, refreshContours, requestFitViewport, pruneImageCache, bump],
  );

  const hasAiLayer = doc.layers.some((l) => l.id.startsWith('ai-') && l.visible);

  // Undoing or hiding the AI result brings the mask back.
  const hadAiLayerRef = useRef(false);
  useEffect(() => {
    if (hadAiLayerRef.current && !hasAiLayer) {
      setCompareMode(false);
      setMaskVisible(true);
    }
    hadAiLayerRef.current = hasAiLayer;
  }, [hasAiLayer]);

  // Picking another tool leaves compare mode. Panning (incl. Space) keeps it.
  const lastEditToolRef = useRef(activeTool);
  useEffect(() => {
    if (activeTool === 'pan' || activeTool === lastEditToolRef.current) return;
    lastEditToolRef.current = activeTool;
    setCompareMode(false);
    if (activeTool === 'brush' || activeTool === 'eraser' || activeTool === 'magic-wand') setMaskVisible(true);
  }, [activeTool]);
  runInpaintRef.current = () => {
    void runInpaint();
  };

  return {
    version,
    core,
    doc,
    activeTool,
    setTool,
    viewport,
    viewportState,
    cropper,
    cropState,
    maskEngineRef,
    contourPathRef,
    imageCacheRef,
    textControllerRef,
    registry,
    activeProviderId,
    selectProvider,
    providerSettingsMap,
    updateProviderSettings,
    connectProvider,
    primaryColor,
    setPrimaryColor,
    brushSettings,
    setBrushSettings,
    wandOptions,
    setWandOptions,
    maskVisible,
    setMaskVisible,
    selectedLayerId,
    setSelectedLayerId,
    compareMode,
    setCompareMode,
    compareSplit,
    setCompareSplit,
    peekOriginal,
    setPeekOriginal,
    hasAiLayer,
    fitTrigger,
    requestFitViewport,
    clipToMask,
    setClipToMask,
    maskFeatherPx,
    setMaskFeatherPx,
    prompt,
    setPrompt,
    mode,
    setMode,
    outpaintPadding,
    setOutpaintPadding,
    status,
    agentRegistry,
    activeAgentId,
    agentSettingsMap,
    agentInstruction,
    agentEvents,
    agentStatus,
    selectAgent,
    updateAgentSettings,
    setAgentInstruction,
    runAgent,
    cancelAgent,
    clearAgentEvents,
    canUndo: !agentStatus.busy && core.history.getSnapshot().canUndo,
    canRedo: !agentStatus.busy && core.history.getSnapshot().canRedo,
    undo: () => void core.history.undo(),
    redo: () => void core.history.redo(),
    loadImageFile,
    runMagicWand,
    applyMaskMorphology,
    startBrushStroke,
    moveBrushStroke,
    endBrushStroke,
    addTextLayer,
    commitTextContent,
    recordDocumentChange,
    getDocument: () => docStore.getSnapshot(),
    hasMask,
    updateTextSnapshot,
    updateTextStyle,
    toggleLayerVisibility,
    changeLayerOpacity,
    changeLayerBlendMode,
    toggleLayerLock,
    duplicateLayerById,
    deleteLayer,
    renameLayer,
    moveLayer,
    runInpaint: (overrides?: InpaintOverrides) => runInpaint(overrides),
    cancelInpaint,
    exportFinalImage,
    exportInpaintPair,
    exportComparisonImage,
    exportProjectJson,
    importProjectFile,
    bump,
  };
}
