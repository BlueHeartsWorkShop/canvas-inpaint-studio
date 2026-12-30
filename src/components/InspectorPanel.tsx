import type { BlendMode, TextLayer } from '@blueheartsworkshop/canvas-layer-model';
import { ColorPicker } from '@blueheartsworkshop/color-picker-react';
import { useRef, useState } from 'react';
import { AgentPanel } from './AgentPanel';
import { computeLayerDropIndex, type LayerDropPosition } from '../studio/layer-dnd';
import type { useStudioEngine } from '../studio/useStudioEngine';

type StudioEngine = ReturnType<typeof useStudioEngine>;

const AI_TABS = [
  { id: 'slot', label: 'AI 슬롯' },
  { id: 'agent', label: 'AI 에이전트' },
] as const;

const BLEND_MODES: Array<{ value: BlendMode; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
];

const CROP_RATIOS: Array<{ label: string; value: number | null }> = [
  { label: '자유', value: null },
  { label: '1:1', value: 1 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
  { label: '4:3', value: 4 / 3 },
];

function getLayerBadge(layer: { id: string; kind: string }): { label: string; cls: string } {
  if (layer.id.startsWith('ai-')) return { label: 'AI', cls: 'layer-badge--ai' };
  if (layer.kind === 'mask') return { label: 'MASK', cls: 'layer-badge--mask' };
  if (layer.kind === 'text') return { label: 'TXT', cls: 'layer-badge--txt' };
  return { label: 'IMG', cls: 'layer-badge--img' };
}

interface InspectorPanelProps {
  engine: StudioEngine;
  onOpenProviderSettings: () => void;
}

export function InspectorPanel({ engine, onOpenProviderSettings }: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<(typeof AI_TABS)[number]['id']>('slot');
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [editingLayerName, setEditingLayerName] = useState('');
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [dragOverState, setDragOverState] = useState<{ id: string; position: LayerDropPosition } | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const nameComposingRef = useRef(false);
  const nameCancelledRef = useRef(false);
  const LAYER_DND_MIME = 'application/x-studio-layer-id';
  const providers = engine.registry.list();
  const activePlugin = engine.registry.getActive();
  const selectedLayer = engine.doc.layers.find((l) => l.id === engine.selectedLayerId) ?? null;
  const selectedTextLayer: TextLayer | null = selectedLayer?.kind === 'text' ? selectedLayer : null;

  const commitLayerRename = (layerId: string) => {
    nameComposingRef.current = false;
    if (nameCancelledRef.current) {
      nameCancelledRef.current = false;
      setEditingLayerId(null);
      return;
    }
    const trimmed = editingLayerName.trim();
    if (trimmed) {
      engine.renameLayer(layerId, trimmed);
    }
    setEditingLayerId(null);
  };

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
            <label className="field">
              <span>불투명도: {Math.round(engine.brushSettings.opacity * 100)}%</span>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(engine.brushSettings.opacity * 100)}
                onChange={(e) =>
                  engine.setBrushSettings((prev) => ({ ...prev, opacity: Number(e.target.value) / 100 }))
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
            <div className="segmented segmented-3">
              {([
                { id: 'replace', label: '교체' },
                { id: 'add', label: '추가' },
                { id: 'subtract', label: '빼기' },
              ] as const).map((op) => (
                <button
                  key={op.id}
                  type="button"
                  className={engine.wandOptions.combineOp === op.id ? 'active' : ''}
                  onClick={() => engine.setWandOptions((prev) => ({ ...prev, combineOp: op.id }))}
                >
                  {op.label}
                </button>
              ))}
            </div>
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
          <div className="stack-sm">
            <div className="row-actions">
              {CROP_RATIOS.map((ratio) => {
                const isActive =
                  ratio.value === null
                    ? engine.cropState.aspectRatio === null
                    : engine.cropState.aspectRatio !== null &&
                      Math.abs(engine.cropState.aspectRatio - ratio.value) < 0.01;
                return (
                  <button
                    key={ratio.label}
                    type="button"
                    className={`btn-secondary btn-xs ${isActive ? 'active' : ''}`}
                    disabled={engine.agentStatus.busy}
                    onClick={() => engine.cropper.setAspectRatio(ratio.value)}
                  >
                    {ratio.label}
                  </button>
                );
              })}
            </div>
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
              <button type="button" className="btn-secondary" disabled={engine.agentStatus.busy} onClick={() => engine.cropper.toggleFlipY()}>
                상하 반전
              </button>
              <button type="button" className="btn-secondary" disabled={engine.agentStatus.busy} onClick={() => engine.cropper.reset()}>
                초기화
              </button>
            </div>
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

      {/* Text Style & Color Picker (from @blueheartsworkshop/color-picker-react) */}
      <section className="panel-section">
        <h3>텍스트 스타일 & 색상</h3>
        {selectedTextLayer && (
          <div className="stack-sm">
            <label className="field">
              <span>글자 크기: {selectedTextLayer.textData.fontSize}px</span>
              <input
                type="range"
                min={12}
                max={96}
                value={selectedTextLayer.textData.fontSize}
                disabled={selectedTextLayer.locked}
                onChange={(e) =>
                  engine.updateTextStyle(selectedTextLayer.id, { fontSize: Number(e.target.value) })
                }
              />
            </label>
            <div className="row-actions">
              <button
                type="button"
                className={`btn-secondary btn-xs ${selectedTextLayer.textData.fontStyle.includes('bold') ? 'active' : ''}`}
                disabled={selectedTextLayer.locked}
                onClick={() =>
                  engine.updateTextStyle(selectedTextLayer.id, {
                    fontStyle: selectedTextLayer.textData.fontStyle.includes('bold') ? 'normal' : 'bold',
                  })
                }
              >
                B 굵게
              </button>
              {(['left', 'center', 'right'] as const).map((align) => (
                <button
                  key={align}
                  type="button"
                  className={`btn-secondary btn-xs ${selectedTextLayer.textData.align === align ? 'active' : ''}`}
                  disabled={selectedTextLayer.locked}
                  onClick={() => engine.updateTextStyle(selectedTextLayer.id, { align })}
                >
                  {align === 'left' ? '좌' : align === 'center' ? '중' : '우'}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="color-picker-host">
          <ColorPicker
            value={engine.primaryColor}
            onChange={(color) => {
              engine.setPrimaryColor(color);
              if (selectedTextLayer && !selectedTextLayer.locked) {
                engine.updateTextStyle(selectedTextLayer.id, { fill: color });
              }
            }}
            enableAlpha={false}
          />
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

        {selectedLayer && (
          <div className="layer-props">
            <label className="field">
              <span>불투명도: {Math.round(selectedLayer.opacity * 100)}%</span>
              <input
                type="range"
                min={0}
                max={100}
                disabled={engine.agentStatus.busy || selectedLayer.locked}
                value={Math.round(selectedLayer.opacity * 100)}
                onChange={(e) => engine.changeLayerOpacity(selectedLayer.id, Number(e.target.value) / 100)}
              />
            </label>
            {selectedLayer.kind !== 'mask' && (
              <label className="field">
                <span>블렌드 모드</span>
                <select
                  value={selectedLayer.blendMode}
                  disabled={engine.agentStatus.busy || selectedLayer.locked}
                  onChange={(e) => engine.changeLayerBlendMode(selectedLayer.id, e.target.value as BlendMode)}
                >
                  {BLEND_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        <div className="layer-list">
          {[...engine.doc.layers].reverse().map((layer, revIdx) => {
            const actualIndex = engine.doc.layers.length - 1 - revIdx;
            const badge = getLayerBadge(layer);
            const isSelected = engine.selectedLayerId === layer.id;
            const isEditing = editingLayerId === layer.id;
            const isDragging = draggingLayerId === layer.id;
            const dropPos =
              dragOverState && dragOverState.id === layer.id && draggingLayerId !== layer.id
                ? dragOverState.position
                : null;
            return (
              <div
                key={layer.id}
                className={[
                  'layer-item',
                  isSelected ? 'selected' : '',
                  isDragging ? 'dragging' : '',
                  dropPos === 'above' ? 'drag-over-above' : '',
                  dropPos === 'below' ? 'drag-over-below' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                draggable={!engine.agentStatus.busy && !isEditing}
                onDragStart={(e) => {
                  if (engine.agentStatus.busy || isEditing) {
                    e.preventDefault();
                    return;
                  }
                  setDraggingLayerId(layer.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(LAYER_DND_MIME, layer.id);
                }}
                onDragOver={(e) => {
                  if (!draggingLayerId || draggingLayerId === layer.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position: LayerDropPosition =
                    e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
                  if (dragOverState?.id !== layer.id || dragOverState.position !== position) {
                    setDragOverState({ id: layer.id, position });
                  }
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  if (dragOverState?.id === layer.id) {
                    setDragOverState(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceId = draggingLayerId || e.dataTransfer.getData(LAYER_DND_MIME);
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position: LayerDropPosition =
                    e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
                  setDraggingLayerId(null);
                  setDragOverState(null);
                  if (!sourceId || sourceId === layer.id) return;
                  const fromIndex = engine.doc.layers.findIndex((l) => l.id === sourceId);
                  if (fromIndex < 0) return;
                  const toIndex = computeLayerDropIndex(
                    fromIndex,
                    actualIndex,
                    position,
                    engine.doc.layers.length,
                  );
                  if (toIndex !== fromIndex) {
                    engine.moveLayer(sourceId, toIndex);
                  }
                }}
                onDragEnd={() => {
                  setDraggingLayerId(null);
                  setDragOverState(null);
                }}
                onClick={() => engine.setSelectedLayerId(layer.id)}
              >
                <span className="layer-drag-handle" title="드래그하여 순서 변경" aria-hidden="true">
                  ⋮⋮
                </span>
                <button
                  type="button"
                  className="btn-icon"
                  title={layer.visible ? '숨기기' : '표시'}
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.toggleLayerVisibility(layer.id, !layer.visible);
                  }}
                >
                  {layer.visible ? '👁' : '·'}
                </button>
                <div className="layer-meta">
                  {isEditing ? (
                    <input
                      type="text"
                      className="layer-name-input"
                      value={editingLayerName}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingLayerName(e.target.value)}
                      onCompositionStart={() => {
                        nameComposingRef.current = true;
                      }}
                      onCompositionEnd={() => {
                        nameComposingRef.current = false;
                      }}
                      onBlur={() => commitLayerRename(layer.id)}
                      onKeyDown={(e) => {
                        if (nameComposingRef.current || e.nativeEvent.isComposing) return;
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitLayerRename(layer.id);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          nameCancelledRef.current = true;
                          setEditingLayerId(null);
                        }
                      }}
                    />
                  ) : (
                    <span
                      className="layer-name"
                      title="더블클릭하여 이름 변경"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (engine.agentStatus.busy || layer.locked) return;
                        nameCancelledRef.current = false;
                        nameComposingRef.current = false;
                        setEditingLayerId(layer.id);
                        setEditingLayerName(layer.name);
                      }}
                    >
                      {layer.name}
                    </span>
                  )}
                  <span className={`layer-badge ${badge.cls}`}>{badge.label}</span>
                </div>
                <div className="layer-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className={`btn-icon ${layer.locked ? 'is-locked' : ''}`}
                    title={layer.locked ? '잠금 해제' : '잠금'}
                    disabled={engine.agentStatus.busy}
                    onClick={() => engine.toggleLayerLock(layer.id, !layer.locked)}
                  >
                    {layer.locked ? '🔒' : '🔓'}
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="복제"
                    disabled={engine.agentStatus.busy}
                    onClick={() => engine.duplicateLayerById(layer.id)}
                  >
                    ⧉
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="위로"
                    disabled={engine.agentStatus.busy || actualIndex >= engine.doc.layers.length - 1}
                    onClick={() => engine.moveLayer(layer.id, actualIndex + 1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="아래로"
                    disabled={engine.agentStatus.busy || actualIndex <= 0}
                    onClick={() => engine.moveLayer(layer.id, actualIndex - 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="삭제"
                    disabled={engine.agentStatus.busy || layer.locked}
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
