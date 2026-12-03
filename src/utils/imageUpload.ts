export async function readAndOptimizeImageFile(
  file: File,
  maxDimension = 1200
): Promise<string> {
  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    throw new Error('Please choose a PNG, JPEG, or WebP image.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });

  // Preserve transparent PNGs directly if already under 1.5MB
  if (file.type === 'image/png' && file.size <= 1.5 * 1024 * 1024) {
    return rawDataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawDataUrl;
  });

  const scale = Math.min(
    1,
    maxDimension / Math.max(img.width || 1, img.height || 1)
  );
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;

  ctx.drawImage(img, 0, 0, width, height);
  const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return canvas.toDataURL(outType, 0.86);
}

export async function uploadAdminImage(
  file: File,
  adminToken: string
): Promise<string> {
  const dataUrl = await readAndOptimizeImageFile(file);
  const res = await fetch('/api/admin/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ dataUrl }),
  });

  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Image upload failed.');
  }
  return data.url;
}
