import { samples, terrain, type Point, type Route } from "../../src/routing";

// Mapzen Terrarium, Web Mercator, pixel centres. Interpolate across tile edges.
const zoom = 12,
  side = 256,
  world = side * 2 ** zoom;
const tileKey = (x: number, y: number) =>
  Math.floor(x / side) + "/" + Math.floor(y / side);
function pixels([lat, lon]: Point) {
  const x = ((lon + 180) / 360) * world - 0.5;
  const y =
    ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * world -
    0.5;
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j;
  return [
    [i, j, (1 - a) * (1 - b)],
    [i + 1, j, a * (1 - b)],
    [i, j + 1, (1 - a) * b],
    [i + 1, j + 1, a * b],
  ];
}
const cache = new Map<string, Uint8ClampedArray>();
async function download(key: string, signal: AbortSignal) {
  const cached = cache.get(key);
  if (cached) return cached;
  const res = await fetch(
    "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" +
      zoom +
      "/" +
      key +
      ".png",
    { signal },
  );
  if (!res.ok) throw Error("Elevação indisponível");
  const image = await createImageBitmap(await res.blob(), {
    colorSpaceConversion: "none",
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const context = canvas.getContext("2d");
    if (!context || image.width !== side || image.height !== side)
      throw Error("Bloco inválido");
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, side, side).data;
    if (cache.size >= 40) cache.delete(cache.keys().next().value!);
    cache.set(key, data);
    return data;
  } finally {
    image.close();
  }
}

let salvadorGrid: Int16Array | undefined;
export async function measure(routes: Route[], cancel: AbortSignal) {
  cancel.throwIfAborted();
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(18000)]);
  if (
    routes.every((r) =>
      r.path.every(
        ([lat, lon]) =>
          lat <= -12.7 && lat > -13.05 && lon >= -38.7 && lon < -38.25,
      ),
    )
  ) {
    try {
      if (!salvadorGrid) {
        const res = await fetch(
          (process.env.NEXT_PUBLIC_PAGES_PATH || "") + "/salvador-dem.bin",
          { signal },
        );
        if (res.ok) {
          const grid = new Int16Array(await res.arrayBuffer());
          if (grid.length === 1621 * 1261) salvadorGrid = grid;
        }
      }
      const grid = salvadorGrid;
      if (grid)
        return {
          local: true,
          measured: routes.map((r) => ({
            ...r,
            terrain: terrain(r.path, grid),
          })),
        };
    } catch {
      signal.throwIfAborted();
    }
  }
  const keys = new Set<string>();
  for (const r of routes) {
    for (const p of samples(r.path)?.points ?? []) {
      for (const [x, y] of pixels(p)) keys.add(tileKey(x, y));
    }
  }
  const tiles = new Map<string, Uint8ClampedArray>();
  const queue = Array.from(keys);
  let incomplete = false;
  let failures = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        cancel.throwIfAborted();
        if (signal.aborted || failures >= 4) {
          incomplete = true;
          return;
        }
        const key = queue.pop()!;
        try {
          tiles.set(key, await download(key, signal));
        } catch {
          cancel.throwIfAborted();
          // Missing blocks invalidate only profiles that actually use them.
          failures++;
          incomplete = true;
          if (signal.aborted) return;
        }
      }
    }),
  );
  cancel.throwIfAborted();
  if (incomplete && !tiles.size) throw Error("Elevação indisponível");
  function height(p: Point) {
    let h = 0;
    for (const [x, y, weight] of pixels(p)) {
      if (weight === 0) continue;
      const tile = tiles.get(tileKey(x, y));
      const i = 4 * ((y % side) * side + (x % side));
      if (!tile || tile[i + 3] !== 255) return null;
      const value = tile[i] * 256 + tile[i + 1] + tile[i + 2] / 256 - 32768;
      if (value < -500 || value > 9000) return null;
      h += value * weight;
    }
    return h;
  }
  return {
    local: false,
    incomplete,
    measured: routes.map((r) => ({ ...r, terrain: terrain(r.path, height) })),
  };
}
