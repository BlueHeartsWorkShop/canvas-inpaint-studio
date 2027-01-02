# 변경 기록 (Changelog)

모든 중요한 변경 사항은 이 파일에 문서화됩니다.

이 형식은 [Keep a Changelog 1.1.0](https://keepachangelog.com/ko/1.1.0/)을 따르며, 본 프로젝트는 [Semantic Versioning](https://semver.org/lang/ko/v2.0.0.html)을 적용합니다.

## [Unreleased]
### 변경
- 화면 재배치: 선택한 도구의 옵션은 캔버스 위에, 오른쪽 패널은 AI 편집과 레이어만
- 단계 안내 바와 "예시로 해보기", 도구 이름 표시, 화면 문구 한국어화
- AI 엔진 설정은 "고급 설정"으로 접음. 실행 후 마스크를 숨기고 전후 비교를 자동으로 켬
- 텍스트 도구로 빈 곳을 클릭하면 그 자리에 글자 생성. 글자 수정·이동을 실행 취소 가능
- 좁은 화면에서 한 열 레이아웃

- "AI 연결" 창 하나로 정리(OpenAI, 내 컴퓨터 Stable Diffusion, 데모, 직접 만든 서버). 연결 확인과 읽기 쉬운 오류 안내
- AUTOMATIC1111 / Forge 직접 연결 지원

### 수정
- OpenAI 편집이 종료된 모델을 쓰던 문제. gpt-image-2.6과 올바른 출력 크기를 사용
- 줌이 100%가 아닐 때 글자가 엉뚱한 위치·크기로 그려지는 문제
- 창 크기를 바꿔도 캔버스가 갱신되지 않고, Ctrl+휠이 페이지 전체를 확대하는 문제
- 마스크 도구에서 Backspace로 제목이 삭제되고, 글자 편집 중 Ctrl/Cmd+Enter가 AI까지 실행하는 문제
- 크롭 상태에서 인페인팅 결과가 늘어나는 문제
- `?` 단축키가 동작하지 않는 문제

## [0.1.0] - 2026-12-30
### 추가
- 첫 공개 배포: 순수 HTML5 Canvas 2D AI 인페인팅 및 이미지 편집 스튜디오
- BlueHeartsWorkShop 캔버스 10대 패키지 통합 (상세 내용 README 참고)
- 외부 AI 프로바이더 슬롯 구조 (Local Demo, OpenAI Images Edit, Custom HTTP Endpoint)
- AI 에이전트 플래너 (Local, Pi Agent (Browser), 다중 단계 딥 에이전트)
- 에이전트 실행 단일-Undo 트랜잭션 패키징

### 수정
- 에디터 텍스트 2중 스케일링 문제
- 모달 이중 테두리 시각 오류
- Outpaint 테두리 영역 정렬 문제
- 크롭/회전/반전 프리뷰 버그
- 파비콘 링크 오류

---

[0.1.0]: https://github.com/BlueHeartsWorkShop/canvas-inpaint-studio/releases/tag/v0.1.0