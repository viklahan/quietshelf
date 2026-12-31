// A character's picture, made small in the browser: cropped to a portrait and
// redrawn, which also drops anything the camera wrote into the file (place, time).
const W = 256;
const H = 320;

export async function readPicture(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file);
  try {
    const scale = Math.max(W / bmp.width, H / bmp.height);
    const w = bmp.width * scale;
    const h = bmp.height * scale;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#ede4d3'; // behind see-through pictures
    g.fillRect(0, 0, W, H);
    // Faces sit in the upper part of a tall picture, so less is cut from the top.
    g.drawImage(bmp, (W - w) / 2, (H - h) * 0.25, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    bmp.close();
  }
}
