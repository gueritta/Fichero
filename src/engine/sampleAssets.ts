/**
 * Generates a rich tonal calibration image as a data URL so users can
 * immediately test Crop, Rotate, Tone Curves, Filter/Dither, Eraser, and Divide.
 */
export function generateSamplePhotoDataUrl(): { src: string; w: number; h: number } {
  const w = 640;
  const h = 480;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Smooth tonal sky backdrop
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.68);
  sky.addColorStop(0, '#1f232b');
  sky.addColorStop(0.42, '#697282');
  sky.addColorStop(0.85, '#cfd4dc');
  sky.addColorStop(1, '#eceef2');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft celestial highlight (tests highlight roll-off in curves)
  const sun = ctx.createRadialGradient(w * 0.72, h * 0.28, 12, w * 0.72, h * 0.28, 140);
  sun.addColorStop(0, '#ffffff');
  sun.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  sun.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Distant layered ridges (mid-grey separation)
  const drawRidge = (baseY: number, amp: number, freq: number, phase: number, fill: string) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) {
      const y =
        baseY +
        Math.sin(x * freq + phase) * amp +
        Math.cos(x * freq * 2.1 + phase * 1.7) * (amp * 0.4) +
        Math.sin(x * freq * 4.3) * (amp * 0.14);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  drawRidge(h * 0.48, 38, 0.0085, 0.4, '#8b929e');
  drawRidge(h * 0.58, 44, 0.011, 2.2, '#535a66');
  drawRidge(h * 0.69, 32, 0.014, 4.1, '#262a33');

  // Foreground architectural studio badge & fine diagonal hatching for sharpness test
  const waterGrad = ctx.createLinearGradient(0, h * 0.72, 0, h);
  waterGrad.addColorStop(0, '#9fa6b3');
  waterGrad.addColorStop(0.5, '#3b404b');
  waterGrad.addColorStop(1, '#121318');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  // Subtle horizontal reflection ripples
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < 16; i++) {
    const ry = h * 0.74 + i * 7.5;
    const rw = Math.max(24, 150 - i * 6);
    const rx = w * 0.72 - rw * 0.5 + Math.sin(i * 1.9) * 14;
    ctx.fillRect(rx, ry, rw, 2 + (i % 2));
  }

  // Crisp editorial typography stamp & step wedge in lower left corner
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ALPINE', 36, h - 72);
  ctx.font = '500 18px "IBM Plex Mono", monospace';
  ctx.fillText('TONE TEST  46.8°N', 38, h - 42);

  // 8-step grayscale wedge at bottom right
  for (let i = 0; i < 8; i++) {
    const shade = Math.round((i / 7) * 255);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(w - 36 - (8 - i) * 24, h - 48, 22, 18);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1;
  ctx.strokeRect(w - 36 - 8 * 24, h - 48, 8 * 24 - 2, 18);

  return { src: canvas.toDataURL('image/png'), w, h };
}
