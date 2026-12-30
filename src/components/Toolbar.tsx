import type { StudioToolId } from '../studio/useStudioEngine';

interface ToolbarProps {
  activeTool: StudioToolId;
  onSelectTool: (tool: StudioToolId) => void;
  onAddText: () => void;
  onUploadImage: (file: File) => void;
}

const TOOLS: Array<{ id: StudioToolId; icon: string; label: string; key: string }> = [
  { id: 'select', icon: '↖', label: '선택', key: 'V' },
  { id: 'pan', icon: '✋', label: '팬 (Space)', key: 'H' },
  { id: 'crop', icon: '⬚', label: '크롭', key: 'C' },
  { id: 'magic-wand', icon: '✦', label: '매직 완드', key: 'W' },
  { id: 'brush', icon: '●', label: '브러시', key: 'B' },
  { id: 'eraser', icon: '◌', label: '지우개', key: 'E' },
  { id: 'text', icon: 'T', label: '텍스트', key: 'T' },
];

export function Toolbar({ activeTool, onSelectTool, onAddText, onUploadImage }: ToolbarProps) {
  return (
    <aside className="toolbar" aria-label="도구 모음">
      <div className="toolbar-group">
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            className={`tool-btn ${activeTool === tool.id ? 'active' : ''}`}
            title={`${tool.label} (${tool.key})`}
            aria-pressed={activeTool === tool.id}
            onClick={() => onSelectTool(tool.id)}
          >
            <span className="tool-icon">{tool.icon}</span>
            <span className="tool-key">{tool.key}</span>
          </button>
        ))}
      </div>

      <div className="toolbar-divider" />

      <div className="toolbar-group">
        <button type="button" className="tool-btn" title="텍스트 레이어 추가" onClick={onAddText}>
          <span className="tool-icon">+T</span>
        </button>
        <label className="tool-btn" title="이미지 파일 열기">
          <span className="tool-icon">↑</span>
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadImage(file);
              e.target.value = '';
            }}
          />
        </label>
      </div>
    </aside>
  );
}
