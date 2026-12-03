import sharp from 'sharp';
const src = process.argv[2], out = process.argv[3];
const [l, t, w, h] = process.argv.slice(4, 8).map(Number);
await sharp(src).extract({ left: l, top: t, width: w, height: h }).resize({ width: Math.min(w * 2, 1400) }).toFile(out);
console.log('wrote', out);
