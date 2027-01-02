import { InpaintPluginRegistry } from '../plugin';
import { customHttpProvider } from './custom-http-provider';
import { localDemoProvider } from './local-demo-provider';
import { openAIImagesProvider } from './openai-provider';
import { sdWebUiProvider } from './sd-webui-provider';

export function createDefaultPluginRegistry(): InpaintPluginRegistry {
  const registry = new InpaintPluginRegistry();
  registry.register(localDemoProvider);
  registry.register(openAIImagesProvider);
  registry.register(sdWebUiProvider);
  registry.register(customHttpProvider);
  registry.setActiveId(localDemoProvider.id);
  return registry;
}

export { customHttpProvider, localDemoProvider, openAIImagesProvider, sdWebUiProvider };
