/** The first logical row in the window lives at 'head' in the texture.
 * Split a logical range only when it crosses the physical end. */
export function textureBands(head: number, rows: number, start = 0, end = rows) {
  const y = (head + start) % rows;
  const first = Math.min(rows - y, end - start);
  const bands = [{ start, y, rows: first }];
  if (start + first < end) bands.push({ start: start + first, y: 0, rows: end - start - first });
  return bands;
}

export type TextureWindow = { top: number; rows: number; head: number };

// In a sectioned page retain up to 3.5 viewports. Match the portfolio's
// 80 MiB RGBA8 limit for extra rows. Keep wide blur targets window-sized.
export function textureCapacity(width: number, height: number, padding: number, sections: boolean,
  pageRows: number, maxSize: number) {
  const budget = sections ? Math.floor(Math.min(3.5 * height, 20 * 1024 * 1024 / width)) : 0;
  return Math.min(Math.max(height + 2 * padding, budget), pageRows, maxSize);
}

// Keep a little room for wheel jitter behind the direction of travel.
function rowsBefore(previous: TextureWindow | undefined, first: number, spare: number) {
  if (!previous) return Math.floor(spare / 2);
  const behind = Math.round(spare / 8);
  return first < previous.top ? spare - behind : behind;
}

/** Limit the Gaussian passes to a padded viewport inside the larger page
 * texture. The first pass reads from the same circular rows as the page. */
export function blurWindow(source: TextureWindow, previous: TextureWindow | undefined,
  first: number, visible: number, padding: number): TextureWindow {
  const rows = visible + 2 * padding;
  if (rows >= source.rows) return source;
  const lastTop = source.top + source.rows - rows;
  const retained = previous && previous.rows === rows &&
    previous.top <= first && previous.top + rows >= first + visible;
  const desired = retained ? previous.top : first - rowsBefore(previous, first, rows - visible);
  const top = Math.max(source.top, Math.min(lastTop, desired));
  const head = (source.head + top - source.top) % source.rows;
  return previous?.top === top && previous.head === head && previous.rows === rows
    ? previous : { top, rows, head };
}

/** Work in backing pixels so a row has the same source coordinate when
 * scrolling either way, including at fractional device pixel ratios. */
export function textureWindow(
  previous: TextureWindow | undefined, y: number, visible: number, capacity: number,
  pageRows: number, fillWindow: boolean, sectionStart = 0,
) {
  const spare = capacity - visible;
  if (!spare) {
    const window = { top: y, rows: visible, head: 0 };
    return { window, bands: previous?.top === y ? [] : textureBands(0, visible) };
  }
  const first = Math.floor(y);
  const end = Math.ceil(y + visible);
  if (previous && first >= previous.top && end <= previous.top + previous.rows &&
      (!fillWindow || previous.rows === capacity)) {
    return { window: previous, bands: [] };
  }

  // A changing scene invalidates overscan. Upload just the visible pixels
  // unless the Gaussian kernel needs its neighbours. On the next scroll we
  // can extend this partial window without uploading those pixels again.
  if (!previous && !fillWindow) {
    const rows = Math.min(capacity, end - first);
    return { window: { top: first, rows, head: 0 }, bands: textureBands(0, capacity, 0, rows) };
  }

  const before = rowsBefore(previous, first, spare);
  const requested = Math.max(first - before, Math.min(first, sectionStart));
  const top = Math.max(0, end - capacity, Math.min(pageRows - capacity, requested));
  const bottom = top + capacity;
  if (!previous || top >= previous.top + previous.rows || bottom <= previous.top) {
    return { window: { top, rows: capacity, head: 0 }, bands: textureBands(0, capacity) };
  }

  // Keep the overlap in its original physical rows. Either side can wrap.
  const head = (previous.head + top - previous.top + capacity) % capacity;
  const bands = top < previous.top ? textureBands(head, capacity, 0, previous.top - top) : [];
  const retainedEnd = previous.top + previous.rows - top;
  if (retainedEnd < capacity) bands.push(...textureBands(head, capacity, retainedEnd));
  return { window: { top, rows: capacity, head }, bands };
}

// REPEAT joins the two physical bands. Clamp at the logical ends first
// so bilinear taps at the top of the page never see the bottom of the cache.
export const sampleWindow = `
uniform sampler2D uUnderlay;
uniform vec2 uUnderlayRows; // window top and first-section height in page pixels
vec4 sampleWindow(sampler2D source, vec2 uv, vec2 windowRows) {
  float row = clamp(uv.y * windowRows.y, 0.5, windowRows.y - 0.5);
  uv.y = (row + windowRows.x) / float(textureSize(source, 0).y);
  vec4 page = textureLod(source, uv, 0.0);
  float y = row + uUnderlayRows.x;
  // The foreground is premultiplied. The framebuffer's Y axis is opposite
  // the uploaded DOM's. Later Gaussian passes already include the artwork.
  if (uUnderlayRows.y > 0.0 && y < uUnderlayRows.y) {
    vec4 scene = textureLod(uUnderlay, vec2(uv.x, 1.0 - y / uUnderlayRows.y), 0.0);
    page += scene * (1.0 - page.a);
  }
  return page;
}
`;
