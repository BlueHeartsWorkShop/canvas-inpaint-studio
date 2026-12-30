import { modal } from '@blueheartsworkshop/react-promise-modal';
import { useState } from 'react';
import type { InpaintProviderPlugin, InpaintProviderSettings } from '../ai/plugin';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openProviderSettingsModal(
  plugin: InpaintProviderPlugin,
  currentSettings: InpaintProviderSettings,
): Promise<InpaintProviderSettings | null> {
  try {
    const result = await modal.open<InpaintProviderSettings>(({ resolve, dismiss }) => {
      return (
        <ProviderSettingsForm
          plugin={plugin}
          initialSettings={currentSettings}
          onSave={(next) => resolve(next)}
          onCancel={() => dismiss('close')}
        />
      );
    });
    return result ?? null;
  } catch {
    return null;
  }
}

function ProviderSettingsForm({
  plugin,
  initialSettings,
  onSave,
  onCancel,
}: {
  plugin: InpaintProviderPlugin;
  initialSettings: InpaintProviderSettings;
  onSave: (settings: InpaintProviderSettings) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<InpaintProviderSettings>({ ...initialSettings });
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = plugin.validateSettings(values);
    if (err) {
      setError(err);
      return;
    }
    onSave(values);
  };

  return (
    <form className="studio-modal" onSubmit={handleSubmit}>
      <h2>{plugin.name} 설정</h2>
      <p className="hint-text">{plugin.description}</p>
      <div className="stack-sm">
        {plugin.fields.map((field) => (
          <label key={field.key} className="field">
            <span>{field.label}</span>
            {field.type === 'select' ? (
              <select
                value={String(values[field.key] ?? field.defaultValue ?? '')}
                onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
              >
                {field.options?.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={field.type}
                value={String(values[field.key] ?? field.defaultValue ?? '')}
                placeholder={field.placeholder}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value,
                  }))
                }
              />
            )}
          </label>
        ))}
      </div>
      {error && <p className="status-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="btn-primary">
          저장
        </button>
      </div>
    </form>
  );
}

export async function openExportModal(handlers: {
  width?: number;
  height?: number;
  layerCount?: number;
  exportFinal: (mime: 'image/png' | 'image/webp') => Promise<Blob>;
  exportPair: () => Promise<{ imageBlob: Blob; maskBlob: Blob; alphaRatio: number; width: number; height: number }>;
}): Promise<void> {
  try {
    await modal.open<void>(({ resolve }) => {
      return <ExportModalBody handlers={handlers} onClose={() => resolve()} />;
    });
  } catch {
    // dismissed
  }
}

