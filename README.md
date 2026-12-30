# Canvas Inpaint Studio

Pure HTML5 Canvas 2D **AI Inpainting & Image Editing Studio** integrating the `BlueHeartsWorkShop` canvas ecosystem — with **zero Konva dependency** and pluggable external AI providers.

**Live Demo:** https://blueheartsworkshop.github.io/canvas-inpaint-studio/

## Integrated Packages (10)

1. `@blueheartsworkshop/canvas-agent-kit` — Browser AI agent event system with planner, tool registry, and status tracking
2. `editor-command-core` — Priority async command queue, unified Undo/Redo history, PDA toolset manager
3. `canvas-viewport-cropper` — Infinite zoom/pan viewport camera & non-destructive crop/rotate/flip
4. `@blueheartsworkshop/canvas-magic-wand` — Flood fill selection, contour tracing (marching ants), mask morphology
5. `@blueheartsworkshop/canvas-editable-text` — Pure Canvas 2D editable text with IME guard
6. `@blueheartsworkshop/canvas-layer-model` — Immutable document & layer stack store
7. `@blueheartsworkshop/canvas-mask-brush` — Smooth brush/eraser mask stroke engine with undo/redo patches
8. `@blueheartsworkshop/canvas-compositor` — Pure Canvas 2D / OffscreenCanvas layer compositor & inpaint bundle exporter
9. `@blueheartsworkshop/color-picker-react` — OKLCH/P3 color picker
10. `@blueheartsworkshop/react-promise-modal` — Promise-based native `<dialog>` modals

## Tools & Keyboard Shortcuts

| Shortcut | Tool | Description |
|----------|------|-------------|
| `V` | Select | Select and transform layers |
| `H` | Pan | Pan the viewport (Space held also pans) |
| `C` | Crop | Crop and rotate/flip the canvas |
| `W` | Magic Wand | Flood-fill selection with tolerance control |
| `B` | Brush | Paint mask strokes |
| `E` | Eraser | Erase mask strokes |
| `T` | Text | Add a new text layer |

## External AI Provider Plugin Slot

Built-in plugins:
- **Local Demo Simulator** (offline pipeline testing, no API key required)
- **OpenAI Images Edit** (`/v1/images/edits` with user-supplied API key)
- **Custom HTTP Endpoint** (connect ComfyUI / A1111 / custom proxy via `multipart/form-data` or JSON base64)

## AI Agent Tab

- **Local Offline Planner** — AI planning directly in-browser without network calls
- **Pi Agent (Browser)** — Lightweight agent for per-step browsing actions
- **Deep Agents (Multi-step)** — Multi-step reasoning agents that can chain tool calls
- **Single-Undo Transaction Grouping** — Agent actions are grouped into a single Undo transaction for atomic undo

## Scripts

```bash
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```

## Korean Documentation

[한국어 문서 보기](README.ko.md)