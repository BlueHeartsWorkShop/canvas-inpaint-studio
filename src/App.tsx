import { defaultModalStore, ModalProvider, ModalRoot } from '@blueheartsworkshop/react-promise-modal';
import { InspectorPanel } from './components/InspectorPanel';
import { openExportModal, openProviderSettingsModal } from './components/modals';
import { StudioCanvas } from './components/StudioCanvas';
import { Toolbar } from './components/Toolbar';
import { useStudioEngine } from './studio/useStudioEngine';

function StudioShell() {
  const engine = useStudioEngine();

  const handleOpenSettings = async () => {
    const plugin = engine.registry.getActive();
    if (!plugin) return;
    const current = engine.providerSettingsMap[plugin.id] ?? {};
    const updated = await openProviderSettingsModal(plugin, current);
    if (updated) {
      engine.updateProviderSettings(plugin.id, updated);
    }
  };

  const handleOpenExport = () => {
    void openExportModal({
      exportFinal: engine.exportFinalImage,
      exportPair: engine.exportInpaintPair,
    });
  };

  return (
    <div className="studio-app">
      <header className="studio-header">
        <div className="brand">
          <span className="brand-dot" />
          <h1>Canvas Inpaint Studio</h1>
          <span className="badge">Pure Canvas 2D</span>
        </div>

        <div className="header-actions">
          <button type="button" className="btn-secondary" disabled={!engine.canUndo} onClick={engine.undo}>
            ↶ Undo
          </button>
          <button type="button" className="btn-secondary" disabled={!engine.canRedo} onClick={engine.redo}>
            ↷ Redo
          </button>
          <button type="button" className="btn-primary" onClick={handleOpenExport}>
            Export
          </button>
        </div>
      </header>

      <main className="studio-workspace">
        <Toolbar
          activeTool={engine.activeTool}
          onSelectTool={engine.setTool}
          onAddText={engine.addTextLayer}
          onUploadImage={(file) => void engine.loadImageFile(file)}
        />
        <StudioCanvas engine={engine} />
        <InspectorPanel engine={engine} onOpenProviderSettings={() => void handleOpenSettings()} />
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
