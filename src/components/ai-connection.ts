import type { InpaintProviderSettings } from '../ai/plugin';
import { SD_DEFAULT_URL } from '../ai/providers/sd-webui-provider';

export interface ConnectionSummary {
  label: string;
  action: string;
  tone: 'demo' | 'ready' | 'missing';
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** One line telling the user which AI will receive their image. */
export function describeConnection(providerId: string, settings: InpaintProviderSettings): ConnectionSummary {
  if (providerId === 'openai-images') {
    return settings.apiKey
      ? { label: 'OpenAI 연결됨', action: '변경', tone: 'ready' }
      : { label: 'OpenAI · 키를 다시 넣어 주세요', action: '키 입력', tone: 'missing' };
  }
  if (providerId === 'sd-webui') {
    return { label: `내 Stable Diffusion · ${hostOf(String(settings.baseUrl || SD_DEFAULT_URL))}`, action: '변경', tone: 'ready' };
  }
  if (providerId === 'custom-http') {
    return settings.endpoint
      ? { label: `직접 만든 서버 · ${hostOf(String(settings.endpoint))}`, action: '변경', tone: 'ready' }
      : { label: '직접 만든 서버 · 주소 필요', action: '입력', tone: 'missing' };
  }
  return { label: '데모 모드 (실제 AI 아님)', action: 'AI 연결', tone: 'demo' };
}
