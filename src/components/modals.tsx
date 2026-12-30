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
  exportFinal: (mime: 'image/png' | 'image/webp') => Promise<Blob>;
  exportPair: () => Promise<{ imageBlob: Blob; maskBlob: Blob; alphaRatio: number; width: number; height: number }>;
}): Promise<void> {
  try {
    await modal.open<void>(({ resolve }) => {
      return (
        <div className="studio-modal">
          <h2>내보내기</h2>
          <p className="hint-text">최종 합성 이미지 또는 AI 인페인팅용 이미지/마스크 쌍을 다운로드합니다.</p>
          <div className="stack-sm">
            <button
              type="button"
              className="btn-primary full"
              onClick={async () => {
                const blob = await handlers.exportFinal('image/png');
                downloadBlob(blob, 'studio-export.png');
              }}
            >
              최종 이미지 다운로드 (PNG)
            </button>
            <button
              type="button"
              className="btn-secondary full"
              onClick={async () => {
                const blob = await handlers.exportFinal('image/webp');
                downloadBlob(blob, 'studio-export.webp');
              }}
            >
              최종 이미지 다운로드 (WebP)
            </button>
            <button
              type="button"
              className="btn-secondary full"
              onClick={async () => {
                const pair = await handlers.exportPair();
                downloadBlob(pair.imageBlob, 'inpaint-image.png');
                downloadBlob(pair.maskBlob, 'inpaint-mask.png');
              }}
            >
              AI 인페인팅 쌍 다운로드 (image + mask)
            </button>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={() => resolve()}>
              닫기
            </button>
          </div>
        </div>
      );
    });
  } catch {
    // dismissed
  }
}
