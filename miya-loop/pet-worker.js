self.onmessage = async (event) => {
  const { url, manifest } = event.data || {};
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`sheet ${response.status}`);
    const blob = await response.blob();
    const sheet = await createImageBitmap(blob);
    const frames = {};
    const transfer = [];
    for (const sprite of manifest.sprites) {
      const canvas = new OffscreenCanvas(manifest.cellWidth, manifest.cellHeight);
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, manifest.cellWidth, manifest.cellHeight);
      ctx.drawImage(
        sheet,
        sprite.column * manifest.cellWidth,
        sprite.row * manifest.cellHeight,
        manifest.cellWidth,
        manifest.cellHeight,
        0,
        0,
        manifest.cellWidth,
        manifest.cellHeight,
      );
      const bitmap = canvas.transferToImageBitmap();
      frames[sprite.name] = bitmap;
      transfer.push(bitmap);
    }
    sheet.close();
    self.postMessage({ ok: true, frames, width: manifest.cellWidth, height: manifest.cellHeight }, transfer);
  } catch (error) {
    self.postMessage({ ok: false, error: String(error?.message || error) });
  }
};
