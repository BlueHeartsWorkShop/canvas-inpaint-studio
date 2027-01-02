import { modal } from '@blueheartsworkshop/react-promise-modal';
import { useEffect, useRef, useState } from 'react';
import type { ConnectionResult, InpaintProviderSettings } from '../ai/plugin';
import { OPENAI_MODELS, testOpenAIConnection } from '../ai/providers/openai-provider';
import { launchFlags, SD_DEFAULT_URL, testSdConnection } from '../ai/providers/sd-webui-provider';

export interface AIConnectionChoice {
  providerId: string;
  settings: InpaintProviderSettings;
}

const CHOICES = [
  { id: 'openai-images', title: 'OpenAI', note: '가장 쉬움 · API 키만 있으면 됩니다 (유료)' },
  { id: 'sd-webui', title: '내 컴퓨터 Stable Diffusion', note: '무료 · AUTOMATIC1111 또는 Forge가 설치돼 있어야 합니다' },
  { id: 'local-demo', title: '데모 모드', note: '연결 없이 흐름만 체험합니다' },
  { id: 'custom-http', title: '직접 만든 서버', note: '개발자용' },
];

function ConnectForm({
  activeId,
  saved,
  onDone,
  onCancel,
}: {
  activeId: string;
  saved: Record<string, InpaintProviderSettings>;
  onDone: (choice: AIConnectionChoice) => void;
  onCancel: () => void;
}) {
  const [providerId, setProviderId] = useState(activeId === 'local-demo' ? 'openai-images' : activeId);
  const [drafts, setDrafts] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const settings = drafts[providerId] ?? {};
  const set = (key: string, value: string) => {
    setError(null);
    setDrafts((prev) => ({ ...prev, [providerId]: { ...prev[providerId], [key]: value } }));
  };
  const choose = (id: string) => {
    abortRef.current?.abort();
    setBusy(false);
    setError(null);
    setProviderId(id);
  };

  const check = async (signal: AbortSignal): Promise<ConnectionResult> => {
    if (providerId === 'openai-images') {
      if (!String(settings.apiKey ?? '').trim()) return { ok: false, message: 'API 키를 붙여넣어 주세요.' };
      return testOpenAIConnection(settings, signal);
    }
    if (providerId === 'sd-webui') return testSdConnection(settings, signal);
    // A custom server has no health check; the first run is the real test.
    if (providerId === 'custom-http' && !/^https?:\/\/.+/.test(String(settings.endpoint ?? ''))) {
      return { ok: false, message: '서버 주소를 http:// 또는 https:// 로 입력하세요.' };
    }
    return { ok: true, message: '' };
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = await check(controller.signal);
      if (controller.signal.aborted) return;
      if (result.ok) onDone({ providerId, settings });
      else setError(result.message);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  };

  const flags = launchFlags(window.location.origin);

  return (
    <form className="studio-modal" onSubmit={submit} noValidate>
      <h2>AI 연결</h2>
      <div className="ai-choices">
        {CHOICES.map((choice) => (
          <button
            key={choice.id}
            type="button"
            className="ai-choice"
            aria-pressed={providerId === choice.id}
            onClick={() => choose(choice.id)}
          >
            <strong>{choice.title}</strong>
            <span>{choice.note}</span>
          </button>
        ))}
      </div>

      {providerId === 'openai-images' && (
        <div className="stack-sm">
          <label className="field">
            <span>API 키</span>
            <input
              type="password"
              autoComplete="off"
              placeholder="sk-..."
              value={String(settings.apiKey ?? '')}
              onChange={(e) => set('apiKey', e.target.value)}
            />
          </label>
          <label className="field">
            <span>모델</span>
            <select
              value={OPENAI_MODELS.some((m) => m.value === settings.model) ? String(settings.model) : OPENAI_MODELS[0]!.value}
              onChange={(e) => set('model', e.target.value)}
            >
              {OPENAI_MODELS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <p className="hint-text">
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
              키 발급받기
            </a>{' '}
            · 키는 저장하지 않아 새로고침하면 다시 넣어야 합니다. 그림은 OpenAI로 전송되고 요금은 내 계정에 청구됩니다.
          </p>
        </div>
      )}

      {providerId === 'sd-webui' && (
        <div className="stack-sm">
          <p className="hint-text">1. WebUI를 아래 옵션을 붙여 실행하세요.</p>
          <div className="command-row">
            <code>{flags}</code>
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => void navigator.clipboard?.writeText(flags).then(() => setCopied(true))}
            >
              {copied ? '복사됨' : '복사'}
            </button>
          </div>
          <label className="field">
            <span>2. 서버 주소</span>
            <input
              type="url"
              value={String(settings.baseUrl ?? SD_DEFAULT_URL)}
              onChange={(e) => set('baseUrl', e.target.value)}
            />
          </label>
          <p className="hint-text">3. 브라우저가 로컬 네트워크 접근을 물으면 "허용"을 누르세요. Chrome을 권장합니다.</p>
        </div>
      )}

      {providerId === 'custom-http' && (
        <div className="stack-sm">
          <label className="field">
            <span>서버 주소</span>
            <input
              type="url"
              placeholder="https://example.com/api/inpaint"
              value={String(settings.endpoint ?? '')}
              onChange={(e) => set('endpoint', e.target.value)}
            />
          </label>
          <label className="field">
            <span>요청 형식</span>
            <select value={String(settings.format ?? 'multipart')} onChange={(e) => set('format', e.target.value)}>
              <option value="multipart">multipart/form-data</option>
              <option value="json">JSON (base64)</option>
            </select>
          </label>
          <label className="field">
            <span>Authorization 헤더 (선택)</span>
            <input
              type="password"
              autoComplete="off"
              value={String(settings.authHeader ?? '')}
              onChange={(e) => set('authHeader', e.target.value)}
            />
          </label>
        </div>
      )}

      {error && (
        <p className="status-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? '확인 중…' : providerId === 'openai-images' || providerId === 'sd-webui' ? '확인하고 연결' : '사용하기'}
        </button>
      </div>
    </form>
  );
}

export async function openAIConnectDialog(
  activeId: string,
  saved: Record<string, InpaintProviderSettings>,
): Promise<AIConnectionChoice | null> {
  try {
    const choice = await modal.open<AIConnectionChoice>(({ resolve, dismiss }) => (
      <ConnectForm activeId={activeId} saved={saved} onDone={resolve} onCancel={() => dismiss('close')} />
    ));
    return choice ?? null;
  } catch {
    return null;
  }
}
