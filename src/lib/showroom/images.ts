/**
 * Photos (scooter, CNIC, receipts) are shrunk before saving so they sync quickly and do not fill
 * the device: longest side 1280 px, JPEG quality 0.75 (about 100-250 KB each).
 */
export async function fileToDataUrl(
  file: File,
  maxSide = 1280,
  quality = 0.75,
  keepPng = false
): Promise<{ dataUrl: string; mimeType: string }> {
  if (!file.type.startsWith('image/')) {
    if (file.size > 2 * 1024 * 1024) throw new Error('Documents must be smaller than 2 MB (or upload a photo of it).');
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error('Could not read the file.'));
      r.readAsDataURL(file);
    });
    return { dataUrl, mimeType: file.type || 'application/octet-stream' };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not read the image.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Could not process the image.');
    const png = keepPng && file.type === 'image/png';
    if (!png) {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
    }
    g.drawImage(img, 0, 0, w, h);
    return png
      ? { dataUrl: canvas.toDataURL('image/png'), mimeType: 'image/png' }
      : { dataUrl: canvas.toDataURL('image/jpeg', quality), mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Logo: small; a PNG keeps its transparency. */
export async function logoToDataUrl(file: File): Promise<string> {
  const { dataUrl } = await fileToDataUrl(file, 320, 0.9, true);
  return dataUrl;
}
