import type { OutpaintPadding } from '@blueheartsworkshop/canvas-agent-kit';
import {
  type CanvasDocument,
  deserializeDocument,
  serializeDocument,
} from '@blueheartsworkshop/canvas-layer-model';
import { type CropState, getRotatedBounds } from 'canvas-viewport-cropper';

export const STUDIO_PROJECT_FORMAT = 'canvas-inpaint-studio-project' as const;
export const STUDIO_PROJECT_VERSION = 1 as const;
export const MAX_PROJECT_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_PROJECT_DIMENSION = 8192;
export const MAX_LAYER_COUNT = 500;
export const MAX_PROMPT_LENGTH = 8000;
const MAX_JSON_DEPTH = 24;
const CROP_BOUNDS_EPSILON = 1e-3;

export interface StudioProjectSettings {
  clipToMask?: boolean;
  maskFeatherPx?: number;
  mode?: 'inpaint' | 'outpaint';
  outpaintPadding?: OutpaintPadding;
  prompt?: string;
}

export interface StudioProjectFileV1 {
  format: typeof STUDIO_PROJECT_FORMAT;
  version: typeof STUDIO_PROJECT_VERSION;
  savedAt: string;
  document: CanvasDocument;
  mask: {
    width: number;
    height: number;
    alphaBase64: string;
  };
  crop?: CropState;
  settings?: StudioProjectSettings;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function hasUnsafeKeyOrDepth(obj: unknown, depth = 0): boolean {
  if (obj === null || typeof obj !== 'object') return false;
  if (depth > MAX_JSON_DEPTH) return true;
  if (hasOwn(obj, '__proto__') || hasOwn(obj, 'constructor') || hasOwn(obj, 'prototype')) {
    return true;
  }
  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (hasUnsafeKeyOrDepth(record[key], depth + 1)) return true;
  }
  return false;
}

export function encodeUint8ToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const end = Math.min(i + CHUNK_SIZE, bytes.length);
    const chars: number[] = [];
    for (let j = i; j < end; j++) {
      chars.push(bytes[j] ?? 0);
    }
    binary += String.fromCharCode(...chars);
  }
  return btoa(binary);
}

const BASE64_PATTERN = /^[A-Za-z0-9+/=\s]*$/;

export function decodeBase64ToUint8(base64: string): Uint8Array {
  if (!BASE64_PATTERN.test(base64)) {
    throw new Error('유효하지 않은 Base64 문자열입니다.');
  }
  const cleaned = base64.replace(/\s/g, '');
  if (cleaned.length === 0) return new Uint8Array(0);
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const SAFE_IMAGE_SRC_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i;

export function isSafeLayerImageSrc(src: string): boolean {
  return SAFE_IMAGE_SRC_REGEX.test(src);
}

export function sanitizeProjectFilename(name: string): string {
  const stripped = name
    .replace(/\.studio\.json$/i, '')
    .replace(/\.json$/i, '')
    .replace(/[^\p{L}\p{N}._-]+/gu, '_')
    .replace(/\.+/g, '.')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 80);
  return stripped ? `${stripped}.studio.json` : 'canvas-project.studio.json';
}