function ExportModalBody({
  handlers,
  onClose,
}: {
  handlers: {
    width?: number;
    height?: number;
    layerCount?: number;
    exportFinal: (mime: 'image/png' | 'image/webp') => Promise<Blob>;
    exportPair: () => Promise<{ imageBlob: Blob; maskBlob: Blob; alphaRatio: number; width: number; height: number }>;
  };
  onClose: () => void;
}) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const runExport = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    setFeedback(null);
    try {
      await fn();
      setFeedback(`${label} 다운로드가 시작되었습니다.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="studio-modal">
      <h2>내보내기</h2>
      <p className="hint-text">
        최종 합성 이미지 또는 AI 인페인팅용 이미지/마스크 쌍을 다운로드합니다.
      </p>
      {(handlers.width || handlers.layerCount !== undefined) && (
        <div className="modal-meta-row">
          {handlers.width && handlers.height && (
            <span className="meta-pill">
              {handlers.width}×{handlers.height}px
            </span>
          )}
          {handlers.layerCount !== undefined && <span className="meta-pill">레이어 {handlers.layerCount}개</span>}
        </div>
      )}
      <div className="stack-sm">
        <button
          type="button"
          className="btn-primary full"
          disabled={busy}
          onClick={() =>
            void runExport('PNG', async () => {
              const blob = await handlers.exportFinal('image/png');
              downloadBlob(blob, 'studio-export.png');
            })
          }
        >
          최종 이미지 다운로드 (PNG)
        </button>
        <button
          type="button"
          className="btn-secondary full"
          disabled={busy}
          onClick={() =>
            void runExport('WebP', async () => {
              const blob = await handlers.exportFinal('image/webp');
              downloadBlob(blob, 'studio-export.webp');
            })
          }
        >
          최종 이미지 다운로드 (WebP)
        </button>
        <button
          type="button"
          className="btn-secondary full"
          disabled={busy}
          onClick={() =>
            void runExport('AI 인페인팅 쌍', async () => {
              const pair = await handlers.exportPair();
              downloadBlob(pair.imageBlob, 'inpaint-image.png');
              downloadBlob(pair.maskBlob, 'inpaint-mask.png');
            })
          }
        >
          AI 인페인팅 쌍 다운로드 (image + mask)
        </button>
      </div>
      {feedback && <p className="status-ok">{feedback}</p>}
      <div className="modal-actions">
        <button type="button" className="btn-secondary" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}

const STUDIO_PACKAGES: Array<{ name: string; role: string; tag: string }> = [
  { name: 'editor-command-core', role: 'Undo/Redo 히스토리, 트랜잭션, 도구 레지스트리 및 단축키 코어', tag: 'Core' },
  { name: 'canvas-viewport-cropper', role: '줌/팬 뷰포트 변환, 8-핸들 크롭, 회전/반전 좌표 계산', tag: 'Viewport' },
  { name: '@blueheartsworkshop/canvas-layer-model', role: '불변 문서·레이어 모델, 가시성·불투명도·블렌드·잠금·복제', tag: 'Model' },
  { name: '@blueheartsworkshop/canvas-mask-brush', role: '압력 감지 마스크 브러시/지우개 스트로크 & 더티 패치', tag: 'Mask' },
  { name: '@blueheartsworkshop/canvas-magic-wand', role: '플러드 필 선택, 마스크 모폴로지(팽창/침식), 마칭 앤츠 윤곽', tag: 'Selection' },
  { name: '@blueheartsworkshop/canvas-editable-text', role: 'Pure Canvas 2D 회전 텍스트 렌더링, 히트테스트 & 편집', tag: 'Text' },
  { name: '@blueheartsworkshop/canvas-compositor', role: '멀티 레이어 합성 및 인페인팅 image+mask 번들 익스포트', tag: 'Export' },
  { name: '@blueheartsworkshop/canvas-agent-kit', role: '로컬 플래너 & Deep Agents 기반 자율 캔버스 편집 루프', tag: 'Agent' },
  { name: '@blueheartsworkshop/color-picker-react', role: '고성능 HSV/Hex React 컬러 피커 컴포넌트', tag: 'UI' },
  { name: '@blueheartsworkshop/react-promise-modal', role: 'async/await 기반 선언적 Promise 모달 시스템', tag: 'UI' },
];

export async function openStackModal(): Promise<void> {
  try {
    await modal.open<void>(({ resolve }) => (
      <div className="studio-modal studio-modal--wide">
        <div className="section-header">
          <h2>Powered by 10 OSS Packages</h2>
          <span className="badge">BlueHeartsWorkShop</span>
        </div>
        <p className="hint-text">
          이 스튜디오는 10개의 독립 오픈소스 Canvas·UI 패키지를 순수 HTML5 Canvas 2D로 조합한 레퍼런스 쇼케이스입니다.
        </p>
        <div className="stack-grid">
          {STUDIO_PACKAGES.map((pkg) => (
            <a
              key={pkg.name}
              className="stack-card"
              href={`https://www.npmjs.com/package/${pkg.name}`}
              target="_blank"
              rel="noreferrer"
            >
              <div className="stack-card-head">
                <span className="stack-card-name">{pkg.name}</span>
                <span className="layer-badge layer-badge--ai">{pkg.tag}</span>
              </div>
              <span className="stack-card-role">{pkg.role}</span>
            </a>
          ))}
        </div>
        <div className="modal-actions">
          <a
            className="btn-secondary link-btn"
            href="https://github.com/BlueHeartsWorkShop/canvas-inpaint-studio"
            target="_blank"
            rel="noreferrer"
          >
            GitHub 저장소
          </a>
          <button type="button" className="btn-primary" onClick={() => resolve()}>
            닫기
          </button>
        </div>
      </div>
    ));
  } catch {
    // dismissed
  }
}

const SHORTCUT_ITEMS: Array<{ keys: string; desc: string }> = [
  { keys: 'V / H / C', desc: '선택 / 팬 / 크롭 도구 전환' },
  { keys: 'W / B / E / T', desc: '매직 완드 / 브러시 / 지우개 / 텍스트' },
  { keys: 'Space (홀드)', desc: '임시 캔버스 이동(팬)' },
  { keys: '[ / ]', desc: '브러시·지우개 크기 감소 / 증가' },
  { keys: '0 / 1', desc: '화면 맞춤(Fit) / 100% 줌' },
  { keys: '\\ (홀드)', desc: '원본 이미지 엿보기 (AI·마스크 숨김)' },
  { keys: 'Cmd/Ctrl + Z', desc: '실행 취소 (Shift 포함 시 다시 실행)' },
  { keys: 'Cmd/Ctrl + Enter', desc: 'AI 인페인팅 즉시 실행' },
  { keys: '더블클릭 (텍스트)', desc: '인라인 텍스트 편집 (IME 지원)' },
  { keys: 'Delete / Backspace', desc: '선택한 텍스트 레이어 삭제' },
];

export async function openShortcutsModal(): Promise<void> {
  try {
    await modal.open<void>(({ resolve }) => (
      <div className="studio-modal">
        <h2>키보드 단축키</h2>
        <div className="shortcut-list">
          {SHORTCUT_ITEMS.map((item) => (
            <div key={item.keys} className="shortcut-row">
              <kbd className="kbd">{item.keys}</kbd>
              <span className="shortcut-desc">{item.desc}</span>
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={() => resolve()}>
            닫기
          </button>
        </div>
      </div>
    ));
  } catch {
    // dismissed
  }
}
