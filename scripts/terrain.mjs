import { fromFile } from "geotiff";
import { mkdirSync, writeFileSync } from "node:fs";
// PixelIsPoint, one arc second. West -38.7, east -38.25, north -12.70, south -13.05.
const out = [];
for (const s of [13, 14]) {
  const name = "Copernicus_DSM_COG_10_S" + s + "_00_W039_00_DEM";
  const file = await fromFile(".runtime/" + s + ".tif");
  const image = await file.getImage();
  if (
    image.getOrigin()[1] !== 1 - s ||
    image.getOrigin()[0] !== -39 ||
    image.getWidth() !== 3600 ||
    image.getHeight() !== 3600
  )
    throw Error(name);
  const [values] = await image.readRasters({
    window: [1080, s === 13 ? 2520 : 0, 2701, s === 13 ? 3600 : 181],
  });
  const buf = Buffer.alloc(values.length * 2);
  values.forEach((v, i) =>
    buf.writeInt16LE(
      Number.isFinite(v) && v >= -20 && v < 1000 ? Math.round(v * 10) : -32768,
      i * 2,
    ),
  );
  out.push(buf);
  await file.close();
}
mkdirSync("web/public", { recursive: true });
writeFileSync("web/public/salvador-dem.bin", Buffer.concat(out));
