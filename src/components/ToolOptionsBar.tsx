import type { TextLayer } from '@blueheartsworkshop/canvas-layer-model';
import { ColorPickerPopover } from '@blueheartsworkshop/color-picker-react';
import type { useStudioEngine } from '../studio/useStudioEngine';

type StudioEngine = ReturnType<typeof useStudioEngine>;

const CROP_RATIOS: Array<{ label: string; value: number | null }> = [
  { label: '자유', value: null },
  { label: '1:1', value: 1 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
  { label: '4:3', value: 4 / 3 },
];

interface SliderProps {
  label: string;
  display: string;
  min: number;
  max: number;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

function Slider({ label, display, min, max, value, disabled, onChange }: SliderProps) {
  return (
    <label className="opt-slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output>{display}</output>
    </label>
  );
}

function MaskActions({ engine }: { engine: StudioEngine }) {
  return (
    <>
      <span className="opt-sep" />
      {(
        [
          ['dilate', '넓히기'],
          ['erode', '좁히기'],
          ['invert', '반전'],
          ['clear', '모두 지우기'],
        ] as const
      ).map(([op, label]) => (
        <button key={op} type="button" className="btn-secondary btn-xs" onClick={() => engine.applyMaskMorphology(op)}>
          {label}
        </button>
      ))}
      <label className="toggle-label">
        <input type="checkbox" checked={engine.maskVisible} onChange={(e) => engine.setMaskVisible(e.target.checked)} />
        칠한 영역 표시
      </label>
    </>
  );
}

function TextOptions({ engine, layer }: { engine: StudioEngine; layer: TextLayer }) {
  const data = layer.textData;
  const bold = data.fontStyle.includes('bold');
  return (
    <>
      <Slider
        label="글자 크기"
        display={`${data.fontSize}px`}
        min={12}
        max={96}
        value={data.fontSize}
        disabled={layer.locked}
        onChange={(fontSize) => engine.updateTextStyle(layer.id, { fontSize })}
      />
      <button
        type="button"
        className={`btn-secondary btn-xs ${bold ? 'active' : ''}`}
        disabled={layer.locked}
        onClick={() => engine.updateTextStyle(layer.id, { fontStyle: bold ? 'normal' : 'bold' })}
      >
        굵게
      </button>
      {(
        [
          ['left', '왼쪽'],
          ['center', '가운데'],
          ['right', '오른쪽'],
        ] as const
      ).map(([align, label]) => (
        <button
          key={align}
          type="button"
          className={`btn-secondary btn-xs ${data.align === align ? 'active' : ''}`}
          disabled={layer.locked}
          onClick={() => engine.updateTextStyle(layer.id, { align })}
        >
          {label}
        </button>
      ))}
      <ColorPickerPopover
        value={data.fill}
        locale="ko"
        enableAlpha={false}
        disabled={layer.locked}
        triggerLabel="글자 색"
        onChange={engine.setPrimaryColor}
        onChangeEnd={(color) => engine.updateTextStyle(layer.id, { fill: color })}
      />
    </>
  );
}

/** Options for the active tool only, above the canvas. */
export function ToolOptionsBar({ engine }: { engine: StudioEngine }) {
  const tool = engine.activeTool;
  const selected = engine.doc.layers.find((l) => l.id === engine.selectedLayerId);
  const textLayer = selected?.kind === 'text' && (tool === 'text' || tool === 'select') ? selected : null;
  const brush = engine.brushSettings;
  const cropDisabled = engine.agentStatus.busy;

  let content;
  if (textLayer) {
    content = <TextOptions engine={engine} layer={textLayer} />;
  } else if (tool === 'brush' || tool === 'eraser') {
    content = (
      <>
        <Slider
          label="크기"
          display={`${brush.radius}px`}
          min={2}
          max={120}
          value={brush.radius}
          onChange={(radius) => engine.setBrushSettings((prev) => ({ ...prev, radius }))}
        />
        <Slider
          label="부드러움"
          display={`${Math.round((1 - brush.hardness) * 100)}%`}
          min={0}
          max={100}
          value={Math.round((1 - brush.hardness) * 100)}
          onChange={(v) => engine.setBrushSettings((prev) => ({ ...prev, hardness: 1 - v / 100 }))}
        />
        <Slider
          label="진하기"
          display={`${Math.round(brush.opacity * 100)}%`}
          min={5}
          max={100}
          value={Math.round(brush.opacity * 100)}
          onChange={(v) => engine.setBrushSettings((prev) => ({ ...prev, opacity: v / 100 }))}
        />
        <MaskActions engine={engine} />
      </>
    );
  } else if (tool === 'magic-wand') {
    content = (
      <>
        <span className="opt-hint">비슷한 색을 클릭해 고릅니다</span>
        <Slider
          label="색 범위"
          display={String(engine.wandOptions.tolerance)}
          min={1}
          max={150}
          value={engine.wandOptions.tolerance}
          onChange={(tolerance) => engine.setWandOptions((prev) => ({ ...prev, tolerance }))}
        />
        {(
          [
            ['replace', '새로'],
            ['add', '추가'],
            ['subtract', '빼기'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn-secondary btn-xs ${engine.wandOptions.combineOp === id ? 'active' : ''}`}
            onClick={() => engine.setWandOptions((prev) => ({ ...prev, combineOp: id }))}
          >
            {label}
          </button>
        ))}
        <label className="toggle-label">
          <input
            type="checkbox"
            checked={engine.wandOptions.contiguous}
            onChange={(e) => engine.setWandOptions((prev) => ({ ...prev, contiguous: e.target.checked }))}
          />
          이어진 영역만
        </label>
        <MaskActions engine={engine} />
      </>
    );
  } else if (tool === 'crop') {
    content = (
      <>
        {CROP_RATIOS.map((ratio) => {
          const active =
            ratio.value === null
              ? engine.cropState.aspectRatio === null
              : engine.cropState.aspectRatio !== null && Math.abs(engine.cropState.aspectRatio - ratio.value) < 0.01;
          return (
            <button
              key={ratio.label}
              type="button"
              className={`btn-secondary btn-xs ${active ? 'active' : ''}`}
              disabled={cropDisabled}
              onClick={() => engine.cropper.setAspectRatio(ratio.value)}
            >
              {ratio.label}
            </button>
          );
        })}
        <span className="opt-sep" />
        {(
          [
            ['↺ 90°', () => engine.cropper.setRotation(engine.cropState.rotation - 90)],
            ['↻ 90°', () => engine.cropper.setRotation(engine.cropState.rotation + 90)],
            ['좌우 뒤집기', () => engine.cropper.toggleFlipX()],
            ['상하 뒤집기', () => engine.cropper.toggleFlipY()],
            ['초기화', () => engine.cropper.reset()],
          ] as const
        ).map(([label, run]) => (
          <button key={label} type="button" className="btn-secondary btn-xs" disabled={cropDisabled} onClick={run}>
            {label}
          </button>
        ))}
        <button type="button" className="btn-primary btn-xs" onClick={() => engine.setTool('select')}>
          완료
        </button>
        <span className="opt-hint">내보낼 때 밝은 영역만 저장됩니다</span>
      </>
    );
  } else {
    content = (
      <span className="opt-hint">
        {tool === 'text'
          ? '캔버스를 클릭해 글자를 추가하세요. 더블클릭하면 고칠 수 있습니다.'
          : tool === 'pan'
            ? '끌어서 화면을 옮깁니다. 휠로 확대·축소합니다.'
            : '글자를 끌어 옮기거나, 더블클릭해 고칩니다.'}
      </span>
    );
  }

  return (
    <div className="tool-options" role="toolbar" aria-label="도구 설정">
      {content}
    </div>
  );
}