export function serializeStudioProject(input: {
  document: CanvasDocument;
  maskAlpha: Uint8Array;
  maskWidth: number;
  maskHeight: number;
  crop?: CropState;
  settings?: StudioProjectSettings;
}): string {
  const normalizedDoc = deserializeDocument(serializeDocument(input.document));

  if (
    !Number.isInteger(normalizedDoc.width) ||
    !Number.isInteger(normalizedDoc.height) ||
    normalizedDoc.width < 1 ||
    normalizedDoc.height < 1 ||
    normalizedDoc.width > MAX_PROJECT_DIMENSION ||
    normalizedDoc.height > MAX_PROJECT_DIMENSION
  ) {
    throw new Error(`문서 크기가 허용 범위(1~${MAX_PROJECT_DIMENSION}px)를 벗어났습니다.`);
  }

  if (normalizedDoc.layers.length > MAX_LAYER_COUNT) {
    throw new Error(`레이어 수가 최대 허용치(${MAX_LAYER_COUNT}개)를 초과했습니다.`);
  }

  if (
    !Number.isInteger(input.maskWidth) ||
    !Number.isInteger(input.maskHeight) ||
    input.maskWidth !== normalizedDoc.width ||
    input.maskHeight !== normalizedDoc.height ||
    input.maskAlpha.length !== input.maskWidth * input.maskHeight
  ) {
    throw new Error('마스크 데이터 크기가 지정된 너비×높이와 일치하지 않습니다.');
  }

  const payload: StudioProjectFileV1 = {
    format: STUDIO_PROJECT_FORMAT,
    version: STUDIO_PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    document: normalizedDoc,
    mask: {
      width: input.maskWidth,
      height: input.maskHeight,
      alphaBase64: encodeUint8ToBase64(input.maskAlpha),
    },
    ...(input.crop ? { crop: input.crop } : {}),
    ...(input.settings ? { settings: input.settings } : {}),
  };

  return JSON.stringify(payload);
}

function normalizeCrop(rawCrop: unknown, docWidth: number, docHeight: number): CropState | undefined {
  if (!isPlainRecord(rawCrop)) return undefined;
  const rect = rawCrop.rect;
  if (!isPlainRecord(rect)) return undefined;
  const { x, y, width, height } = rect;
  const { rotation, flipX, flipY, aspectRatio } = rawCrop;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    typeof rotation !== 'number' ||
    typeof flipX !== 'boolean' ||
    typeof flipY !== 'boolean' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(rotation) ||
    width <= 0 ||
    height <= 0 ||
    x < -CROP_BOUNDS_EPSILON ||
    y < -CROP_BOUNDS_EPSILON
  ) {
    return undefined;
  }
  const bounds = getRotatedBounds({ width: docWidth, height: docHeight }, rotation);
  if (
    x + width > bounds.width + CROP_BOUNDS_EPSILON ||
    y + height > bounds.height + CROP_BOUNDS_EPSILON
  ) {
    return undefined;
  }
  const clampedX = Math.max(0, Math.min(bounds.width, x));
  const clampedY = Math.max(0, Math.min(bounds.height, y));
  const clampedW = Math.max(1e-3, Math.min(bounds.width - clampedX, width));
  const clampedH = Math.max(1e-3, Math.min(bounds.height - clampedY, height));
  const normalizedAspect =
    aspectRatio === null
      ? null
      : typeof aspectRatio === 'number' && Number.isFinite(aspectRatio) && aspectRatio > 0
        ? aspectRatio
        : null;
  return {
    rect: { x: clampedX, y: clampedY, width: clampedW, height: clampedH },
    rotation,
    flipX,
    flipY,
    aspectRatio: normalizedAspect,
  };
}

function normalizeSettings(rawSettings: unknown): StudioProjectSettings | undefined {
  if (!isPlainRecord(rawSettings)) return undefined;
  const normalized: StudioProjectSettings = {};
  if (typeof rawSettings.clipToMask === 'boolean') {
    normalized.clipToMask = rawSettings.clipToMask;
  }
  if (typeof rawSettings.maskFeatherPx === 'number' && Number.isFinite(rawSettings.maskFeatherPx)) {
    normalized.maskFeatherPx = Math.max(0, Math.min(32, Math.round(rawSettings.maskFeatherPx)));
  }
  if (rawSettings.mode === 'inpaint' || rawSettings.mode === 'outpaint') {
    normalized.mode = rawSettings.mode;
  }
  if (isPlainRecord(rawSettings.outpaintPadding)) {
    const pad = rawSettings.outpaintPadding;
    const normalizedPad: OutpaintPadding = { top: 0, right: 0, bottom: 0, left: 0 };
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const value = pad[side];
      if (typeof value === 'number' && Number.isFinite(value)) {
        normalizedPad[side] = Math.max(0, Math.min(2048, Math.round(value)));
      }
    }
    normalized.outpaintPadding = normalizedPad;
  }
  if (typeof rawSettings.prompt === 'string') {
    normalized.prompt = rawSettings.prompt.slice(0, MAX_PROMPT_LENGTH);
  }
  return normalized;
}

