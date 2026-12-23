self.onmessage = async (event) => {
  const { base, manifest } = event.data || {};
  try {
    const frames = {};
    const transfer = [];
    const width = manifest.frameWidth || 1024;
    const height = manifest.frameHeight || 1024;
    for (const sprite of manifest.sprites) {
      const response = await fetch(`${base}/miya-loop/sheets/${sprite.file}`);
      if (!response.ok) throw new Error(`pose ${sprite.name} ${response.status}`);
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      frames[sprite.name] = bitmap;
      transfer.push(bitmap);
    }
    self.postMessage({ ok: true, frames, width, height }, transfer);
  } catch (error) {
    self.postMessage({ ok: false, error: String(error?.message || error) });
  }
};
