import { ColorPicker } from '@blueheartsworkshop/color-picker-react';
import { useRef, useState } from 'react';
import { AgentPanel } from './AgentPanel';
import type { useStudioEngine } from '../studio/useStudioEngine';

type StudioEngine = ReturnType<typeof useStudioEngine>;

const AI_TABS = [
  { id: 'slot', label: 'AI 슬롯' },
  { id: 'agent', label: 'AI 에이전트' },
] as const;

interface InspectorPanelProps {
  engine: StudioEngine;
  onOpenProviderSettings: () => void;
}

export function InspectorPanel({ engine, onOpenProviderSettings }: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<(typeof AI_TABS)[number]['id']>('slot');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const providers = engine.registry.list();
  const activePlugin = engine.registry.getActive();

  return (
    <aside className="inspector" aria-label="속성 및 AI 패널">
      <div className="segmented inspector-tabs" role="tablist" aria-label="AI 도구">
        {AI_TABS.map(({ id, label }, index) => (
          <button
            key={id}
            ref={(button) => { tabRefs.current[index] = button; }}
            type="button"
            role="tab"
            id={`ai-${id}-tab`}
            aria-controls={`ai-${id}-panel`}
            aria-selected={activeTab === id}
            tabIndex={activeTab === id ? 0 : -1}
            className={activeTab === id ? 'active' : ''}
            onClick={() => setActiveTab(id)}
            onKeyDown={(event) => {
              let next: number;
              if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = AI_TABS.length - 1;
              else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = 1 - index;
              else return;
              event.preventDefault();
              setActiveTab(AI_TABS[next]!.id);
              tabRefs.current[next]?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'agent' ? <AgentPanel engine={engine} /> : (
        <section className="panel-section" role="tabpanel" id="ai-slot-panel" aria-labelledby="ai-slot-tab" inert={engine.agentStatus.busy}>
          <div className="section-header">
            <h3>AI 인페인팅 슬롯</h3>
            <button type="button" className="btn-ghost-sm" onClick={onOpenProviderSettings}>
              ⚙ 설정
            </button>
          </div>

          <label className="field">
            <span>프로바이더</span>
            <select value={engine.activeProviderId} onChange={(e) => engine.selectProvider(e.target.value)}>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {activePlugin && <p className="hint-text">{activePlugin.description}</p>}

          {activePlugin && activePlugin.fields.length > 0 && (
            <div className="stack-sm">
              {activePlugin.fields.map((field) => {
                const providerSettings = engine.providerSettingsMap[activePlugin.id] ?? {};
                const value = providerSettings[field.key] ?? field.defaultValue ?? '';
                if (field.type === 'select') {
                  return (
                    <label className="field" key={field.key}>
                      <span>{field.label}</span>
                      <select
                        value={String(value)}
                        disabled={engine.status.busy}
                        required={field.required}
                        onChange={(e) =>
                          engine.updateProviderSettings(activePlugin.id, {
                            [field.key]: e.target.value,
                          })
                        }
                      >
                        {field.options?.map(({ value: optValue, label }) => (
                          <option key={optValue} value={optValue}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                return (
                  <label className="field" key={field.key}>
                    <span>{field.label}</span>
                    <input
                      type={field.type}
                      value={value}
                      placeholder={field.placeholder}
                      disabled={engine.status.busy}
                      required={field.required}
                      autoComplete={field.type === 'password' ? 'off' : undefined}
                      onChange={(e) => {
                        const v = e.target.value;
                        engine.updateProviderSettings(activePlugin.id, {
                          [field.key]:
                            field.type === 'number'
                              ? v === ''
                                ? undefined
                                : e.target.valueAsNumber
                              : v,
                        });
                      }}
                    />
                  </label>
                );
              })}
            </div>
          )}

          {activePlugin?.id === 'custom-http' && (
            <div className="row-actions">
              <button
                type="button"
                className="btn-ghost-sm"
                disabled={engine.status.busy}
                onClick={() =>
                  engine.updateProviderSettings('custom-http', {
                    endpoint: 'http://127.0.0.1:5179/api/local-inpaint',
                    format: 'multipart',
                  })
                }
              >
                로컬 프록시 (:5179)
              </button>
              <button
                type="button"
                className="btn-ghost-sm"
                disabled={engine.status.busy}
                onClick={() =>
                  engine.updateProviderSettings('custom-http', {
                    endpoint: 'http://127.0.0.1:8080/inpaint',
                    format: 'multipart',
                  })
                }
              >
                로컬 서버 (:8080)
              </button>
            </div>
          )}

          <div className="segmented">
            <button
              type="button"
              className={engine.mode === 'inpaint' ? 'active' : ''}
              onClick={() => engine.setMode('inpaint')}
            >
              Inpaint
            </button>
            <button
              type="button"
              className={engine.mode === 'outpaint' ? 'active' : ''}
              onClick={() => engine.setMode('outpaint')}
            >
              Outpaint
            </button>
          </div>

          <div className="stack-sm">
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={engine.clipToMask}
                disabled={engine.status.busy}
                onChange={(e) => engine.setClipToMask(e.target.checked)}
              />
              마스크 영역만 합성 (원본 보존)
            </label>
            {engine.clipToMask && (
              <label className="field">
                <span>경계 페더: {engine.maskFeatherPx}px</span>
                <input
                  type="range"
                  min={0}
                  max={32}
                  step={1}
                  value={engine.maskFeatherPx}
                  disabled={engine.status.busy}
                  onChange={(e) => engine.setMaskFeatherPx(Number(e.target.value))}
                />
              </label>
            )}
          </div>

          {engine.mode === 'outpaint' && (
            <div className="grid-2">
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <label key={side} className="field-inline">
                  <span>{side}</span>
                  <input
                    type="number"
                    min={0}
                    max={512}
                    step={16}
                    value={engine.outpaintPadding[side]}
                    onChange={(e) =>
                      engine.setOutpaintPadding((prev) => ({
                        ...prev,
                        [side]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                </label>
              ))}
            </div>
          )}

          <label className="field">
            <span>프롬프트</span>
            <textarea
              rows={2}
              value={engine.prompt}
              onChange={(e) => engine.setPrompt(e.target.value)}
              placeholder="마스크 영역에 생성할 내용을 입력하세요"
            />
          </label>

          <div className="row-actions">
            {engine.status.busy ? (
              <button type="button" className="btn-danger full" onClick={engine.cancelInpaint}>
                실행 취소
              </button>
            ) : (
              <button type="button" className="btn-primary full" onClick={() => void engine.runInpaint()}>
                AI 실행
              </button>
            )}
          </div>
          {engine.status.error && <p className="status-error">{engine.status.error}</p>}
          {!engine.status.error && engine.status.message && <p className="status-ok">{engine.status.message}</p>}
        </section>
      )}

      {/* Active Tool Options */}
      <section className="panel-section">
        <div className="section-header">
          <h3>도구 설정</h3>
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={engine.maskVisible}
              onChange={(e) => engine.setMaskVisible(e.target.checked)}
            />
            마스크 표시
          </label>
        </div>

        {(engine.activeTool === 'brush' || engine.activeTool === 'eraser') && (
          <div className="stack-sm">
            <label className="field">
              <span>크기: {engine.brushSettings.radius}px</span>
              <input
                type="range"
                min={2}
                max={120}
                value={engine.brushSettings.radius}
                onChange={(e) =>
                  engine.setBrushSettings((prev) => ({ ...prev, radius: Number(e.target.value) }))
                }
              />
            </label>
            <label className="field">
              <span>경도: {Math.round(engine.brushSettings.hardness * 100)}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(engine.brushSettings.hardness * 100)}
                onChange={(e) =>
                  engine.setBrushSettings((prev) => ({ ...prev, hardness: Number(e.target.value) / 100 }))
                }
              />
            </label>
          </div>
        )}

        {engine.activeTool === 'magic-wand' && (
          <div className="stack-sm">
            <label className="field">
              <span>허용 오차: {engine.wandOptions.tolerance}</span>
              <input
                type="range"
                min={1}
                max={150}
                value={engine.wandOptions.tolerance}
                onChange={(e) =>
                  engine.setWandOptions((prev) => ({ ...prev, tolerance: Number(e.target.value) }))
                }
              />
            </label>
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={engine.wandOptions.contiguous}
                onChange={(e) =>
                  engine.setWandOptions((prev) => ({ ...prev, contiguous: e.target.checked }))
                }
              />
              연결된 영역만 선택
            </label>
          </div>
        )}

        {engine.activeTool === 'crop' && (
          <div className="row-actions">
            <button type="button" className="btn-secondary" disabled={engine.agentStatus.busy} onClick={() => engine.cropper.setRotation(engine.cropState.rotation - 90)}>
              ↺ -90°
            </button>
            <button type="button" className="btn-secondary" disabled={engine.agentStatus.busy} onClick={() => engine.cropper.setRotation(engine.cropState.rotation + 90)}>
              ↻ +90°
            </button>
            <button type="button" className="btn-secondary" disabled={engine.agentStatus.busy} onClick={() => engine.cropper.toggleFlipX()}>
              좌우 반전
            </button>
            <button type="button" className="btn-secondary" disabled={engine.agentStatus.busy} onClick={() => engine.cropper.reset()}>
              초기화
            </button>
          </div>
        )}

        <div className="row-actions">
          <button type="button" className="btn-secondary" onClick={() => engine.applyMaskMorphology('dilate')}>
            팽창
          </button>
          <button type="button" className="btn-secondary" onClick={() => engine.applyMaskMorphology('erode')}>
            침식
          </button>
          <button type="button" className="btn-secondary" onClick={() => engine.applyMaskMorphology('invert')}>
            반전
          </button>
          <button type="button" className="btn-secondary" onClick={() => engine.applyMaskMorphology('clear')}>
            비우기
          </button>
        </div>
      </section>

      {/* Color Picker (from @blueheartsworkshop/color-picker-react) */}
      <section className="panel-section">
        <h3>텍스트 색상</h3>
        <div className="color-picker-host">
          <ColorPicker value={engine.primaryColor} onChange={engine.setPrimaryColor} enableAlpha={false} />
        </div>
      </section>

      {/* Layers */}
      <section className="panel-section">
        <div className="section-header">
          <h3>레이어 ({engine.doc.layers.length})</h3>
          <button type="button" className="btn-ghost-sm" onClick={engine.addTextLayer}>
            + 텍스트
          </button>
        </div>
        <div className="layer-list">
          {[...engine.doc.layers].reverse().map((layer, revIdx) => {
            const actualIndex = engine.doc.layers.length - 1 - revIdx;
            return (
              <div key={layer.id} className="layer-item">
                <button
                  type="button"
                  className="btn-icon"
                  title={layer.visible ? '숨기기' : '표시'}
                  onClick={() => engine.toggleLayerVisibility(layer.id, !layer.visible)}
                >
                  {layer.visible ? '👁' : '·'}
                </button>
                <div className="layer-meta">
                  <span className="layer-name">{layer.name}</span>
                  <span className="layer-kind">{layer.kind}</span>
                </div>
                <div className="layer-actions">
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={actualIndex >= engine.doc.layers.length - 1}
                    onClick={() => engine.moveLayer(layer.id, actualIndex + 1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={actualIndex <= 0}
                    onClick={() => engine.moveLayer(layer.id, actualIndex - 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => engine.deleteLayer(layer.id)}
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
