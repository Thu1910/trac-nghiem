// Tìm lưới ô của bảng (đường kẻ ngang/dọc) trên ảnh xám. gray: Uint8Array w*h (0 = đen)
// Trả về { rows: [[y0,y1],...], cols: [[x0,x1],...] } hoặc null nếu không thấy bảng.
export function findGrid(gray, w, h) {
  const dark = (v) => v < 150;
  const lineRuns = (count, len, total) => {
    const out = [];
    let start = -1;
    for (let i = 0; i < total; i++) {
      const isLine = count(i) > len * 0.5;
      if (isLine && start < 0) start = i;
      if (!isLine && start >= 0) { out.push([start, i - 1]); start = -1; }
    }
    if (start >= 0) out.push([start, total - 1]);
    return out;
  };
  const rowCount = (y) => { let n = 0; for (let x = 0; x < w; x++) if (dark(gray[y * w + x])) n++; return n; };
  // đường kẻ dọc: chỉ xét trong vùng bảng (giữa đường ngang đầu và cuối)
  const hLines = lineRuns(rowCount, w, h);
  if (hLines.length < 3) return null;
  const top = hLines[0][0];
  const bottom = hLines[hLines.length - 1][1];
  const colCount = (x) => { let n = 0; for (let y = top; y <= bottom; y++) if (dark(gray[y * w + x])) n++; return n; };
  const vLines = lineRuns(colCount, bottom - top + 1, w);
  if (vLines.length < 3) return null;
  const between = (lines, min) => {
    const out = [];
    for (let i = 0; i < lines.length - 1; i++) {
      const a = lines[i][1] + 1;
      const b = lines[i + 1][0] - 1;
      if (b - a >= min) out.push([a, b]);
    }
    return out;
  };
  const rows = between(hLines, 6);
  const cols = between(vLines, 6);
  if (rows.length < 2 || cols.length < 2) return null;
  return { rows, cols };
}

// Khung bao quanh phần chữ trong ô (bỏ 4px sát viền). null nếu ô trống.
export function inkBox(gray, w, [y0, y1], [x0, x1]) {
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1, n = 0;
  for (let y = y0 + 4; y <= y1 - 4; y++) {
    for (let x = x0 + 4; x <= x1 - 4; x++) {
      if (gray[y * w + x] < 150) {
        n++;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (n < 6) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}
