# Canvas Inpaint Studio

`BlueHeartsWorkShop` 캔버스 패키지 생태계를 **Konva 없이 100% 순수 HTML5 Canvas 2D + React 19**로 통합한 **AI 인페인팅·이미지 편집 스튜디오**입니다. 외부 AI를 자유롭게 연결할 수 있는 플러그인 슬롯 구조를 제공합니다.

## 통합 패키지

- `editor-command-core` — 우선순위 커맨드 큐, 통합 Undo/Redo 히스토리, PDA 툴셋 상태머신 (`Space` 임시 팬 지원)
- `canvas-viewport-cropper` — 무한 줌/팬 뷰포트 카메라 & 비파괴 크롭·회전·플립
- `@blueheartsworkshop/canvas-magic-wand` — 매직 완드 플러드 필, 윤곽선(marching ants), 마스크 모폴로지
- `@blueheartsworkshop/canvas-editable-text` — Konva 의존성 없는 순수 Canvas 2D 텍스트 편집
- `@blueheartsworkshop/canvas-layer-model` — 불변 문서 & 레이어 스택 스토어
- `@blueheartsworkshop/canvas-mask-brush` — 브러시/지우개 마스크 스트로크 엔진 & Undo/Redo 패치
- `@blueheartsworkshop/canvas-compositor` — 순수 Canvas 2D 합성 & 인페인팅/아웃페인팅 번들 생성
- `@blueheartsworkshop/color-picker-react` — OKLCH/Display P3 컬러 피커
- `@blueheartsworkshop/react-promise-modal` — 네이티브 `<dialog>` Promise 모달

## 외부 AI 플러그인 슬롯

- **Local Demo Simulator**: API 키 없이 오프라인에서 인페인팅 파이프라인을 즉시 테스트
- **OpenAI Images Edit**: 사용자가 직접 API 키를 입력해 `/v1/images/edits` 호출
- **Custom HTTP Endpoint**: 자체 서버/ComfyUI/A1111 프록시를 `multipart/form-data` 또는 JSON base64로 연결

## 실행

```bash
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```
