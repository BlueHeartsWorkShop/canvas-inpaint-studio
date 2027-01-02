export type InpaintProviderFieldType = 'text' | 'password' | 'url' | 'select' | 'number';

export interface InpaintProviderFieldOption {
  label: string;
  value: string;
}

export interface InpaintProviderField {
  key: string;
  label: string;
  type: InpaintProviderFieldType;
  placeholder?: string;
  description?: string;
  required?: boolean;
  defaultValue?: string | number;
  options?: InpaintProviderFieldOption[];
}

export type InpaintProviderSettings = Record<string, string | number | undefined>;

export interface InpaintRequest {
  imageBlob: Blob;
  maskBlob: Blob;
  width: number;
  height: number;
  prompt: string;
  negativePrompt?: string;
  strength?: number;
  mode: 'inpaint' | 'outpaint';
  signal?: AbortSignal;
  settings: InpaintProviderSettings;
}

export interface InpaintResponse {
  imageBlob: Blob;
  width?: number;
  height?: number;
  revisedPrompt?: string;
  metadata?: Record<string, unknown>;
}

export interface InpaintProviderPlugin {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly fields: readonly InpaintProviderField[];
  validateSettings(settings: InpaintProviderSettings): string | null;
  execute(request: InpaintRequest): Promise<InpaintResponse>;
}

export type RegistryListener = () => void;

export class InpaintPluginRegistry {
  private readonly plugins = new Map<string, InpaintProviderPlugin>();
  private readonly listeners = new Set<RegistryListener>();
  private activeId: string | null = null;

  register(plugin: InpaintProviderPlugin): void {
    this.plugins.set(plugin.id, plugin);
    if (this.activeId === null) {
      this.activeId = plugin.id;
    }
    this.notify();
  }

  unregister(id: string): boolean {
    const removed = this.plugins.delete(id);
    if (!removed) return false;
    if (this.activeId === id) {
      const next = this.plugins.keys().next();
      this.activeId = next.done ? null : next.value;
    }
    this.notify();
    return true;
  }

  get(id: string): InpaintProviderPlugin | undefined {
    return this.plugins.get(id);
  }

  list(): InpaintProviderPlugin[] {
    return Array.from(this.plugins.values());
  }

  getActiveId(): string | null {
    return this.activeId;
  }

  setActiveId(id: string): void {
    if (!this.plugins.has(id)) {
      throw new Error(`AI provider plugin "${id}" is not registered`);
    }
    if (this.activeId === id) return;
    this.activeId = id;
    this.notify();
  }

  getActive(): InpaintProviderPlugin | undefined {
    return this.activeId ? this.plugins.get(this.activeId) : undefined;
  }

  getDefaultSettings(plugin: InpaintProviderPlugin): InpaintProviderSettings {
    const settings: InpaintProviderSettings = {};
    for (const field of plugin.fields) {
      if (field.defaultValue !== undefined) {
        settings[field.key] = field.defaultValue;
      }
    }
    return settings;
  }

  subscribe = (listener: RegistryListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

export async function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob as data URL'));
    reader.readAsDataURL(blob);
  });
}

export async function base64ToBlob(base64: string, mimeType = 'image/png'): Promise<Blob> {
  const cleaned = base64.includes(',') ? (base64.split(',')[1] ?? '') : base64;
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export interface ConnectionResult {
  ok: boolean;
  message: string;
}
