import { hitTestEditableText, renderEditableText } from '@blueheartsworkshop/canvas-editable-text';
import type { TextLayer } from '@blueheartsworkshop/canvas-layer-model';
import type { CropHandle } from 'canvas-viewport-cropper';
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { useStudioEngine } from '../studio/useStudioEngine';
import { GuideBar } from './GuideBar';

type StudioEngine = ReturnType<typeof useStudioEngine>;

interface StudioCanvasProps {
  engine: StudioEngine;
  onOpenShortcuts: () => void;
  onExport: () => void;
  onConnectAI: () => void;
}

const CROP_HANDLES: CropHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function getHandlePos(
  rect: { x: number; y: number; width: number; height: number },
  handle: CropHandle,
): { x: number; y: number } {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  switch (handle) {
    case 'nw':
      return { x: rect.x, y: rect.y };
    case 'n':
      return { x: cx, y: rect.y };
    case 'ne':
      return { x: rect.x + rect.width, y: rect.y };
    case 'e':
      return { x: rect.x + rect.width, y: cy };
    case 'se':
      return { x: rect.x + rect.width, y: rect.y + rect.height };
    case 's':
      return { x: cx, y: rect.y + rect.height };
    case 'sw':
      return { x: rect.x, y: rect.y + rect.height };
    case 'w':
      return { x: rect.x, y: cy };
  }
}

function getHandleCursor(handle: CropHandle): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
  }
}

function drawCheckerboard(ctx: CanvasRenderingContext2D, w: number, h: number, size = 16): void {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#162033';
  for (let y = 0; y < h; y += size) {
    for (let x = 0; x < w; x += size) {
      if ((Math.floor(x / size) + Math.floor(y / size)) % 2 === 0) {
        ctx.fillRect(x, y, Math.min(size, w - x), Math.min(size, h - y));
      }
    }
  }
}

