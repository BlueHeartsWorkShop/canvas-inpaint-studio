import { describe, it, expect } from 'vitest';
import { createDocument } from '@blueheartsworkshop/canvas-layer-model';
import type { CropState } from 'canvas-viewport-cropper';
import {
  encodeUint8ToBase64,
  decodeBase64ToUint8,
  isSafeLayerImageSrc,
  sanitizeProjectFilename,
  serializeStudioProject,
  parseStudioProject,
} from '../src/studio/project-io';

describe('project-io', () => {
  it('should encode and decode Uint8Array correctly with base64 roundtrip', () => {
    const original = new Uint8Array([0, 1, 127, 128, 255, 42, 99]);
    const encoded = encodeUint8ToBase64(original);
    const decoded = decodeBase64ToUint8(encoded);
    expect(decoded).toEqual(original);
  });

  it('should handle large mask base64 chunking (e.g. 64x64 or 256x256)', () => {
    const size = 256 * 256;
    const original = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      original[i] = i % 256;
    }
    const encoded = encodeUint8ToBase64(original);
    const decoded = decodeBase64ToUint8(encoded);
    expect(decoded.length).toBe(size);
    expect(decoded).toEqual(original);
  });

  it('should sanitize project filenames properly', () => {
    expect(sanitizeProjectFilename('my project!@#')).toBe('my_project.studio.json');
    expect(sanitizeProjectFilename('test.studio.json')).toBe('test.studio.json');
    expect(sanitizeProjectFilename('')).toBe('canvas-project.studio.json');
    expect(sanitizeProjectFilename('   ')).toBe('canvas-project.studio.json');
  });

  it('should validate safe layer image sources', () => {
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const validJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
    const validWebp = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';

    expect(isSafeLayerImageSrc(validPng)).toBe(true);
    expect(isSafeLayerImageSrc(validJpg)).toBe(true);
    expect(isSafeLayerImageSrc(validWebp)).toBe(true);

    expect(isSafeLayerImageSrc('javascript:alert(1)')).toBe(false);
    expect(isSafeLayerImageSrc('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(isSafeLayerImageSrc('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==')).toBe(false);
    expect(isSafeLayerImageSrc('https://example.com/image.png')).toBe(false);
    expect(isSafeLayerImageSrc('http://malicious.com/hack.png')).toBe(false);
  });

  it('should perform full roundtrip of serialize and parse for a studio project', () => {
    const doc = createDocument({
      name: 'Test Project',
      width: 64,
      height: 64,
      backgroundColor: '#000000',
      layers: [
        {
          id: 'text-1',
          kind: 'text',
          name: 'Title',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: 10,
          y: 10,
          rotation: 0,
          textData: {
            version: 1,
            id: 'text-1',
            text: 'Hello Studio',
            x: 10,
            y: 10,
            width: 100,
            height: 30,
            fontSize: 16,
            fontFamily: 'sans-serif',
            fontStyle: 'normal',
            fill: '#ffffff',
            align: 'left',
            lineHeight: 1.2,
            padding: 2,
            rotation: 0,
          },
        },
      ],
    });

    const maskAlpha = new Uint8Array(64 * 64);
    maskAlpha[10 * 64 + 10] = 255;

    const crop: CropState = {
      rect: { x: 0, y: 0, width: 64, height: 64 },
      rotation: 0,
      flipX: false,
      flipY: false,
      aspectRatio: 1,
    };

    const settings = {
      clipToMask: true,
      maskFeatherPx: 6,
      mode: 'inpaint' as const,
      outpaintPadding: { top: 0, right: 0, bottom: 0, left: 0 },
      prompt: 'neon cityscape',
    };

    const json = serializeStudioProject({
      document: doc,
      maskAlpha,
      maskWidth: 64,
      maskHeight: 64,
      crop,
      settings,
    });

    const parsed = parseStudioProject(json);
    expect(parsed.project.document.width).toBe(64);
    expect(parsed.project.document.height).toBe(64);
    expect(parsed.project.document.layers.length).toBe(1);
    expect(parsed.project.settings?.prompt).toBe('neon cityscape');
    expect(parsed.maskAlpha).toEqual(maskAlpha);
  });

  it('should reject invalid JSON', () => {
    expect(() => parseStudioProject('not json')).toThrowError();
  });

  it('should reject wrong format or version', () => {
    const wrongFormat = JSON.stringify({
      format: 'wrong-format',
      version: 1,
      document: { width: 10, height: 10, layers: [] },
      mask: { width: 10, height: 10, alphaBase64: 'A==' },
    });
    expect(() => parseStudioProject(wrongFormat)).toThrowError();
  });

  it('should reject out-of-range dimensions', () => {
    const doc = createDocument({
      name: 'Too big',
      width: 10000,
      height: 10000,
      backgroundColor: '#000',
    });
    const mask = new Uint8Array(1);
    expect(() => serializeStudioProject({
      document: doc,
      maskAlpha: mask,
      maskWidth: 10000,
      maskHeight: 10000,
    })).toThrowError();
  });

  it('should reject mask length mismatch', () => {
    const doc = createDocument({
      name: 'Test',
      width: 10,
      height: 10,
      backgroundColor: '#000',
    });
    const mask = new Uint8Array(5); // Mismatch
    expect(() => serializeStudioProject({
      document: doc,
      maskAlpha: mask,
      maskWidth: 10,
      maskHeight: 10,
    })).toThrowError();
  });

  it('should block unsafe layer image src during parse', () => {
    const doc = createDocument({
      name: 'Unsafe',
      width: 10,
      height: 10,
      backgroundColor: '#000',
      layers: [
        {
          id: 'img-1',
          kind: 'image',
          name: 'Malicious',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: 0,
          y: 0,
          rotation: 0,
          width: 10,
          height: 10,
          src: 'javascript:alert(document.cookie)',
        },
      ],
    });

    const mask = new Uint8Array(100);
    const json = serializeStudioProject({
      document: doc,
      maskAlpha: mask,
      maskWidth: 10,
      maskHeight: 10,
    });

    expect(() => parseStudioProject(json)).toThrowError();
  });

  it('should reject deeply nested objects and prototype pollution keys', () => {
    expect(() => parseStudioProject('{"format":"canvas-inpaint-studio-project","version":1,"__proto__":{"polluted":true}}')).toThrow();
    let nested = '1';
    for (let i = 0; i < 30; i++) nested = `{"a":${nested}}`;
    expect(() => parseStudioProject(`{"format":"canvas-inpaint-studio-project","version":1,"extra":${nested}}`)).toThrow();
  });

  it('should preserve rotated 90-degree crop state on roundtrip', () => {
    const doc = createDocument({ name: 'Rotated', width: 768, height: 512, backgroundColor: '#000' });
    const mask = new Uint8Array(768 * 512);
    const crop: CropState = {
      rect: { x: 0, y: 0, width: 512, height: 768 },
      rotation: 90,
      flipX: true,
      flipY: false,
      aspectRatio: null,
    };
    const json = serializeStudioProject({
      document: doc,
      maskAlpha: mask,
      maskWidth: 768,
      maskHeight: 512,
      crop,
    });
    const parsed = parseStudioProject(json);
    expect(parsed.project.crop).toEqual(crop);
  });

  it('should clamp out-of-range settings and reject invalid base64 or raster unsafe src', () => {
    const doc = createDocument({
      name: 'Clamp',
      width: 10,
      height: 10,
      backgroundColor: '#000',
      layers: [
        {
          id: 'r-1',
          kind: 'raster',
          name: 'Raster',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: 0,
          y: 0,
          rotation: 0,
          width: 10,
          height: 10,
          src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        },
      ],
    });
    const mask = new Uint8Array(100);
    const unsafeJson = serializeStudioProject({
      document: doc,
      maskAlpha: mask,
      maskWidth: 10,
      maskHeight: 10,
    });
    expect(() => parseStudioProject(unsafeJson)).toThrow();

    const safeDoc = createDocument({ name: 'Safe', width: 10, height: 10, backgroundColor: '#000' });
    const json = serializeStudioProject({
      document: safeDoc,
      maskAlpha: mask,
      maskWidth: 10,
      maskHeight: 10,
      settings: {
        clipToMask: true,
        maskFeatherPx: 999,
        mode: 'outpaint',
        outpaintPadding: { top: -5, right: 9999, bottom: 16, left: 32 },
        prompt: 'x'.repeat(9000),
      },
    });
    const parsed = parseStudioProject(json);
    expect(parsed.project.settings?.maskFeatherPx).toBe(32);
    expect(parsed.project.settings?.outpaintPadding).toEqual({ top: 0, right: 2048, bottom: 16, left: 32 });
    expect(parsed.project.settings?.prompt?.length).toBe(8000);
    expect(() => decodeBase64ToUint8('***not-base64***')).toThrow();
    expect(decodeBase64ToUint8('')).toEqual(new Uint8Array(0));
  });
});
