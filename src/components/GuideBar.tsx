import { useState } from 'react';
import type { useStudioEngine } from '../studio/useStudioEngine';

interface GuideBarProps {
  engine: ReturnType<typeof useStudioEngine>;
  onExport: () => void;
  onConnectAI: () => void;
}

/** One-line "what to do next" hint floating over the canvas. */
export function GuideBar({ engine, onExport, onConnectAI }: GuideBarProps) {
  const [dismissed, setDismissed] = useState(false);
  const [trying, setTrying] = useState(false);
  const { busy, error } = engine.status;

  if (engine.peekOriginal) return null;

  const canTry =
    engine.activeProviderId === 'local-demo' && engine.doc.layers.some((l) => l.id === 'bg-sample');

  // Selects the sun in the sample artwork and fills it, to show the whole flow in one click.
  const tryExample = async () => {
    setTrying(true);
    try {
      engine.setMode('inpaint');
      const prompt = '보랏빛 보름달';
      engine.setPrompt(prompt);
      if (await engine.runMagicWand(553, 174, { tolerance: 36, contiguous: true, combineOp: 'replace' })) {
        await engine.runInpaint({ prompt });
      }
    } finally {
      setTrying(false);
    }
  };

  let text: string;
  let actions: Array<{ label: string; run: () => void; primary?: boolean }> = [];

  if (busy) {
    text = '③ 만드는 중입니다…';
    actions = [{ label: '중지', run: engine.cancelInpaint }];
  } else if (engine.hasAiLayer && engine.compareMode) {
    text = '④ 화면을 좌우로 끌어 전후를 비교하세요';
    actions = [
      ...(engine.activeProviderId === 'local-demo' ? [{ label: '실제 AI 연결', run: onConnectAI }] : []),
      { label: '비교 끄기', run: () => engine.setCompareMode(false) },
      { label: '내보내기', run: onExport, primary: true },
    ];
  } else if (engine.hasMask && engine.maskVisible) {
    text = '② 원하는 내용을 적고 실행하세요';
    actions = [{ label: 'AI로 채우기', run: () => void engine.runInpaint(), primary: true }];
  } else if (engine.hasAiLayer) {
    text = '다른 곳도 칠해서 바꾸거나, 결과를 저장하세요';
    actions = [{ label: '내보내기', run: onExport, primary: true }];
  } else {
    text = '① 바꾸고 싶은 곳을 문질러 칠하세요';
    if (canTry) actions = [{ label: '예시로 해보기', run: () => void tryExample(), primary: true }];
  }

  // Errors always show, even after the guide was dismissed.
  if (dismissed && !error) return null;

  return (
    <div className="guide-bar" role="status">
      <span className={error ? 'status-error' : ''}>{error ?? text}</span>
      {error && engine.activeProviderId !== 'local-demo' && (
        <button type="button" className="btn-primary" onClick={onConnectAI}>
          AI 연결 확인
        </button>
      )}
      {!error &&
        actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className={action.primary ? 'btn-primary' : 'btn-secondary'}
            disabled={trying || engine.agentStatus.busy}
            onClick={action.run}
          >
            {action.label}
          </button>
        ))}
      {!error && (
        <button type="button" className="btn-icon" aria-label="안내 닫기" onClick={() => setDismissed(true)}>
          ×
        </button>
      )}
    </div>
  );
}