export function StudioCanvas({ engine, onOpenShortcuts, onExport, onConnectAI }: StudioCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const maskPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inlineInputRef = useRef<HTMLTextAreaElement | null>(null);
  const imeComposingRef = useRef(false);
  const dragDepthRef = useRef(0);

  const dragRef = useRef<
    | null
    | { kind: 'pan'; lastX: number; lastY: number }
    | { kind: 'brush' }
    | { kind: 'compare' }
    | { kind: 'crop-move'; lastWorldX: number; lastWorldY: number }
    | { kind: 'crop-handle'; handle: CropHandle; lastWorldX: number; lastWorldY: number }
    | {
        kind: 'text';
        layerId: string;
        startWorldX: number;
        startWorldY: number;
        origX: number;
        origY: number;
        before: ReturnType<StudioEngine['getDocument']>;
        moved: boolean;
      }
    | { kind: 'new-text'; x: number; y: number }
  >(null);
  const userMovedViewRef = useRef(false);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<{ layerId: string; value: string } | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [dashOffset, setDashOffset] = useState(0);

  const fitViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const doc = engine.getDocument();
      userMovedViewRef.current = false;
      engine.viewport.fitRect(
        { x: 0, y: 0, width: doc.width, height: doc.height },
        { width: rect.width, height: rect.height },
        { padding: rect.width < 600 ? 16 : 56 },
      );
      engine.bump();
    }
  }, [engine]);

  // Center document once on mount
  useEffect(() => {
    fitViewport();
  }, []);

  // Re-fit when triggered via shortcut (0) or HUD Fit button
  useEffect(() => {
    if (engine.fitTrigger > 0) fitViewport();
  }, [engine.fitTrigger]);

  // Follow container size changes (window resize, rotation, panel reflow)
  const resizeRef = useRef(() => {});
  resizeRef.current = () => {
    const el = containerRef.current;
    if (!el) return;
    setSize({ w: el.clientWidth, h: el.clientHeight });
    if (!userMovedViewRef.current) fitViewport();
  };
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => resizeRef.current());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Native listener: React's onWheel is passive, so preventDefault would be ignored.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userMovedViewRef.current = true;
      const rect = canvas.getBoundingClientRect();
      engine.viewport.applyWheel(
        { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, ctrlKey: e.ctrlKey, metaKey: e.metaKey },
        { x: e.clientX - rect.left, y: e.clientY - rect.top },
      );
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [engine.viewport]);

  // Focus inline text editor when opened
  useEffect(() => {
    if (editingText) {
      requestAnimationFrame(() => {
        const el = inlineInputRef.current;
        if (el) {
          el.focus();
          el.select();
        }
      });
    }
  }, [editingText?.layerId]);

  // Marching ants animation when a contour exists
  useEffect(() => {
    if (!engine.contourPathRef.current || engine.peekOriginal) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (now - last > 80) {
        setDashOffset((d) => (d + 1) % 12);
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine.version, engine.peekOriginal]);

  // Main pure Canvas 2D render loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const rect = container.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Dark studio backdrop
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, cssW, cssH);

    const vp = engine.viewportState;
    const docW = engine.doc.width;
    const docH = engine.doc.height;
    const { rotation, flipX, flipY } = engine.cropState;
    const hasCropTransform = rotation !== 0 || flipX || flipY;
    const bounds = hasCropTransform ? engine.cropper.getRotatedBounds() : { width: docW, height: docH };
    const showCompare = engine.compareMode && engine.hasAiLayer && !engine.peekOriginal;

    const renderDocumentLayers = (excludeAi: boolean) => {
      drawCheckerboard(ctx, docW, docH, 16);
      ctx.fillStyle = engine.doc.backgroundColor;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(0, 0, docW, docH);
      ctx.globalAlpha = 1;

      for (const layer of engine.doc.layers) {
        if (layer.kind === 'mask') continue;
        if (excludeAi && layer.id.startsWith('ai-')) continue;
        if (!layer.visible || layer.opacity <= 0) continue;
        if (editingText && layer.id === editingText.layerId) continue;

        if (layer.kind === 'image' || layer.kind === 'raster') {
          if (!layer.src) continue;
          const img = engine.imageCacheRef.current.get(layer.src);
          if (!img) continue;
          ctx.save();
          ctx.globalAlpha = layer.opacity;
          ctx.globalCompositeOperation = layer.blendMode;
          ctx.translate(layer.x, layer.y);
          if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
          ctx.drawImage(img, 0, 0, layer.width, layer.height);
          ctx.restore();
        } else if (layer.kind === 'text') {
          ctx.save();
          ctx.globalAlpha = layer.opacity;
          ctx.globalCompositeOperation = layer.blendMode;
          const isSelected =
            !excludeAi &&
            !engine.peekOriginal &&
            (selectedTextId === layer.id || engine.selectedLayerId === layer.id) &&
            (engine.activeTool === 'select' || engine.activeTool === 'text');
          // The context is already zoomed and the renderer zooms again, so cancel one.
          ctx.scale(1 / vp.zoom, 1 / vp.zoom);
          renderEditableText(ctx, layer.textData, {
            selected: false,
            editing: false,
            viewport: { x: 0, y: 0, zoom: vp.zoom },
          });
          ctx.scale(vp.zoom, vp.zoom);
          if (isSelected) {
            const { x, y, width, height } = layer.textData;
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5 / vp.zoom;
            ctx.strokeRect(x, y, width, height);
          }
          ctx.restore();
        }
      }
    };

    ctx.save();
    ctx.translate(vp.x, vp.y);
    ctx.scale(vp.zoom, vp.zoom);

    if (hasCropTransform) {
      ctx.translate((docW - bounds.width) / 2, (docH - bounds.height) / 2);
    }

    // Subtle elevation shadow under document
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 28 / vp.zoom;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, bounds.width, bounds.height);
    ctx.restore();

    ctx.save();
    if (hasCropTransform) {
      ctx.translate(bounds.width / 2, bounds.height / 2);
      if (rotation) ctx.rotate((rotation * Math.PI) / 180);
      if (flipX || flipY) ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      ctx.translate(-docW / 2, -docH / 2);
    }

    if (showCompare) {
      const splitX = Math.max(0, Math.min(docW, docW * engine.compareSplit));
      // Left: Before (original without AI layers)
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, docH);
      ctx.clip();
      renderDocumentLayers(true);
      ctx.restore();

      // Right: After (full document including AI layers)
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, docW - splitX, docH);
      ctx.clip();
      renderDocumentLayers(false);
      ctx.restore();
    } else {
      renderDocumentLayers(engine.peekOriginal);
    }

    // Always draw mask preview overlay above image/AI/text layers when enabled
    const maskLayer = engine.doc.layers.find((l) => l.kind === 'mask') ?? null;
    if (
      !engine.peekOriginal &&
      !showCompare &&
      engine.maskVisible &&
      (!maskLayer || (maskLayer.visible && maskLayer.opacity > 0))
    ) {
      const maskW = engine.maskEngineRef.current.width;
      const maskH = engine.maskEngineRef.current.height;
      let maskCanvas = maskPreviewCanvasRef.current;
      if (!maskCanvas) {
        maskCanvas = document.createElement('canvas');
        maskPreviewCanvasRef.current = maskCanvas;
      }
      if (maskCanvas.width !== maskW || maskCanvas.height !== maskH) {
        maskCanvas.width = maskW;
        maskCanvas.height = maskH;
      }
      const mctx = maskCanvas.getContext('2d');
      if (mctx) {
        const maskOpacity = maskLayer ? maskLayer.opacity : 0.5;
        engine.maskEngineRef.current.renderPreview(mctx, [251, 113, 133], maskOpacity);
        ctx.drawImage(maskCanvas, 0, 0, docW, docH);
      }
    }

    // Marching ants contour from canvas-magic-wand
    if (!engine.peekOriginal && !showCompare && engine.maskVisible && engine.contourPathRef.current) {
      ctx.save();
      ctx.lineWidth = 1.5 / vp.zoom;
      ctx.strokeStyle = '#ffffff';
      ctx.setLineDash([6 / vp.zoom, 6 / vp.zoom]);
      ctx.lineDashOffset = -dashOffset / vp.zoom;
      ctx.stroke(engine.contourPathRef.current);
      ctx.strokeStyle = '#0f172a';
      ctx.lineDashOffset = (6 - dashOffset) / vp.zoom;
      ctx.stroke(engine.contourPathRef.current);
      ctx.restore();
    }

    ctx.restore(); // end rotated/flipped document layer transform

    // Before/After split divider & handle
    if (showCompare) {
      const splitX = Math.max(0, Math.min(bounds.width, bounds.width * engine.compareSplit));
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / vp.zoom;
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 4 / vp.zoom;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, bounds.height);
      ctx.stroke();

      // Circular grab handle
      const handleY = bounds.height / 2;
      const handleR = 14 / vp.zoom;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2 / vp.zoom;
      ctx.beginPath();
      ctx.arc(splitX, handleY, handleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.round(12 / vp.zoom)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⇄', splitX, handleY);

      // Before / After corner pills
      const pillH = 22 / vp.zoom;
      const pillPad = 10 / vp.zoom;
      ctx.font = `600 ${Math.round(11 / vp.zoom)}px system-ui, sans-serif`;
      const drawBadge = (label: string, x: number, alignLeft: boolean) => {
        const w = ctx.measureText(label).width + pillPad * 1.6;
        const bx = alignLeft ? x : x - w;
        const by = 10 / vp.zoom;
        ctx.fillStyle = 'rgba(9, 13, 22, 0.78)';
        ctx.beginPath();
        ctx.roundRect(bx, by, w, pillH, 999);
        ctx.fill();
        ctx.fillStyle = '#f1f5f9';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + w / 2, by + pillH / 2);
      };
      drawBadge('원본', 10 / vp.zoom, true);
      drawBadge('결과', bounds.width - 10 / vp.zoom, false);
      ctx.restore();
    }

    // Outpaint preview border
    if (engine.mode === 'outpaint' && !engine.peekOriginal) {
      const { top, right, bottom, left } = engine.outpaintPadding;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2 / vp.zoom;
      ctx.setLineDash([8 / vp.zoom, 6 / vp.zoom]);
      ctx.strokeRect(-left, -top, bounds.width + left + right, bounds.height + top + bottom);
      ctx.restore();
    }

    // Interactive Crop overlay + Rule of Thirds + 8 resize handles
    if (engine.activeTool === 'crop') {
      const { rect: cr } = engine.cropState;
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.6)';
      ctx.fillRect(0, 0, bounds.width, cr.y);
      ctx.fillRect(0, cr.y + cr.height, bounds.width, bounds.height - (cr.y + cr.height));
      ctx.fillRect(0, cr.y, cr.x, cr.height);
      ctx.fillRect(cr.x + cr.width, cr.y, bounds.width - (cr.x + cr.width), cr.height);

      // Rule of Thirds grid
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 1 / vp.zoom;
      ctx.beginPath();
      for (let i = 1; i <= 2; i++) {
        ctx.moveTo(cr.x + (cr.width * i) / 3, cr.y);
        ctx.lineTo(cr.x + (cr.width * i) / 3, cr.y + cr.height);
        ctx.moveTo(cr.x, cr.y + (cr.height * i) / 3);
        ctx.lineTo(cr.x + cr.width, cr.y + (cr.height * i) / 3);
      }
      ctx.stroke();

      // Outer border
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2 / vp.zoom;
      ctx.strokeRect(cr.x, cr.y, cr.width, cr.height);

      // 8 Handles
      const hs = 9 / vp.zoom;
      for (const h of CROP_HANDLES) {
        const p = getHandlePos(cr, h);
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.5 / vp.zoom;
        ctx.fillRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
        ctx.strokeRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
      }
      ctx.restore();
    }

    // Keep the applied crop visible after leaving the crop tool
    if (engine.activeTool !== 'crop') {
      const { rect: cr } = engine.cropState;
      if (cr.x > 0 || cr.y > 0 || cr.width < bounds.width || cr.height < bounds.height) {
        ctx.fillStyle = 'rgba(2, 6, 23, 0.6)';
        ctx.fillRect(0, 0, bounds.width, cr.y);
        ctx.fillRect(0, cr.y + cr.height, bounds.width, bounds.height - (cr.y + cr.height));
        ctx.fillRect(0, cr.y, cr.x, cr.height);
        ctx.fillRect(cr.x + cr.width, cr.y, bounds.width - (cr.x + cr.width), cr.height);
      }
    }

    // Document border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1 / vp.zoom;
    ctx.strokeRect(0, 0, bounds.width, bounds.height);

    // Brush cursor preview
    if (cursorWorld && !showCompare && (engine.activeTool === 'brush' || engine.activeTool === 'eraser')) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cursorWorld.x, cursorWorld.y, engine.brushSettings.radius, 0, Math.PI * 2);
      ctx.strokeStyle = engine.activeTool === 'eraser' ? '#f8fafc' : '#fb7185';
      ctx.lineWidth = 1.5 / vp.zoom;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [
    engine.version,
    engine.doc,
    engine.viewportState,
    engine.cropState,
    engine.maskVisible,
    engine.activeTool,
    engine.mode,
    engine.outpaintPadding,
    engine.brushSettings.radius,
    engine.selectedLayerId,
    engine.compareMode,
    engine.compareSplit,
    engine.hasAiLayer,
    engine.peekOriginal,
    selectedTextId,
    editingText,
    cursorWorld,
    dashOffset,
    size,
  ]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return engine.viewport.screenToWorld({ x: clientX - rect.left, y: clientY - rect.top });
  };

  const hitTestCropHandle = (world: { x: number; y: number }): CropHandle | null => {
    const hitR = 12 / engine.viewportState.zoom;
    for (const h of CROP_HANDLES) {
      const p = getHandlePos(engine.cropState.rect, h);
      if (Math.abs(world.x - p.x) <= hitR && Math.abs(world.y - p.y) <= hitR) {
        return h;
      }
    }
    return null;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture?.(e.pointerId);

    if (engine.activeTool === 'pan' || e.button === 1) {
      userMovedViewRef.current = true;
      dragRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
      return;
    }
    // While comparing, dragging anywhere moves the divider (never paints hidden mask).
    if (engine.compareMode && engine.hasAiLayer && !engine.peekOriginal) {
      dragRef.current = { kind: 'compare' };
      engine.setCompareSplit(Math.max(0.02, Math.min(0.98, world.x / Math.max(1, engine.doc.width))));
      return;
    }
    if (engine.activeTool === 'crop') {
      const handle = hitTestCropHandle(world);
      if (handle) {
        dragRef.current = { kind: 'crop-handle', handle, lastWorldX: world.x, lastWorldY: world.y };
        return;
      }
      const cr = engine.cropState.rect;
      if (world.x >= cr.x && world.x <= cr.x + cr.width && world.y >= cr.y && world.y <= cr.y + cr.height) {
        dragRef.current = { kind: 'crop-move', lastWorldX: world.x, lastWorldY: world.y };
        return;
      }
      return;
    }
    if (engine.activeTool === 'magic-wand') {
      void engine.runMagicWand(world.x, world.y);
      return;
    }
    if (engine.activeTool === 'brush' || engine.activeTool === 'eraser') {
      dragRef.current = { kind: 'brush' };
      engine.startBrushStroke(world.x, world.y, engine.activeTool === 'eraser' ? 'erase' : 'paint', e.pressure || 1);
      return;
    }
    if (engine.activeTool === 'select' || engine.activeTool === 'text') {
      const textLayers = engine.doc.layers.filter((l): l is TextLayer => l.kind === 'text' && l.visible && !l.locked);
      for (let i = textLayers.length - 1; i >= 0; i--) {
        const layer = textLayers[i];
        if (!layer) continue;
        const zone = hitTestEditableText(world, layer.textData, {
          selected: selectedTextId === layer.id || engine.selectedLayerId === layer.id,
          viewport: { x: 0, y: 0, zoom: engine.viewportState.zoom },
        });
        if (zone) {
          setSelectedTextId(layer.id);
          engine.setSelectedLayerId(layer.id);
          engine.setPrimaryColor(layer.textData.fill);
          dragRef.current = {
            kind: 'text',
            before: engine.getDocument(),
            moved: false,
            layerId: layer.id,
            startWorldX: world.x,
            startWorldY: world.y,
            origX: layer.textData.x,
            origY: layer.textData.y,
          };
          return;
        }
      }
      // Clicking away only commits an open editor; otherwise it creates new text.
      const wasEditing = editingText !== null;
      setSelectedTextId(null);
      engine.setSelectedLayerId(null);
      if (engine.activeTool === 'text' && !wasEditing && e.button === 0) {
        dragRef.current = { kind: 'new-text', x: world.x, y: world.y };
      }
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    setCursorWorld(world);
    const drag = dragRef.current;

    if (!drag) {
      if (engine.compareMode && engine.hasAiLayer && !engine.peekOriginal && engine.activeTool !== 'pan') {
        setHoverCursor('ew-resize');
      } else if (engine.activeTool === 'crop') {
        const handle = hitTestCropHandle(world);
        if (handle) setHoverCursor(getHandleCursor(handle));
        else {
          const cr = engine.cropState.rect;
          const inside = world.x >= cr.x && world.x <= cr.x + cr.width && world.y >= cr.y && world.y <= cr.y + cr.height;
          setHoverCursor(inside ? 'move' : 'default');
        }
      } else {
        setHoverCursor(null);
      }
      return;
    }

    if (drag.kind === 'compare') {
      const next = Math.max(0.02, Math.min(0.98, world.x / Math.max(1, engine.doc.width)));
      engine.setCompareSplit(next);
    } else if (drag.kind === 'pan') {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      engine.viewport.panBy(dx, dy);
    } else if (drag.kind === 'crop-handle') {
      const dx = world.x - drag.lastWorldX;
      const dy = world.y - drag.lastWorldY;
      drag.lastWorldX = world.x;
      drag.lastWorldY = world.y;
      engine.cropper.resizeByHandle(drag.handle, dx, dy);
    } else if (drag.kind === 'crop-move') {
      const dx = world.x - drag.lastWorldX;
      const dy = world.y - drag.lastWorldY;
      drag.lastWorldX = world.x;
      drag.lastWorldY = world.y;
      engine.cropper.moveBy(dx, dy);
    } else if (drag.kind === 'brush') {
      engine.moveBrushStroke(world.x, world.y, e.pressure || 1);
    } else if (drag.kind === 'text') {
      const layer = engine.doc.layers.find((l): l is TextLayer => l.id === drag.layerId && l.kind === 'text');
      if (!layer) return;
      const nextX = drag.origX + (world.x - drag.startWorldX);
      const nextY = drag.origY + (world.y - drag.startWorldY);
      if (!drag.moved && Math.hypot(nextX - drag.origX, nextY - drag.origY) * engine.viewportState.zoom < 3) return;
      drag.moved = true;
      engine.updateTextSnapshot(layer.id, { ...layer.textData, x: nextX, y: nextY });
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.kind === 'brush') {
      engine.endBrushStroke();
    } else if (drag?.kind === 'text' && drag.moved) {
      engine.recordDocumentChange('텍스트 이동', drag.before);
    } else if (drag?.kind === 'new-text') {
      // Open the editor on pointer up: opening on pointer down would blur it immediately.
      const id = engine.addTextLayer({ x: drag.x, y: drag.y });
      if (id) {
        setSelectedTextId(id);
        setEditingText({ layerId: id, value: '새 텍스트' });
      }
    }
  };

  const handleDoubleClick = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (engine.activeTool !== 'select' && engine.activeTool !== 'text') return;
    const world = screenToWorld(e.clientX, e.clientY);
    const textLayers = engine.doc.layers.filter((l): l is TextLayer => l.kind === 'text' && l.visible && !l.locked);
    for (let i = textLayers.length - 1; i >= 0; i--) {
      const layer = textLayers[i];
      if (!layer) continue;
      const zone = hitTestEditableText(world, layer.textData, {
        selected: true,
        viewport: { x: 0, y: 0, zoom: engine.viewportState.zoom },
      });
      if (zone) {
        setSelectedTextId(layer.id);
        engine.setSelectedLayerId(layer.id);
        setEditingText({ layerId: layer.id, value: layer.textData.text });
        return;
      }
    }
  };

  const commitInlineText = () => {
    if (!editingText) return;
    engine.commitTextContent(editingText.layerId, editingText.value);
    setEditingText(null);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current++;
    if (e.dataTransfer.types.includes('Files')) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type === 'application/json' || file.name.toLowerCase().endsWith('.json')) {
      void engine.importProjectFile(file).catch(() => {
        // Error surfaced via engine.status.error
      });
      return;
    }
    if (file.type.startsWith('image/')) {
      void engine.loadImageFile(file).catch(() => {
        // Error surfaced via engine.status.error
      });
    }
  };

  const editingLayer = editingText
    ? engine.doc.layers.find((l): l is TextLayer => l.id === editingText.layerId && l.kind === 'text')
    : undefined;

  const cursorStyle =
    hoverCursor ??
    (engine.activeTool === 'pan'
      ? 'grab'
      : engine.activeTool === 'magic-wand'
        ? 'crosshair'
        : engine.activeTool === 'brush' || engine.activeTool === 'eraser'
          ? 'none'
          : 'default');

  const zoomCenter = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    return { x: (rect?.width ?? 0) / 2, y: (rect?.height ?? 0) / 2 };
  };

  return (
    <div
      ref={containerRef}
      className="studio-canvas-wrap"
      onDragEnter={handleDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <canvas
        ref={canvasRef}
        className="studio-canvas"
        style={{ cursor: cursorStyle, touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          setCursorWorld(null);
          setHoverCursor(null);
        }}
        onDoubleClick={handleDoubleClick}
      />

      <GuideBar engine={engine} onExport={onExport} onConnectAI={onConnectAI} />

      {editingText && editingLayer && (
        <textarea
          ref={inlineInputRef}
          className="inline-text-editor"
          value={editingText.value}
          style={{
            left: engine.viewportState.x + editingLayer.textData.x * engine.viewportState.zoom,
            top: engine.viewportState.y + editingLayer.textData.y * engine.viewportState.zoom,
            minWidth: Math.max(120, editingLayer.textData.width * engine.viewportState.zoom),
            fontSize: editingLayer.textData.fontSize * engine.viewportState.zoom,
            fontFamily: editingLayer.textData.fontFamily,
            fontWeight: editingLayer.textData.fontStyle.includes('bold') ? 700 : 400,
            color: editingLayer.textData.fill,
            textAlign: editingLayer.textData.align,
            lineHeight: editingLayer.textData.lineHeight,
            transform: editingLayer.textData.rotation ? `rotate(${editingLayer.textData.rotation}deg)` : undefined,
          }}
          onChange={(e) => setEditingText({ ...editingText, value: e.target.value })}
          onCompositionStart={() => {
            imeComposingRef.current = true;
          }}
          onCompositionEnd={() => {
            imeComposingRef.current = false;
          }}
          onBlur={commitInlineText}
          onKeyDown={(e) => {
            if (imeComposingRef.current || e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              setEditingText(null);
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              // Keep the window shortcut from also running the AI.
              e.stopPropagation();
              commitInlineText();
            }
          }}
        />
      )}

      {isDragOver && (
        <div className="drop-overlay">
          <div className="drop-overlay-card">이미지 또는 프로젝트(.studio.json) 파일을 놓아 열기</div>
        </div>
      )}

      {engine.peekOriginal && <div className="peek-banner">원본 미리보기 중 (\)</div>}

      <div className="canvas-hud">
        <button type="button" className="hud-btn" title="축소" onClick={() => { userMovedViewRef.current = true; engine.viewport.zoomBy(0.85, zoomCenter()); }}>
          −
        </button>
        <span className="hud-zoom">{Math.round(engine.viewportState.zoom * 100)}%</span>
        <button type="button" className="hud-btn" title="확대" onClick={() => { userMovedViewRef.current = true; engine.viewport.zoomBy(1.18, zoomCenter()); }}>
          +
        </button>
        <button type="button" className="hud-btn" title="화면 맞춤 (0)" onClick={fitViewport}>
          맞춤
        </button>
        <span className="hud-sep" />
        <span className="hud-dim">
          {engine.doc.width}×{engine.doc.height}
        </span>
        {engine.hasAiLayer && (
          <>
            <span className="hud-sep" />
            <button
              type="button"
              className={`hud-btn ${engine.compareMode ? 'active' : ''}`}
              title="원본과 결과 나란히 비교"
              onClick={() => engine.setCompareMode((v) => !v)}
            >
              비교
            </button>
            <button
              type="button"
              className={`hud-btn ${engine.peekOriginal ? 'active' : ''}`}
              title="원본 엿보기 (\ 홀드)"
              onPointerDown={() => engine.setPeekOriginal(true)}
              onPointerUp={() => engine.setPeekOriginal(false)}
              onPointerLeave={() => engine.setPeekOriginal(false)}
            >
              원본
            </button>
          </>
        )}
        <span className="hud-sep" />
        <button type="button" className="hud-btn" title="키보드 단축키" onClick={onOpenShortcuts}>
          ?
        </button>
      </div>
    </div>
  );
}
