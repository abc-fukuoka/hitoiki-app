import sharp from 'sharp';

// node scripts/prepare-flight-panorama.mjs <single wide painting> <output.webp>
const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Pass an input painting and an output WebP path.');
const art = sharp(input).resize(2172, 724, {fit: 'cover'}).removeAlpha().toColourspace('srgb');
const [image, tone] = await Promise.all([
  art.clone().raw().toBuffer(),
  art.clone().blur(8).raw().toBuffer(),
]);
const sourceWidth = 2172, height = 724, width = 2006, overlap = sourceWidth - width;

// Route the join through similar colours in the two ends of this same painting.
// A narrow feather keeps fine detail, while a broader blend matches the light.
const left = Math.ceil(overlap * .15), right = overlap - left;
const parents = new Int16Array(height * overlap);
let previous = new Float64Array(overlap).fill(Infinity);
let current = new Float64Array(overlap);
for (let y = 0; y < height; y++) {
  current.fill(Infinity);
  for (let x = left; x <= right; x++) {
    const a = (y * sourceWidth + x) * 3, b = a + width * 3;
    let cost = 0;
    for (let c = 0; c < 3; c++) {
      cost += Math.abs(tone[a+c] - tone[b+c]) + .4 * Math.abs(image[a+c] - image[b+c]);
    }
    let parent = x;
    if (previous[x-1] + 1 < previous[parent]) parent = x-1;
    if (previous[x+1] + 1 < previous[parent] + (parent !== x ? 1 : 0)) parent = x+1;
    parents[y * overlap + x] = parent;
    current[x] = cost + (y ? previous[parent] + Math.abs(x-parent) : 0);
  }
  [current, previous] = [previous, current];
}
const seam = new Int16Array(height);
seam[height-1] = previous.indexOf(Math.min(...previous));
for (let y = height-1; y > 0; y--) seam[y-1] = parents[y * overlap + seam[y]];

function feather(t) {
  t = Math.max(0, Math.min(1, t));
  return t*t*(3-2*t);
}
const pixels = Buffer.alloc(width * height * 3);
const cut = Math.floor(width * .76); // Store the wrap inside uninterrupted brushwork.
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const a = (y * sourceWidth + x) * 3;
    const dest = (y * width + (x + width - cut) % width) * 3;
    if (x >= overlap) {
      image.copy(pixels, dest, a, a+3);
      continue;
    }
    const b = a + width * 3;
    const light = feather(x / (overlap-1));
    const detail = feather((x-seam[y]+8)/16);
    for (let c = 0; c < 3; c++) {
      const colour = tone[b+c]*(1-light) + tone[a+c]*light +
        (image[b+c]-tone[b+c])*(1-detail) + (image[a+c]-tone[a+c])*detail;
      pixels[dest+c] = Math.round(Math.max(0, Math.min(255, colour)));
    }
  }
  // Equal border samples also prevent a hairline at fractional display scales.
  const first = y * width * 3, last = first + (width-1)*3;
  for (let c = 0; c < 3; c++) {
    pixels[first+c] = pixels[last+c] = Math.round((pixels[first+c] + pixels[last+c])/2);
  }
}
await sharp(pixels, {raw: {width, height, channels: 3}}).webp({lossless: true, effort: 4}).toFile(output);
