# Canvas Inpaint Studio

Pure HTML5 Canvas 2D **AI Inpainting & Image Editing Studio** integrating the `BlueHeartsWorkShop` canvas ecosystem — with **zero Konva dependency** and pluggable external AI providers.

## Integrated Packages

- `editor-command-core` — Priority async command queue, unified Undo/Redo history, PDA toolset manager
- `canvas-viewport-cropper` — Infinite zoom/pan viewport camera & non-destructive crop/rotate/flip
- `@blueheartsworkshop/canvas-magic-wand` — Flood fill selection, contour tracing (marching ants), mask morphology
- `@blueheartsworkshop/canvas-editable-text` — Pure Canvas 2D editable text with IME guard
- `@blueheartsworkshop/canvas-layer-model` — Immutable document & layer stack store
- `@blueheartsworkshop/canvas-mask-brush` — Smooth brush/eraser mask stroke engine with undo/redo patches
- `@blueheartsworkshop/canvas-compositor` — Pure Canvas 2D / OffscreenCanvas layer compositor & inpaint bundle exporter
- `@blueheartsworkshop/color-picker-react` — OKLCH/P3 color picker
- `@blueheartsworkshop/react-promise-modal` — Promise-based native `<dialog>` modals

## External AI Provider Plugin Slot

Built-in plugins:
- **Local Demo Simulator** (offline pipeline testing, no API key required)
- **OpenAI Images Edit** (`/v1/images/edits` with user-supplied API key)
- **Custom HTTP Endpoint** (connect ComfyUI / A1111 / custom proxy via `multipart/form-data` or JSON base64)

## Scripts

```bash
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```
