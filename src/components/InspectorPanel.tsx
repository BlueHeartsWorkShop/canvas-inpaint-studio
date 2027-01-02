import type { BlendMode } from '@blueheartsworkshop/canvas-layer-model';
import { useRef, useState } from 'react';
import { describeConnection } from './ai-connection';
import { AgentPanel } from './AgentPanel';
import { computeLayerDropIndex, type LayerDropPosition } from '../studio/layer-dnd';
import type { useStudioEngine } from '../studio/useStudioEngine';

type StudioEngine = ReturnType<typeof useStudioEngine>;

const AI_TABS = [
  { id: 'slot', label: 'AI 편집' },
  { id: 'agent', label: 'AI 에이전트' },
] as const;

const BLEND_MODES: Array<{ value: BlendMode; label: string }> = [
  { value: 'source-over', label: '보통' },
  { value: 'multiply', label: '곱하기' },
  { value: 'screen', label: '스크린' },
  { value: 'overlay', label: '오버레이' },
  { value: 'soft-light', label: '소프트 라이트' },
  { value: 'darken', label: '어둡게' },
  { value: 'lighten', label: '밝게' },
];

function getLayerBadge(layer: { id: string; kind: string }): { label: string; cls: string } {
  if (layer.id.startsWith('ai-')) return { label: 'AI', cls: 'layer-badge--ai' };
  if (layer.kind === 'mask') return { label: '마스크', cls: 'layer-badge--mask' };
  if (layer.kind === 'text') return { label: '글자', cls: 'layer-badge--txt' };
  return { label: '이미지', cls: 'layer-badge--img' };
}

interface InspectorPanelProps {
  engine: StudioEngine;
  onConnectAI: () => void;
}

export function InspectorPanel({ engine, onConnectAI }: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<(typeof AI_TABS)[number]['id']>('slot');
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [editingLayerName, setEditingLayerName] = useState('');
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [dragOverState, setDragOverState] = useState<{ id: string; position: LayerDropPosition } | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const nameComposingRef = useRef(false);
  const nameCancelledRef = useRef(false);
  const LAYER_DND_MIME = 'application/x-studio-layer-id';
  const selectedLayer = engine.doc.layers.find((l) => l.id === engine.selectedLayerId) ?? null;
  const selectedIndex = selectedLayer ? engine.doc.layers.indexOf(selectedLayer) : -1;
  const connection = describeConnection(engine.activeProviderId, engine.providerSettingsMap[engine.activeProviderId] ?? {});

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
          <div className="ai-connection">
            <span className={`ai-dot ${connection.tone}`} />
            <span className="ai-connection-label">{connection.label}</span>
            <button type="button" className="btn-secondary btn-xs" disabled={engine.status.busy} onClick={onConnectAI}>
              {connection.action}
            </button>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={engine.mode === 'inpaint' ? 'active' : ''}
              onClick={() => engine.setMode('inpaint')}
            >
              영역 바꾸기
            </button>
            <button
              type="button"
              className={engine.mode === 'outpaint' ? 'active' : ''}
              onClick={() => engine.setMode('outpaint')}
            >
              바깥 넓히기
            </button>
          </div>

          {engine.mode === 'outpaint' && (
            <div className="grid-2">
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <label key={side} className="field-inline">
                  <span>{{ top: '위', right: '오른쪽', bottom: '아래', left: '왼쪽' }[side]}</span>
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
            <span>{engine.mode === 'outpaint' ? '넓힌 곳에 무엇을 그릴까요?' : '칠한 곳을 무엇으로 바꿀까요?'}</span>
            <textarea
              rows={2}
              value={engine.prompt}
              onChange={(e) => engine.setPrompt(e.target.value)}
              placeholder="예: 산 위로 빛나는 오로라 하늘"
            />
          </label>

          <div className="row-actions">
            {engine.status.busy ? (
              <button type="button" className="btn-danger full" onClick={engine.cancelInpaint}>
                중지
              </button>
            ) : (
              <button type="button" className="btn-primary full" onClick={() => void engine.runInpaint()}>
                {engine.mode === 'outpaint' ? 'AI로 넓히기' : 'AI로 채우기'}
              </button>
            )}
          </div>
          {engine.status.error && <p className="status-error">{engine.status.error}</p>}
          {!engine.status.error && engine.status.message && <p className="status-ok">{engine.status.message}</p>}

          <details className="advanced">
            <summary>고급 설정</summary>
          <div className="stack-sm">
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={engine.clipToMask}
                disabled={engine.status.busy}
                onChange={(e) => engine.setClipToMask(e.target.checked)}
              />
              칠한 영역만 바꾸기
            </label>
            {engine.clipToMask && (
              <label className="field">
                <span>경계 부드럽게: {engine.maskFeatherPx}px</span>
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

          </details>

        </section>
      )}

      {/* Layers */}
      <section className="panel-section">
        <div className="section-header">
          <h3>레이어 ({engine.doc.layers.length})</h3>
          <button type="button" className="btn-ghost-sm" onClick={() => engine.addTextLayer()}>
            + 텍스트
          </button>
        </div>

        {selectedLayer && (
          <div className="layer-props">
            <div className="row-actions">
              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={engine.agentStatus.busy || selectedLayer.kind === 'mask'}
                onClick={() => engine.duplicateLayerById(selectedLayer.id)}
              >
                복제
              </button>
              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={engine.agentStatus.busy || selectedIndex >= engine.doc.layers.length - 1}
                onClick={() => engine.moveLayer(selectedLayer.id, selectedIndex + 1)}
              >
                위로
              </button>
              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={engine.agentStatus.busy || selectedIndex <= 0}
                onClick={() => engine.moveLayer(selectedLayer.id, selectedIndex - 1)}
              >
                아래로
              </button>
              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={engine.agentStatus.busy || selectedLayer.kind === 'mask' || selectedLayer.locked}
                onClick={() => engine.deleteLayer(selectedLayer.id)}
              >
                삭제
              </button>
            </div>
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
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
