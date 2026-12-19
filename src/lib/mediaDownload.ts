export function isSvgDataUrl(url: string): boolean {
  return /^data:image\/svg\+xml[;,]/i.test(url.trim());
}

export function extractSvgMarkupFromDataUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!isSvgDataUrl(trimmed)) return null;
  const base64Prefix = /^data:image\/svg\+xml(?:;charset=[^;,]+)?;base64,/i;
  if (base64Prefix.test(trimmed)) {
    const b64 = trimmed.replace(base64Prefix, "");
    try {
      return decodeURIComponent(escape(atob(b64)));
    } catch {
      try {
        return atob(b64);
      } catch {
        return null;
      }
    }
  }
  const plainPrefix = /^data:image\/svg\+xml(?:;charset=[^;,]+)?,/i;
  if (plainPrefix.test(trimmed)) {
    try {
      return decodeURIComponent(trimmed.replace(plainPrefix, ""));
    } catch {
      return trimmed.replace(plainPrefix, "");
    }
  }
  return null;
}

export function parseSvgDimensions(svgMarkup: string): { width: number; height: number } {
  const viewBoxMatch = svgMarkup.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (viewBoxMatch) {
    const w = Math.max(256, Math.min(2560, Math.round(Number(viewBoxMatch[1]) || 1024)));
    const h = Math.max(256, Math.min(2560, Math.round(Number(viewBoxMatch[2]) || 1024)));
    return { width: w, height: h };
  }
  const wMatch = svgMarkup.match(/\bwidth=["'](\d+)(?:px)?["']/i);
  const hMatch = svgMarkup.match(/\bheight=["'](\d+)(?:px)?["']/i);
  const w = wMatch ? Math.max(256, Math.min(2560, Number(wMatch[1]))) : 1024;
  const h = hMatch ? Math.max(256, Math.min(2560, Number(hMatch[1]))) : 1024;
  return { width: w, height: h };
}

export async function downloadImageAsPng(src: string, baseFilename: string = "sarvagya-visual"): Promise<void> {
  const safeBase = baseFilename.replace(/\.(png|svg|jpg|jpeg|webp)$/i, "");

  if (!isSvgDataUrl(src)) {
    const a = document.createElement("a");
    a.href = src;
    a.download = `${safeBase}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }

  const svgMarkup = extractSvgMarkupFromDataUrl(src);
  const { width, height } = svgMarkup ? parseSvgDimensions(svgMarkup) : { width: 1024, height: 1024 };

  try {
    const blobUrl = svgMarkup
      ? URL.createObjectURL(new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" }))
      : src;

    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas unavailable"));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (pngBlob) => {
              if (!pngBlob) {
                reject(new Error("PNG encoding failed"));
                return;
              }
              const pngUrl = URL.createObjectURL(pngBlob);
              const a = document.createElement("a");
              a.href = pngUrl;
              a.download = `${safeBase}.png`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(pngUrl), 1500);
              resolve();
            },
            "image/png",
            1.0
          );
        } catch (err) {
          reject(err);
        } finally {
          if (svgMarkup) URL.revokeObjectURL(blobUrl);
        }
      };
      img.onerror = () => {
        if (svgMarkup) URL.revokeObjectURL(blobUrl);
        reject(new Error("SVG load failed"));
      };
      img.src = blobUrl;
    });
  } catch {
    // Clean fallback preserving matching .svg extension if canvas conversion fails
    const a = document.createElement("a");
    a.href = src;
    a.download = `${safeBase}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}
