// Scan d'une tenue portée : tout tourne sur le téléphone (MediaPipe, Apache-2.0), rien n'est envoyé.
// 1. segmentation : vêtements / peau / cheveux / fond   2. pose : épaules, hanches, chevilles
// Les vêtements sont ensuite coupés en haut / bas / chaussures selon la position du corps.
import {FilesetResolver, ImageSegmenter, PoseLandmarker} from './vendor/vision_bundle.mjs';

let seg = null, pose = null;
async function init() {
  if (seg) return;
  const fs = await FilesetResolver.forVisionTasks(new URL('./vendor/wasm', import.meta.url).href);
  seg = await ImageSegmenter.createFromOptions(fs, {
    baseOptions: {modelAssetPath: new URL('./models/selfie_multiclass_256x256.tflite', import.meta.url).href, delegate: 'CPU'},
    runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true
  });
  pose = await PoseLandmarker.createFromOptions(fs, {
    baseOptions: {modelAssetPath: new URL('./models/pose_landmarker_lite.task', import.meta.url).href, delegate: 'CPU'},
    runningMode: 'IMAGE', numPoses: 1
  });
}

const avg = (a, b) => (a + b) / 2;

/** canvas : la photo (déjà réduite). Renvoie [{slot, blob}] ou lance une erreur lisible. */
export async function scan(canvas) {
  await init();
  const W = canvas.width, H = canvas.height;
  const r = seg.segment(canvas);
  const masks = r.confidenceMasks;
  const mw = masks[0].width, mh = masks[0].height;
  const clothes = masks[4].getAsFloat32Array().slice();
  const others = masks[5].getAsFloat32Array().slice();
  r.close();
  const p = pose.detect(canvas);
  const lm = p.landmarks && p.landmarks[0];
  if (!lm) throw new Error('Personne trouvée : mets-toi en entier dans la photo, de face.');
  const vis = i => (lm[i].visibility ?? 1) > 0.3;
  const sh = avg(lm[11].y, lm[12].y), hip = avg(lm[23].y, lm[24].y);
  const knee = avg(lm[25].y, lm[26].y);
  const ank = avg(lm[27].y, lm[28].y);
  const feetVisible = vis(27) || vis(28) || vis(31) || vis(32);
  const leg = Math.max(0.05, ank - knee);
  const shoeTop = ank - leg * 0.18;
  // bande des pieds en x
  const fx = [27, 28, 29, 30, 31, 32].map(i => lm[i].x);
  const fx0 = Math.min(...fx) - 0.08, fx1 = Math.max(...fx) + 0.08;

  const waist = hip - (hip - sh) * 0.1;
  const zones = {
    top: (x, y) => y >= sh - 0.1 && y < waist,
    bottom: (x, y) => y >= waist && y < (feetVisible ? shoeTop : 1.1),
    shoes: (x, y) => feetVisible && y >= shoeTop && x >= fx0 && x <= fx1
  };

  // image d'origine à la taille des masques
  const src = document.createElement('canvas'); src.width = mw; src.height = mh;
  const sx = src.getContext('2d', {willReadFrequently: true}); sx.drawImage(canvas, 0, 0, mw, mh);
  const px = sx.getImageData(0, 0, mw, mh).data;

  const out = [];
  for (const [slot, inZone] of Object.entries(zones)) {
    const a = new Uint8ClampedArray(mw * mh);
    let n = 0, x0 = mw, y0 = mh, x1 = -1, y1 = -1;
    for (let y = 0; y < mh; y++) {
      const ny = y / mh;
      for (let x = 0; x < mw; x++) {
        const i = y * mw + x;
        if (!inZone(x / mw, ny)) continue;
        const c = slot === 'shoes' ? Math.max(clothes[i], others[i]) : clothes[i];
        const al = Math.max(0, Math.min(1, (c - 0.35) / 0.3));
        if (al <= 0) continue;
        a[i] = al * 255;
        if (al > 0.5) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (n < mw * mh * 0.006) continue;
    keepLargest(a, mw, mh, slot === 'shoes' ? 2 : 1);
    // recadre
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(mw - 1, x1 + pad); y1 = Math.min(mh - 1, y1 + pad);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const o = document.createElement('canvas'); o.width = w; o.height = h;
    const ox = o.getContext('2d'); const id = ox.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const si = (y + y0) * mw + (x + x0), di = (y * w + x) * 4;
      id.data[di] = px[si * 4]; id.data[di + 1] = px[si * 4 + 1]; id.data[di + 2] = px[si * 4 + 2]; id.data[di + 3] = a[si];
    }
    ox.putImageData(id, 0, 0);
    const blob = await new Promise(res => o.toBlob(res, 'image/png'));
    out.push({slot, blob});
  }
  if (!out.length) throw new Error('Aucun vêtement reconnu. Essaie avec plus de lumière, en pied, sur un fond simple.');
  return out;
}

// garde les k plus grandes zones (enlève les petites taches)
function keepLargest(a, w, h, k) {
  const lab = new Int32Array(w * h); const sizes = [0]; let cur = 0; const q = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (a[i] < 128 || lab[i]) continue;
    cur++; let qh = 0, qt = 0; q[qt++] = i; lab[i] = cur; let s = 0;
    while (qh < qt) {
      const j = q[qh++]; s++; const x = j % w, y = (j / w) | 0;
      const nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
      for (const n of nb) if (n >= 0 && !lab[n] && a[n] >= 128) { lab[n] = cur; q[qt++] = n; }
    }
    sizes.push(s);
  }
  const keep = new Set(sizes.map((s, i) => [s, i]).slice(1).sort((x, y) => y[0] - x[0]).slice(0, k).filter(([s], idx, arr) => idx === 0 || s > arr[0][0] * 0.2).map(([, i]) => i));
  // les pixels flous du bord (<128) restent s'ils touchent une zone gardée : on les garde tous, simple
  for (let i = 0; i < w * h; i++) if (a[i] >= 128 && !keep.has(lab[i])) a[i] = 0;
}
