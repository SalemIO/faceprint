// 68 face-api.js landmarks in unmirrored source-canvas pixels.
window.measureAppearance = function measureAppearance(canvas, p) {
  const missing = caution => ({
    color: null,
    shape: 'Unavailable',
    eyes: 'Unavailable',
    mouth: 'Unavailable',
    caution
  });
  const retry = 'Look straight at the camera for clearer measurements.';
  if (!p || p.length !== 68 || !Array.from(p).every(q => Number.isFinite(q?.x) && Number.isFinite(q?.y))) return missing(retry);
  const center = (i, j) => ({
    x: (p[i].x + p[j].x) / 2,
    y: (p[i].y + p[j].y) / 2
  });
  const left = center(36, 39),
    right = center(42, 45);
  const dx = right.x - left.x,
    dy = right.y - left.y;
  const spacing = Math.hypot(dx, dy);
  if (spacing < 1) return missing(retry);
  // Project widths onto the eye axis so head roll does not change the ratios.
  const along = (a, b) => ((b.x - a.x) * dx + (b.y - a.y) * dy) / spacing;
  const width = along(p[1], p[15]);
  if (width < 40) return missing('Move closer for clearer measurements.');
  const jaw = along(p[5], p[11]) / width,
    mouth = along(p[48], p[54]) / width;
  const noseOffset = Math.abs(along(left, p[30]) - spacing / 2) / width;
  const eyeRatio = along(p[36], p[39]) / along(p[42], p[45]);
  const lips = center(48, 54);
  const height = ((lips.y - left.y) * dx - (lips.x - left.x) * dy) / (spacing * width);
  if (!(noseOffset < .1 && eyeRatio > .66 && eyeRatio < 1.5 && spacing / width > .27 && spacing / width < .67 && height > .17 && height < .7 && jaw > .3 && jaw < 1 && mouth > .12 && mouth < .75)) return missing(retry);
  const percent = fraction => Math.round(fraction * 100) + '%';
  const result = {
    color: null,
    shape: 'Jaw ' + percent(jaw) + ' of width',
    eyes: percent(spacing / width) + ' of face width',
    mouth: percent(mouth) + ' of face width',
    caution: width < 85 ? 'Move closer for a more precise sample.' : ''
  };

  // Median RGB in two small upper-cheek patches. This describes the captured
  // light at those pixels, never an intrinsic skin color or an identity signal.
  const r = Math.max(2, Math.min(16, Math.round(width * .042)));
  function sample(edge, nose, eye) {
    const coord = k => Math.round(.34 * p[edge][k] + .52 * p[nose][k] + .14 * eye[k]);
    const x = coord('x') - r,
      y = coord('y') - r,
      side = 2 * r + 1;
    if (x < 0 || y < 0 || x + side > canvas.width || y + side > canvas.height) return null;
    const rgba = canvas.getContext('2d').getImageData(x, y, side, side).data;
    const rgb = [[], [], []];
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < 224) continue;
      for (let c = 0; c < 3; c++) rgb[c].push(rgba[i + c]);
    }
    if (rgb[0].length < side * side / 2) return null;
    return rgb.map(channel => channel.sort((a, b) => a - b)[Math.floor(channel.length / 2)]);
  }
  let a, b;
  try {
    a = sample(2, 31, left);
    b = sample(13, 35, right);
  } catch {/* unreadable canvas */}
  if (!a || !b) return {
    ...result,
    caution: 'The cheek color could not be sampled.'
  };
  const brightness = rgb => .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
  const low = Math.min(brightness(a), brightness(b)),
    high = Math.max(brightness(a), brightness(b));
  if (low < 18 || high > 247 || high - low > 80) return {
    ...result,
    caution: 'Try even lighting to sample cheek color.'
  };
  if (high - low > 36 || low < 40 || high > 228) result.caution = 'Lighting may affect the color sample.';
  result.color = '#' + a.map((v, i) => Math.round((v + b[i]) / 2).toString(16).padStart(2, '0')).join('');
  return result;
};
