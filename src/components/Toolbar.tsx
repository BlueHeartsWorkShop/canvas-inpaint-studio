import type { ReactNode } from 'react';
import type { StudioToolId } from '../studio/useStudioEngine';

interface ToolbarProps {
  activeTool: StudioToolId;
  onSelectTool: (tool: StudioToolId) => void;
  onAddText: () => void;
  onUploadImage: (file: File) => void;
}

const SVG_PROPS = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

const TOOLS: Array<{ id: StudioToolId; icon: ReactNode; label: string; key: string }> = [
  {
    id: 'select',
    label: '선택',
    key: 'V',
    icon: (
      <svg {...SVG_PROPS}>
        <path d="M5 3l14 9-6 1.5L9.5 20z" />
      </svg>
    ),
  },
  {
    id: 'pan',
    label: '팬 (Space)',
    key: 'H',
    icon: (
      <svg {...SVG_PROPS}>
        <path d="M18 11V6a2 2 0 0 0-4 0v4" />
        <path d="M14 10V4a2 2 0 0 0-4 0v6" />
        <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
        <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
      </svg>
    ),
  },
  {
    id: 'crop',
    label: '크롭',
    key: 'C',
    icon: (
      <svg {...SVG_PROPS}>
        <path d="M6 2v14a2 2 0 0 0 2 2h14" />
        <path d="M18 22V8a2 2 0 0 0-2-2H2" />
      </svg>
    ),
  },
  {
    id: 'magic-wand',
    label: '매직 완드',
    key: 'W',
    icon: (
      <svg {...SVG_PROPS}>
        <path d="M15 4V2" />
        <path d="M15 16v-2" />
        <path d="M8 9h2" />
        <path d="M20 9h2" />
        <path d="M17.8 11.8 19 13" />
        <path d="M15 9h.01" />
        <path d="M17.8 6.2 19 5" />
        <path d="m3 21 9-9" />
        <path d="M12.2 6.2 11 5" />
      </svg>
    ),
  },
  {
    id: 'brush',
    label: '브러시',
    key: 'B',
    icon: (
      <svg {...SVG_PROPS}>
        <path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08" />
        <path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z" />
      </svg>
    ),
  },
  {
    id: 'eraser',
    label: '지우개',
    key: 'E',
    icon: (
      <svg {...SVG_PROPS}>
        <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
        <path d="M22 21H7" />
        <path d="m5 11 9 9" />
      </svg>
    ),
  },
  {
    id: 'text',
    label: '텍스트',
    key: 'T',
    icon: (
      <svg {...SVG_PROPS}>
        <polyline points="4 7 4 4 20 4 20 7" />
        <line x1="9" y1="20" x2="15" y2="20" />
        <line x1="12" y1="4" x2="12" y2="20" />
      </svg>
    ),
  },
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
            aria-label={`${tool.label} (${tool.key})`}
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
        <button type="button" className="tool-btn" title="텍스트 레이어 추가" aria-label="텍스트 레이어 추가" onClick={onAddText}>
          <span className="tool-icon">
            <svg {...SVG_PROPS}>
              <path d="M5 5h10" />
              <path d="M10 5v14" />
              <path d="M17 11v6" />
              <path d="M14 14h6" />
            </svg>
          </span>
        </button>
        <label className="tool-btn" title="이미지 파일 열기" aria-label="이미지 파일 열기">
          <span className="tool-icon">
            <svg {...SVG_PROPS}>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </span>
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
