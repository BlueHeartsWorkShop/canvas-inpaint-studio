import { hitTestEditableText, renderEditableText } from '@blueheartsworkshop/canvas-editable-text';
import type { TextLayer } from '@blueheartsworkshop/canvas-layer-model';
import { type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent, useEffect, useRef, useState } from 'react';
import type { useStudioEngine } from '../studio/useStudioEngine';

type StudioEngine = ReturnType<typeof useStudioEngine>;

interface StudioCanvasProps {
  engine: StudioEngine;
}

export function StudioCanvas({ engine }: StudioCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const maskPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<
    | null
    | { kind: 'pan'; lastX: number; lastY: number }
    | { kind: 'brush' }
    | { kind: 'text'; layerId: string; startWorldX: number; startWorldY: number; origX: number; origY: number }
  >(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [dashOffset, setDashOffset] = useState(0);

  // Marching ants animation when a contour exists
  useEffect(() => {
    if (!engine.contourPathRef.current) return;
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
  }, [engine.version]);

  // Center document once on mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      engine.viewport.fitRect(
        { x: 0, y: 0, width: engine.doc.width, height: engine.doc.height },
        { width: rect.width, height: rect.height },
        { padding: 32 },
      );
    }
    engine.bump();
  }, []);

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
    ctx.save();
    ctx.translate(vp.x, vp.y);
    ctx.scale(vp.zoom, vp.zoom);

    // Document checkerboard & background
    const docW = engine.doc.width;
    const docH = engine.doc.height;
    const { rotation, flipX, flipY } = engine.cropState;
    const hasCropTransform = rotation !== 0 || flipX || flipY;
    const bounds = hasCropTransform ? engine.cropper.getRotatedBounds() : { width: docW, height: docH };

    if (hasCropTransform) {
      ctx.translate((docW - bounds.width) / 2, (docH - bounds.height) / 2);
    }

    ctx.save();
    if (hasCropTransform) {
      ctx.translate(bounds.width / 2, bounds.height / 2);
      if (rotation) ctx.rotate((rotation * Math.PI) / 180);
      if (flipX || flipY) ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      ctx.translate(-docW / 2, -docH / 2);
    }

    ctx.fillStyle = engine.doc.backgroundColor;
    ctx.fillRect(0, 0, docW, docH);

    // Render layers (defer mask overlay so it always appears above raster/AI/text layers)
    let maskLayer: (typeof engine.doc.layers)[number] | null = null;
    for (const layer of engine.doc.layers) {
      if (layer.kind === 'mask') {
        maskLayer = layer;
        continue;
      }
      if (!layer.visible || layer.opacity <= 0) continue;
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
        if (!hasCropTransform) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        ctx.globalAlpha = layer.opacity;
        ctx.globalCompositeOperation = layer.blendMode;
        renderEditableText(ctx, layer.textData, {
          selected: !hasCropTransform && selectedTextId === layer.id && (engine.activeTool === 'select' || engine.activeTool === 'text'),
          editing: false,
          ...(hasCropTransform ? {} : { viewport: vp }),
          selectionColor: '#38bdf8',
        });
        ctx.restore();
      }
    }

    // Always draw mask preview overlay above image/AI/text layers when enabled
    if (engine.maskVisible && (!maskLayer || (maskLayer.visible && maskLayer.opacity > 0))) {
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
    if (engine.maskVisible && engine.contourPathRef.current) {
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

    // End rotated/flipped document layer transform before drawing bounds overlays
    ctx.restore();

    // Outpaint preview border
    if (engine.mode === 'outpaint') {
      const { top, right, bottom, left } = engine.outpaintPadding;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2 / vp.zoom;
      ctx.setLineDash([8 / vp.zoom, 6 / vp.zoom]);
      ctx.strokeRect(-left, -top, bounds.width + left + right, bounds.height + top + bottom);
      ctx.restore();
    }

    // Crop overlay when crop tool active
    if (engine.activeTool === 'crop') {
      const { rect } = engine.cropState;
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.fillRect(0, 0, bounds.width, rect.y);
      ctx.fillRect(0, rect.y + rect.height, bounds.width, bounds.height - (rect.y + rect.height));
      ctx.fillRect(0, rect.y, rect.x, rect.height);
      ctx.fillRect(rect.x + rect.width, rect.y, bounds.width - (rect.x + rect.width), rect.height);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2 / vp.zoom;
      ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
      ctx.restore();
    }

    // Document border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1 / vp.zoom;
    ctx.strokeRect(0, 0, bounds.width, bounds.height);

    // Brush cursor preview
    if (cursorWorld && (engine.activeTool === 'brush' || engine.activeTool === 'eraser')) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cursorWorld.x, cursorWorld.y, engine.brushSettings.radius, 0, Math.PI * 2);
      ctx.strokeStyle = engine.activeTool === 'eraser' ? '#f8fafc' : '#fb7185';
      ctx.lineWidth = 1.5 / vp.zoom;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [engine.version, engine.doc, engine.viewportState, engine.cropState, engine.maskVisible, engine.activeTool, engine.mode, engine.outpaintPadding, engine.brushSettings.radius, selectedTextId, cursorWorld, dashOffset]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return engine.viewport.screenToWorld({ x: sx, y: sy });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture?.(e.pointerId);

    if (engine.activeTool === 'pan' || e.button === 1) {
      dragRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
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
      const textLayers = engine.doc.layers.filter((l): l is TextLayer => l.kind === 'text' && l.visible);
      for (let i = textLayers.length - 1; i >= 0; i--) {
        const layer = textLayers[i];
        if (!layer) continue;
        const zone = hitTestEditableText(world, layer.textData, {
          selected: selectedTextId === layer.id,
          viewport: { x: 0, y: 0, zoom: engine.viewportState.zoom },
        });
        if (zone) {
          setSelectedTextId(layer.id);
          dragRef.current = {
            kind: 'text',
            layerId: layer.id,
            startWorldX: world.x,
            startWorldY: world.y,
            origX: layer.textData.x,
            origY: layer.textData.y,
          };
          return;
        }
      }
      setSelectedTextId(null);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    setCursorWorld(world);
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'pan') {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      engine.viewport.panBy(dx, dy);
    } else if (drag.kind === 'brush') {
      engine.moveBrushStroke(world.x, world.y, e.pressure || 1);
    } else if (drag.kind === 'text') {
      const layer = engine.doc.layers.find((l): l is TextLayer => l.id === drag.layerId && l.kind === 'text');
      if (!layer) return;
      const nextX = drag.origX + (world.x - drag.startWorldX);
      const nextY = drag.origY + (world.y - drag.startWorldY);
      engine.updateTextSnapshot(layer.id, { ...layer.textData, x: nextX, y: nextY });
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.kind === 'brush') {
      engine.endBrushStroke();
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    engine.viewport.applyWheel(
      { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, ctrlKey: e.ctrlKey, metaKey: e.metaKey },
      { x: e.clientX - rect.left, y: e.clientY - rect.top },
    );
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file?.type.startsWith('image/')) {
      void engine.loadImageFile(file);
    }
  };

  const cursorStyle =
    engine.activeTool === 'pan'
      ? 'grab'
      : engine.activeTool === 'magic-wand'
        ? 'crosshair'
        : engine.activeTool === 'brush' || engine.activeTool === 'eraser'
          ? 'none'
          : 'default';

  return (
    <div
      ref={containerRef}
      className="studio-canvas-wrap"
      onDragOver={(e) => e.preventDefault()}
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
        onPointerLeave={() => setCursorWorld(null)}
        onWheel={handleWheel}
      />
      <div className="canvas-hud">
        <span>{Math.round(engine.viewportState.zoom * 100)}%</span>
        <span>·</span>
        <span>
          {engine.doc.width}×{engine.doc.height}
        </span>
      </div>
    </div>
  );
}
