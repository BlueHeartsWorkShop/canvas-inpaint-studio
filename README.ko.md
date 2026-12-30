# Canvas Inpaint Studio

`BlueHeartsWorkShop` 캔버스 패키지 생태계를 **Konva 없이 100% 순수 HTML5 Canvas 2D + React 19**로 통합한 **AI 인페인팅·이미지 편집 스튜디오**입니다. 외부 AI를 자유롭게 연결할 수 있는 플러그인 슬롯 구조를 제공합니다.

**라이브 데모:** https://blueheartsworkshop.github.io/canvas-inpaint-studio/

## 통합 패키지 (총 10개)

1. `@blueheartsworkshop/canvas-agent-kit` — 브라우저 AI 에이전트 이벤트 시스템, 플래너, 툴 레지스트리, 상태 추적
2. `editor-command-core` — 우선순위 비동기 커맨드 큐, 통합 Undo/Redo 히스토리, PDA 툴셋 상태머니
3. `canvas-viewport-cropper` — 무한 줌/팬 뷰포트 카메라 & 비파괴 크롭·회전·플립
4. `@blueheartsworkshop/canvas-magic-wand` — 매직 완드 플러드 필, 윤곽선(marching ants), 마스크 모폴로지
5. `@blueheartsworkshop/canvas-editable-text` — Konva 의존성 없는 순수 Canvas 2D 텍스트 편집
6. `@blueheartsworkshop/canvas-layer-model` — 불변 문서 & 레이어 스택 스토어
7. `@blueheartsworkshop/canvas-mask-brush` — 브러시/지우개 마스크 스트로크 엔진 & Undo/Redo 패치
8. `@blueheartsworkshop/canvas-compositor` — 순수 Canvas 2D 합성 & 인페인팅/아웃페인팅 번들 생성
9. `@blueheartsworkshop/color-picker-react` — OKLCH/Display P3 컬러 피커
10. `@blueheartsworkshop/react-promise-modal` — 네이티브 `<dialog>` Promise 모달

## 도구 및 바로 가기 키

| 바로 가기 | 도구 | 설명 |
|----------|------|------|
| `V` | 선택 | 레이어 선택 및 변환 |
| `H` | 팬 | 뷰포트 팬 (Space Held 시에도 팬 동작) |
| `C` | 크롭 | 캔버스 크롭 및 회전/플립 |
| `W` | 매직 완드 | 허용 오차 기반 플러드 필 선택 |
| `B` | 브러시 | 마스크 스트로크로 그리기 |
| `E` | 지우개 | 마스크 스트로크 지우기 |
| `T` | 텍스트 | 새 텍스트 레이어 추가 |

## 외부 AI 플러그인 슬롯

내장 플러그인:
- **Local Demo Simulator**: API 키 없이 오프라인에서 인페인팅 파이프라인을 즉시 테스트
- **OpenAI Images Edit**: 사용자가 직접 API 키를 입력해 `/v1/images/edits` 호출
- **Custom HTTP Endpoint**: 자체 서버/ComfyUI/A1111 프록시를 `multipart/form-data` 또는 JSON base64로 연결

## AI 에이전트 탭

- **Local Offline Planner** — 네트워크 호출 없이 브라우저 내 where AI 계획 수립
- **Pi Agent (Browser)** — 단계별 브라우징 액션을 위한 경량 에이전트
- **Deep Agents (Multi-step)** — 도구 호출을 연결할 수 있는 다단계 추리 에이전트
- **Single-Undo Transaction Grouping** — 에이전트 액션은 원자적 Undo를 위해 단일 Undo 트랜잭션에 그룹화

## 스크립트

```bash
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```

## English Documentation

[See English documentation](README.md)