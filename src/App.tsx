import { defaultModalStore, ModalProvider, ModalRoot } from '@blueheartsworkshop/react-promise-modal';
import { openAIConnectDialog } from './components/AIConnectDialog';
import { InspectorPanel } from './components/InspectorPanel';
import { openExportModal, openShortcutsModal, openStackModal } from './components/modals';
import { StudioCanvas } from './components/StudioCanvas';
import { Toolbar } from './components/Toolbar';
import { ToolOptionsBar } from './components/ToolOptionsBar';
import { useEffect } from 'react';
import { useStudioEngine } from './studio/useStudioEngine';

function StudioShell() {
  const engine = useStudioEngine();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== '?' || el?.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      void openShortcutsModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleConnectAI = async () => {
    const choice = await openAIConnectDialog(engine.activeProviderId, engine.providerSettingsMap);
    if (choice) engine.connectProvider(choice.providerId, choice.settings);
  };

  const handleOpenExport = () => {
    void openExportModal({
      docName: engine.doc.name,
      width: engine.doc.width,
      height: engine.doc.height,
      layerCount: engine.doc.layers.length,
      hasAiLayer: engine.hasAiLayer,
      exportFinal: engine.exportFinalImage,
      exportPair: engine.exportInpaintPair,
      exportComparison: engine.exportComparisonImage,
      exportProject: engine.exportProjectJson,
      importProject: engine.importProjectFile,
    });
  };

  return (
    <div className="studio-app">
      <header className="studio-header">
        <div className="brand">
          <span className="brand-dot" />
          <h1>Canvas Inpaint Studio</h1>
          <span className="badge hide-narrow">Pure Canvas 2D</span>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn-ghost-pill hide-narrow"
            title="사용한 오픈소스 패키지 10개 보기"
            onClick={() => void openStackModal()}
          >
            사용한 오픈소스
          </button>
          <label className="btn-secondary file-btn">
            이미지 열기
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                // The failure is shown in the guide bar.
                if (file) void engine.loadImageFile(file).catch(() => {});
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            className="btn-secondary hide-narrow"
            title="키보드 단축키 (?)"
            aria-label="키보드 단축키"
            onClick={() => void openShortcutsModal()}
          >
            ?
          </button>
          <button
            type="button"
            className="btn-secondary"
            title="실행 취소 (Cmd/Ctrl+Z)"
            aria-label="실행 취소"
            disabled={!engine.canUndo}
            onClick={engine.undo}
          >
            ↶<span className="hide-narrow"> 실행 취소</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            title="다시 실행 (Cmd/Ctrl+Shift+Z)"
            aria-label="다시 실행"
            disabled={!engine.canRedo}
            onClick={engine.redo}
          >
            ↷<span className="hide-narrow"> 다시 실행</span>
          </button>
          <button type="button" className="btn-primary" onClick={handleOpenExport}>
            내보내기
          </button>
        </div>
      </header>

      <main className="studio-workspace">
        <Toolbar activeTool={engine.activeTool} onSelectTool={engine.setTool} />
        <div className="studio-center">
          <ToolOptionsBar engine={engine} />
          <StudioCanvas engine={engine} onOpenShortcuts={() => void openShortcutsModal()} onExport={handleOpenExport} onConnectAI={() => void handleConnectAI()} />
        </div>
        <InspectorPanel engine={engine} onConnectAI={() => void handleConnectAI()} />
      </main>
    </div>
  );
}

export function App() {
  return (
    <ModalProvider store={defaultModalStore}>
      <StudioShell />
      <ModalRoot />
    </ModalProvider>
  );
}