export function parseStudioProject(jsonText: string): {
  project: StudioProjectFileV1;
  maskAlpha: Uint8Array;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('프로젝트 파일 파싱에 실패했습니다: 유효하지 않은 JSON 형식입니다.');
  }

  if (hasUnsafeKeyOrDepth(parsed)) {
    throw new Error('프로젝트 파일에 안전하지 않은 키 또는 허용 깊이를 초과한 구조가 포함되어 있습니다.');
  }

  if (
    !isPlainRecord(parsed) ||
    parsed.format !== STUDIO_PROJECT_FORMAT ||
    parsed.version !== STUDIO_PROJECT_VERSION
  ) {
    throw new Error('지원하지 않는 프로젝트 파일 형식 또는 버전입니다.');
  }

  let document: CanvasDocument;
  try {
    document = deserializeDocument(parsed.document as CanvasDocument);
  } catch {
    throw new Error('문서 데이터가 유효하지 않습니다.');
  }

  if (
    !Number.isInteger(document.width) ||
    document.width < 1 ||
    document.width > MAX_PROJECT_DIMENSION ||
    !Number.isInteger(document.height) ||
    document.height < 1 ||
    document.height > MAX_PROJECT_DIMENSION
  ) {
    throw new Error(`문서 크기가 허용 범위(1~${MAX_PROJECT_DIMENSION}px)를 벗어났습니다.`);
  }

  if (document.layers.length > MAX_LAYER_COUNT) {
    throw new Error(`레이어 수가 최대 허용치(${MAX_LAYER_COUNT}개)를 초과했습니다.`);
  }

  for (const layer of document.layers) {
    if ((layer.kind === 'image' || layer.kind === 'raster') && layer.src) {
      if (!isSafeLayerImageSrc(layer.src)) {
        throw new Error('레이어 이미지 소스가 허용되지 않는 형식입니다.');
      }
    }
  }

  const rawMask = parsed.mask;
  if (
    !isPlainRecord(rawMask) ||
    rawMask.width !== document.width ||
    rawMask.height !== document.height ||
    typeof rawMask.alphaBase64 !== 'string'
  ) {
    throw new Error('마스크 데이터가 문서 크기와 일치하지 않거나 누락되었습니다.');
  }

  // Reject grossly oversized base64 payloads before allocating decoded buffers
  const expectedBytes = document.width * document.height;
  const maxExpectedBase64Len = Math.ceil(expectedBytes / 3) * 4 + 64;
  if (rawMask.alphaBase64.length > maxExpectedBase64Len * 1.15) {
    throw new Error('마스크 Base64 데이터 크기가 문서 크기와 일치하지 않습니다.');
  }

  let maskAlpha: Uint8Array;
  try {
    maskAlpha = decodeBase64ToUint8(rawMask.alphaBase64);
  } catch {
    throw new Error('마스크 Base64 디코딩에 실패했습니다.');
  }

  if (maskAlpha.length !== expectedBytes) {
    throw new Error('마스크 픽셀 수가 문서 크기와 일치하지 않습니다.');
  }

  const crop = normalizeCrop(parsed.crop, document.width, document.height);
  const settings = normalizeSettings(parsed.settings);
  const savedAt = typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString();

  const project: StudioProjectFileV1 = {
    format: STUDIO_PROJECT_FORMAT,
    version: STUDIO_PROJECT_VERSION,
    savedAt,
    document,
    mask: {
      width: document.width,
      height: document.height,
      alphaBase64: rawMask.alphaBase64,
    },
    ...(crop ? { crop } : {}),
    ...(settings ? { settings } : {}),
  };

  return { project, maskAlpha };
}
