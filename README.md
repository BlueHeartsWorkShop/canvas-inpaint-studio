# Canvas Inpaint Studio

Pure HTML5 Canvas 2D **AI Inpainting & Image Editing Studio** integrating 10 `BlueHeartsWorkShop` open-source packages — with **zero Konva dependency** and pluggable external AI providers.

**Live Demo:** https://blueheartsworkshop.github.io/canvas-inpaint-studio/

![Canvas Inpaint Studio Workspace](docs/screenshots/studio-main.png)

## Highlights

- **Mask-Preserving Composite & Feathering**: 2-pass separable box blur feathering (`clipToMask` + `maskFeatherPx`) keeps pixels outside your mask untouched.
- **Before / After Split Comparison & Export**: Interactive split-slider handle (`⇄`), original peek (`\`), and PNG export for both **Split** and **Side-by-Side** layouts.
- **8-Handle Non-Destructive Crop**: Free / `1:1` / `16:9` / `9:16` / `4:3` aspect ratio presets, rule-of-thirds guides, ±90° rotation, and horizontal/vertical flip.
- **Inline Text Editing (IME-Safe)**: Double-click text layers to edit directly on canvas with Korean/CJK IME composition guards, font size, bold, alignment, and color picker integration.
- **Pro Layer Stack**: Drag-and-drop reordering, double-click inline layer renaming, type badges (`AI` / `TXT` / `MASK` / `IMG`), visibility, lock, duplicate, opacity, and blend modes.
- **Project File Save / Load (`.studio.json`)**: Save and atomically restore documents, layers, alpha masks, crop state, and AI settings (via Export modal or drag-and-drop onto canvas) with strict image source & schema validation.
- **Showcase & Shortcuts Modals**: Built-in package catalog modal and `?` keyboard shortcut guide.

## Screenshots

| Before / After Comparison | 8-Handle Crop | 10 OSS Packages |
| :---: | :---: | :---: |
| ![Before/After Comparison](docs/screenshots/studio-compare.png) | ![8-Handle Crop](docs/screenshots/studio-crop.png) | ![10 Packages Modal](docs/screenshots/studio-packages.png) |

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

| Shortcut | Action |
|----------|--------|
| `V` / `H` / `C` | Select / Pan / Crop tool |
| `W` / `B` / `E` / `T` | Magic Wand / Brush / Eraser / Text tool |
| `Space` (hold) | Temporary viewport pan |
| `[` / `]` | Decrease / increase brush or eraser size |
| `0` / `1` | Fit to viewport / 100% zoom |
| `\` (hold) | Peek original image (hide AI & mask layers) |
| `Cmd/Ctrl + Z` | Undo (`+ Shift` to Redo) |
| `Cmd/Ctrl + Enter` | Run AI inpainting immediately |
| Double-click (Text) | Inline text editing (IME-safe) |
| Double-click (Layer name) | Inline layer rename (drag to reorder) |
| `Delete` / `Backspace` | Delete selected text layer |
| `?` | Open keyboard shortcuts modal |

## External AI Provider Plugin Slot

Built-in plugins:
- **Demo mode** (offline pipeline testing, no API key required)
- **OpenAI** (`gpt-image-2.6-flare` / `-sunburst`, your own API key, never stored)
- **Local Stable Diffusion** (AUTOMATIC1111 or Forge started with `--api --cors-allow-origins=<this page's origin>`)
- **Custom HTTP Endpoint** (your own server, `multipart/form-data` or JSON base64)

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
