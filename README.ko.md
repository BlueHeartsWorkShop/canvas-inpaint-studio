# Canvas Inpaint Studio

`BlueHeartsWorkShop` 캔버스 패키지 생태계 10종을 **Konva 없이 100% 순수 HTML5 Canvas 2D + React 19**로 통합한 **AI 인페인팅·이미지 편집 스튜디오**입니다. 외부 AI를 자유롭게 연결할 수 있는 플러그인 슬롯 구조를 제공합니다.

**라이브 데모:** https://blueheartsworkshop.github.io/canvas-inpaint-studio/

![Canvas Inpaint Studio 워크스페이스](docs/screenshots/studio-main.png)

## 주요 기능

- **마스크 영역 보존 합성 & 경계 페더링**: 2-pass 분리형 박스 블러 페더링(`clipToMask` + `maskFeatherPx`)으로 마스크 바깥 원본 픽셀을 완벽하게 보존합니다.
- **Before / After 분할 비교 & 내보내기**: 인터랙티브 분할 핸들(`⇄`), 원본 엿보기(`\`), **Split** / **Side-by-Side** 비교 이미지 PNG 내보내기를 지원합니다.
- **8-핸들 비파괴 크롭**: 자유 / `1:1` / `16:9` / `9:16` / `4:3` 종횡비 프리셋, 3분할 가이드, ±90° 회전, 좌우·상하 반전을 지원합니다.
- **인라인 텍스트 편집 (IME 안전)**: 캔버스 위 텍스트 더블클릭으로 한글 IME 조합 충돌 없이 즉시 편집하며, 글자 크기·굵게·정렬·컬러 피커를 연동합니다.
- **프로 레이어 스택**: 드래그앤드롭 재정렬, 레이어 이름 더블클릭 인라인 수정, 타입 배지(`AI` / `TXT` / `MASK` / `IMG`), 가시성·잠금·복제·불투명도·블렌드 모드를 제공합니다.
- **프로젝트 파일 저장 / 불러오기 (`.studio.json`)**: 문서·레이어·알파 마스크·크롭·AI 설정을 안전하게 직렬화하고 원자적으로 복원합니다(내보내기 모달 또는 캔버스 드래그앤드롭).
- **쇼케이스 & 단축키 모달**: 패키지 카탈로그 모달 및 `?` 키보드 단축키 안내 모달을 내장했습니다.

## 스크린샷

| Before / After 분할 비교 | 8-핸들 크롭 | 10 OSS Packages |
| :---: | :---: | :---: |
| ![Before/After 분할 비교](docs/screenshots/studio-compare.png) | ![8-핸들 크롭](docs/screenshots/studio-crop.png) | ![10 Packages 모달](docs/screenshots/studio-packages.png) |

## 통합 패키지 (총 10개)

1. `@blueheartsworkshop/canvas-agent-kit` — 브라우저 AI 에이전트 이벤트 시스템, 플래너, 툴 레지스트리, 상태 추적
2. `editor-command-core` — 우선순위 비동기 커맨드 큐, 통합 Undo/Redo 히스토리, PDA 툴셋 상태 머신
3. `canvas-viewport-cropper` — 무한 줌/팬 뷰포트 카메라 & 비파괴 크롭·회전·플립
4. `@blueheartsworkshop/canvas-magic-wand` — 매직 완드 플러드 필, 윤곽선(marching ants), 마스크 모폴로지
5. `@blueheartsworkshop/canvas-editable-text` — Konva 의존성 없는 순수 Canvas 2D 텍스트 편집
6. `@blueheartsworkshop/canvas-layer-model` — 불변 문서 & 레이어 스택 스토어
7. `@blueheartsworkshop/canvas-mask-brush` — 브러시/지우개 마스크 스트로크 엔진 & Undo/Redo 패치
8. `@blueheartsworkshop/canvas-compositor` — 순수 Canvas 2D 합성 & 인페인팅/아웃페인팅 번들 생성
9. `@blueheartsworkshop/color-picker-react` — OKLCH/Display P3 컬러 피커
10. `@blueheartsworkshop/react-promise-modal` — 네이티브 `<dialog>` Promise 모달

## 도구 및 키보드 단축키

| 단축키 | 동작 |
|----------|------|
| `V` / `H` / `C` | 선택 / 팬 / 크롭 도구 전환 |
| `W` / `B` / `E` / `T` | 매직 완드 / 브러시 / 지우개 / 텍스트 도구 |
| `Space` (홀드) | 임시 캔버스 이동(팬) |
| `[` / `]` | 브러시·지우개 크기 감소 / 증가 |
| `0` / `1` | 화면 맞춤(Fit) / 100% 줌 |
| `\` (홀드) | 원본 이미지 엿보기 (AI·마스크 숨김) |
| `Cmd/Ctrl + Z` | 실행 취소 (`Shift` 포함 시 다시 실행) |
| `Cmd/Ctrl + Enter` | AI 인페인팅 즉시 실행 |
| 더블클릭 (텍스트) | 인라인 텍스트 편집 (IME 지원) |
| 더블클릭 (레이어명) | 레이어 이름 인라인 수정 (드래그로 재정렬) |
| `Delete` / `Backspace` | 선택한 텍스트 레이어 삭제 |
| `?` | 키보드 단축키 모달 열기 |

## 외부 AI 플러그인 슬롯

내장 플러그인:
- **데모 모드**: API 키 없이 오프라인에서 인페인팅 파이프라인을 즉시 테스트
- **OpenAI** (`gpt-image-2.6-flare` / `-sunburst`, 본인 API 키, 저장하지 않음)
- **내 컴퓨터 Stable Diffusion** (AUTOMATIC1111 또는 Forge를 `--api --cors-allow-origins=<이 페이지 주소>`로 실행)
- **직접 만든 서버** (`multipart/form-data` 또는 JSON base64)

## AI 에이전트 탭

- **Local Offline Planner** — 네트워크 호출 없이 브라우저 내에서 AI 계획 수립
- **Pi Agent (Browser)** — 단계별 브라우징 액션을 위한 경량 에이전트
- **Deep Agents (Multi-step)** — 도구 호출을 연결할 수 있는 다단계 추론 에이전트
- **Single-Undo Transaction Grouping** — 에이전트 액션은 원자적 Undo를 위해 단일 Undo 트랜잭션으로 그룹화

## 스크립트

```bash
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```

## English Documentation

[See English documentation](README.md)
