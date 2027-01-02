# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]
### Changed
- New layout: options for the active tool sit above the canvas; the right panel holds only AI editing and layers
- Step-by-step guide bar with a one-click example, named tool buttons, Korean UI labels
- Engine settings are folded under "Advanced"; the mask hides and before/after compare opens after a run
- Clicking the canvas with the text tool creates text in place; text edits and moves are undoable
- Single-column layout on narrow screens

- One "Connect AI" dialog (OpenAI, local Stable Diffusion, demo, own server) with a connection check and readable errors
- Direct AUTOMATIC1111 / Forge support

### Fixed
- OpenAI editing used retired models; now uses gpt-image-2.6 with a valid output size
- Text drawn at the wrong position and size when zoom was not 100%
- Canvas not updating on window resize; Ctrl+wheel zooming the whole page
- Backspace with a mask tool deleting the title text; Ctrl/Cmd+Enter in the text editor also running the AI
- Inpaint result stretched when a crop was applied
- `?` shortcut not opening the shortcut list

## [0.1.0] - 2026-12-30
### Added
- Initial public release: Pure HTML5 Canvas 2D AI Inpainting & Image Editing Studio
- Integrates all 10 core `BlueHeartsWorkShop` canvas packages (see README)
- Pluggable external AI provider slots (Local Demo, OpenAI Images Edit, Custom HTTP Endpoint)
- AI Agent Planner (Local, Pi Agent (Browser), Deep Multi-step Agent)
- Single-Undo transaction grouping for agent actions

### Fixed
- Double-scaled editable text rendering issue
- Modal dialog double border visual issue
- Outpaint alignment for edge generation
- Crop/Rotate/Flip preview bugs
- Broken favicon link

---

[0.1.0]: https://github.com/BlueHeartsWorkShop/canvas-inpaint-studio/releases/tag/v0.1.0