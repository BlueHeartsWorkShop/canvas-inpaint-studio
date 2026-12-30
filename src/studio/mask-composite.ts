export function featherAlphaMask(
  alpha: Uint8Array,
  width: number,
  height: number,
  radiusPx: number,
): Uint8Array {
  if (radiusPx <= 0 || width <= 0 || height <= 0) {
    return new Uint8Array(alpha);
  }
  const radius = Math.max(1, Math.round(radiusPx));
  const size = width * height;
  let current = new Uint8Array(alpha);
  const temp = new Uint8Array(size);
  const result = new Uint8Array(size);

  // Two separable box-blur passes approximate a smooth Gaussian feather.
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let count = 0;
        for (let dx = -radius; dx <= radius; dx++) {
          const ix = Math.max(0, Math.min(width - 1, x + dx));
          sum += current[y * width + ix] ?? 0;
          count++;
        }
        temp[y * width + x] = Math.min(255, Math.max(0, Math.round(sum / count)));
      }
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let count = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const iy = Math.max(0, Math.min(height - 1, y + dy));
          sum += temp[iy * width + x] ?? 0;
          count++;
        }
        result[y * width + x] = Math.min(255, Math.max(0, Math.round(sum / count)));
      }
    }

    current = result;
  }

  return result;
}

export function applyAlphaMaskToRgba(
  resultRgba: Uint8ClampedArray,
  maskAlpha: Uint8Array,
): void {
  const len = Math.min(maskAlpha.length, Math.floor(resultRgba.length / 4));
  for (let i = 0; i < len; i++) {
    const alpha = maskAlpha[i] ?? 0;
    const baseAlpha = resultRgba[i * 4 + 3] ?? 0;
    resultRgba[i * 4 + 3] = Math.round((baseAlpha * alpha) / 255);
  }
}

export function extractMaskAlphaFromBlob(
  maskBlob: Blob,
  width: number,
  height: number,
): Promise<Uint8Array | null> {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(maskBlob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const id = ctx.getImageData(0, 0, width, height);
      const alpha = new Uint8Array(width * height);
      for (let i = 0; i < width * height; i++) {
        alpha[i] = id.data[i * 4] ?? 0; // red channel / luminance
      }
      resolve(alpha);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

export function clipResultImageToMask(
  params: {
    resultImage: HTMLImageElement;
    targetWidth: number;
    targetHeight: number;
    maskAlpha: Uint8Array;
    maskWidth: number;
    maskHeight: number;
    featherPx: number;
  },
): Promise<string | null> {
  if (typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = params.targetWidth;
    canvas.height = params.targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve(null);
      return;
    }

    // Draw result image
    ctx.drawImage(
      params.resultImage,
      0,
      0,
      params.targetWidth,
      params.targetHeight,
    );

    // Get image data
    const id = ctx.getImageData(0, 0, params.targetWidth, params.targetHeight);

    // Resample maskAlpha if needed
    let mask: Uint8Array;
    if (params.maskWidth !== params.targetWidth || params.maskHeight !== params.targetHeight) {
      mask = new Uint8Array(params.targetWidth * params.targetHeight);
      for (let y = 0; y < params.targetHeight; y++) {
        for (let x = 0; x < params.targetWidth; x++) {
          // Nearest neighbor mapping
          const srcX = Math.floor((x * params.maskWidth) / params.targetWidth);
          const srcY = Math.floor((y * params.maskHeight) / params.targetHeight);
          mask[y * params.targetWidth + x] = params.maskAlpha[srcY * params.maskWidth + srcX] ?? 0;
        }
      }
    } else {
      mask = params.maskAlpha;
    }

    // Feather the mask
    const feathered = featherAlphaMask(mask, params.targetWidth, params.targetHeight, params.featherPx);

    // Apply mask to alpha channel
    applyAlphaMaskToRgba(id.data, feathered);

    // Put image data back
    ctx.putImageData(id, 0, 0);

    // Return data URL
    resolve(canvas.toDataURL('image/png'));
  });
}