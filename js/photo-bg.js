// Padvinker - zwarte achtergrond van eigen foto's wit maken, alleen bij het tonen.
//
// Waarom: tot 1.15.0 werd een plaatje met doorzichtige achtergrond zwart bij het bewaren
// (JPEG kent geen doorzichtigheid). Nieuwe foto's krijgen meteen wit (resizeImage in
// store-local.js); dit bestand herstelt de oude. De bewaarde en gedeelde foto wijzigt niet.

// Hoogste waarde (0-255) per kleur die nog als zwart telt. Erwin wil alleen echt zwart, zodat
// een donker verloop heel blijft. Precies 0 werkt niet: de JPEG-compressie van de app maakt
// van #000000 meestal #010101 of #020202. 3 is voor het oog nog steeds zwart.
const BLACK_MAX = 3;

// Maakt zwart dat aan de rand van de foto vastzit wit, rechtstreeks in `data`
// (RGBA, 4 bytes per pixel, zoals ImageData.data). Alleen echt zwart (zie
// BLACK_MAX): donkergrijs en zwart midden in het product blijven staan.
// Geeft true terug als er iets veranderd is.
export function whitenEdgeBlack(data, width, height) {
  const todo = [];   // pixels (index) waarvan de buren nog bekeken moeten worden
  // Is pixel p echt zwart? Dan wit maken en onthouden; wit telt daarna niet meer mee,
  // dus elke pixel komt hooguit één keer in todo.
  const visit = (p) => {
    const i = p * 4;
    if (data[i] > BLACK_MAX || data[i + 1] > BLACK_MAX || data[i + 2] > BLACK_MAX) return;
    data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 255;
    todo.push(p);
  };
  // Begin bij de vier randen...
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  const changed = todo.length > 0;
  // ...en loop van daaruit naar aangrenzend zwart (links, rechts, boven, onder).
  while (todo.length) {
    const p = todo.pop();
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }
  return changed;
}

// Foto (Blob) zonder zwarte rand. Niets te herstellen of lukt het niet: de foto zelf terug,
// zodat een foto nooit verdwijnt door deze stap.
export async function withoutBlackEdge(blob) {
  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (!whitenEdgeBlack(image.data, canvas.width, canvas.height)) return blob;
    ctx.putImageData(image, 0, 0);
    const fixed = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return fixed || blob;
  } catch {
    return blob;
  }
}
