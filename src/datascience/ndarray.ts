/**
 * Unit 1: NumPy-equivalent Vectorized NDArray Engine
 * Backed by Float64Array with strided views, slicing, reshaping,
 * splitting/joining, sorting, searching, and statistical reductions.
 */

export class NDArray {
  readonly data: Float64Array;
  readonly shape: number[];
  readonly offset: number;
  readonly strides: number[];

  constructor(data: Float64Array, shape: number[], offset = 0, strides?: number[]) {
    this.data = data;
    this.shape = [...shape];
    this.offset = offset;
    this.strides = strides ? [...strides] : NDArray.computeStrides(shape);
  }

  static computeStrides(shape: number[]): number[] {
    const strides = new Array<number>(shape.length);
    let acc = 1;
    for (let i = shape.length - 1; i >= 0; i--) {
      strides[i] = acc;
      acc *= shape[i];
    }
    return strides;
  }

  get ndim(): number {
    return this.shape.length;
  }

  get size(): number {
    return this.shape.reduce((a, b) => a * b, 1);
  }

  get dtype(): string {
    return 'float64';
  }

  static from(values: number[] | number[][]): NDArray {
    if (values.length === 0) {
      return new NDArray(new Float64Array(0), [0]);
    }
    if (Array.isArray(values[0])) {
      const matrix = values as number[][];
      const rows = matrix.length;
      const cols = matrix[0].length;
      const flat = new Float64Array(rows * cols);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          flat[r * cols + c] = matrix[r][c] ?? 0;
        }
      }
      return new NDArray(flat, [rows, cols]);
    }
    const vec = values as number[];
    return new NDArray(Float64Array.from(vec), [vec.length]);
  }

  static zeros(shape: number[]): NDArray {
    const total = shape.reduce((a, b) => a * b, 1);
    return new NDArray(new Float64Array(total), shape);
  }

  static ones(shape: number[]): NDArray {
    const total = shape.reduce((a, b) => a * b, 1);
    const buf = new Float64Array(total);
    buf.fill(1);
    return new NDArray(buf, shape);
  }

  static arange(start: number, stop: number, step = 1): NDArray {
    const out: number[] = [];
    for (let v = start; step > 0 ? v < stop : v > stop; v += step) {
      out.push(v);
    }
    return NDArray.from(out);
  }

  static linspace(start: number, stop: number, num: number): NDArray {
    if (num <= 1) return NDArray.from([start]);
    const out = new Float64Array(num);
    const step = (stop - start) / (num - 1);
    for (let i = 0; i < num; i++) {
      out[i] = start + i * step;
    }
    return new NDArray(out, [num]);
  }

  private isContiguous(): boolean {
    const expected = NDArray.computeStrides(this.shape);
    return this.offset === 0 && expected.every((s, i) => s === this.strides[i]) && this.data.length === this.size;
  }

  toArrayFlat(): number[] {
    if (this.ndim === 1) {
      const out = new Array<number>(this.shape[0]);
      for (let i = 0; i < this.shape[0]; i++) {
        out[i] = this.data[this.offset + i * this.strides[0]];
      }
      return out;
    }
    if (this.ndim === 2) {
      const [rows, cols] = this.shape;
      const out = new Array<number>(rows * cols);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          out[r * cols + c] = this.data[this.offset + r * this.strides[0] + c * this.strides[1]];
        }
      }
      return out;
    }
    return Array.from(this.data.slice(this.offset, this.offset + this.size));
  }

  to2DArray(): number[][] {
    if (this.ndim !== 2) {
      throw new Error(`Expected 2D array, got ${this.ndim}D`);
    }
    const [rows, cols] = this.shape;
    const out: number[][] = [];
    for (let r = 0; r < rows; r++) {
      const row: number[] = [];
      for (let c = 0; c < cols; c++) {
        row.push(this.get(r, c));
      }
      out.push(row);
    }
    return out;
  }

  get(...indices: number[]): number {
    let idx = this.offset;
    for (let d = 0; d < indices.length; d++) {
      const pos = indices[d] < 0 ? this.shape[d] + indices[d] : indices[d];
      idx += pos * this.strides[d];
    }
    return this.data[idx];
  }

  set(value: number, ...indices: number[]): void {
    let idx = this.offset;
    for (let d = 0; d < indices.length; d++) {
      const pos = indices[d] < 0 ? this.shape[d] + indices[d] : indices[d];
      idx += pos * this.strides[d];
    }
    this.data[idx] = value;
  }

  /** Returns a shallow view sharing the underlying Float64Array buffer */
  view(): NDArray {
    return new NDArray(this.data, this.shape, this.offset, this.strides);
  }

  /** Returns an independent deep copy */
  copy(): NDArray {
    return new NDArray(Float64Array.from(this.toArrayFlat()), this.shape);
  }

  slice(start: number, end?: number): NDArray {
    const len = this.shape[0];
    const s = start < 0 ? Math.max(0, len + start) : Math.min(len, start);
    const e = end === undefined ? len : end < 0 ? Math.max(0, len + end) : Math.min(len, end);
    const newLen = Math.max(0, e - s);
    const newShape = [newLen, ...this.shape.slice(1)];
    return new NDArray(this.data, newShape, this.offset + s * this.strides[0], this.strides);
  }

  reshape(newShape: number[]): NDArray {
    const inferred = [...newShape];
    const negIdx = inferred.indexOf(-1);
    if (negIdx !== -1) {
      const known = inferred.reduce((a, b) => (b === -1 ? a : a * b), 1);
      inferred[negIdx] = this.size / known;
    }
    const targetSize = inferred.reduce((a, b) => a * b, 1);
    if (targetSize !== this.size) {
      throw new Error(`Cannot reshape size ${this.size} into [${inferred.join(', ')}]`);
    }
    const base = this.isContiguous() ? this.data : Float64Array.from(this.toArrayFlat());
    return new NDArray(base, inferred);
  }

  static concatenate(arrays: NDArray[], axis = 0): NDArray {
    if (arrays.length === 0) return NDArray.zeros([0]);
    if (axis === 0 && arrays[0].ndim === 1) {
      const total = arrays.reduce((acc, a) => acc + a.size, 0);
      const out = new Float64Array(total);
      let cursor = 0;
      for (const arr of arrays) {
        const flat = arr.toArrayFlat();
        out.set(flat, cursor);
        cursor += flat.length;
      }
      return new NDArray(out, [total]);
    }
    if (axis === 1 && arrays[0].ndim === 2) {
      const rows = arrays[0].shape[0];
      const totalCols = arrays.reduce((acc, a) => acc + a.shape[1], 0);
      const out = new Float64Array(rows * totalCols);
      for (let r = 0; r < rows; r++) {
        let colOffset = 0;
        for (const arr of arrays) {
          for (let c = 0; c < arr.shape[1]; c++) {
            out[r * totalCols + colOffset + c] = arr.get(r, c);
          }
          colOffset += arr.shape[1];
        }
      }
      return new NDArray(out, [rows, totalCols]);
    }
    const total = arrays.reduce((acc, a) => acc + a.size, 0);
    const out = new Float64Array(total);
    let cursor = 0;
    for (const arr of arrays) {
      const flat = arr.toArrayFlat();
      out.set(flat, cursor);
      cursor += flat.length;
    }
    return new NDArray(out, [total]);
  }

  split(sections: number): NDArray[] {
    if (this.ndim !== 1) throw new Error('split currently supports 1D arrays');
    const chunk = Math.ceil(this.shape[0] / sections);
    const parts: NDArray[] = [];
    for (let i = 0; i < this.shape[0]; i += chunk) {
      parts.push(this.slice(i, Math.min(i + chunk, this.shape[0])));
    }
    return parts;
  }

  add(other: NDArray | number): NDArray {
    const a = this.toArrayFlat();
    if (typeof other === 'number') {
      return new NDArray(Float64Array.from(a.map((v) => v + other)), this.shape);
    }
    const b = other.toArrayFlat();
    return new NDArray(Float64Array.from(a.map((v, i) => v + (b[i] ?? 0))), this.shape);
  }

  sub(other: NDArray | number): NDArray {
    const a = this.toArrayFlat();
    if (typeof other === 'number') {
      return new NDArray(Float64Array.from(a.map((v) => v - other)), this.shape);
    }
    const b = other.toArrayFlat();
    return new NDArray(Float64Array.from(a.map((v, i) => v - (b[i] ?? 0))), this.shape);
  }

  mul(other: NDArray | number): NDArray {
    const a = this.toArrayFlat();
    if (typeof other === 'number') {
      return new NDArray(Float64Array.from(a.map((v) => v * other)), this.shape);
    }
    const b = other.toArrayFlat();
    return new NDArray(Float64Array.from(a.map((v, i) => v * (b[i] ?? 1))), this.shape);
  }

  sort(descending = false): NDArray {
    const flat = this.toArrayFlat().sort((a, b) => (descending ? b - a : a - b));
    return NDArray.from(flat);
  }

  argsort(descending = false): number[] {
    const flat = this.toArrayFlat();
    return flat
      .map((val, idx) => ({ val, idx }))
      .sort((a, b) => (descending ? b.val - a.val : a.val - b.val))
      .map((item) => item.idx);
  }

  where(predicate: (val: number, idx: number) => boolean): number[] {
    const flat = this.toArrayFlat();
    const indices: number[] = [];
    for (let i = 0; i < flat.length; i++) {
      if (predicate(flat[i], i)) indices.push(i);
    }
    return indices;
  }

  sum(): number {
    return this.toArrayFlat().reduce((a, b) => a + b, 0);
  }

  mean(): number {
    const flat = this.toArrayFlat();
    return flat.length === 0 ? 0 : flat.reduce((a, b) => a + b, 0) / flat.length;
  }

  variance(ddof = 0): number {
    const flat = this.toArrayFlat();
    if (flat.length <= ddof) return 0;
    const m = this.mean();
    const sq = flat.reduce((acc, v) => acc + (v - m) ** 2, 0);
    return sq / (flat.length - ddof);
  }

  std(ddof = 0): number {
    return Math.sqrt(this.variance(ddof));
  }

  min(): number {
    const flat = this.toArrayFlat();
    return flat.length === 0 ? 0 : Math.min(...flat);
  }

  max(): number {
    const flat = this.toArrayFlat();
    return flat.length === 0 ? 0 : Math.max(...flat);
  }

  percentile(q: number): number {
    const sorted = this.toArrayFlat().sort((a, b) => a - b);
    if (sorted.length === 0) return 0;
    const pos = (q / 100) * (sorted.length - 1);
    const lower = Math.floor(pos);
    const upper = Math.ceil(pos);
    if (lower === upper) return sorted[lower];
    return sorted[lower] + (sorted[upper] - sorted[lower]) * (pos - lower);
  }

  median(): number {
    return this.percentile(50);
  }

  zscore(): NDArray {
    const m = this.mean();
    const s = this.std() || 1;
    return new NDArray(Float64Array.from(this.toArrayFlat().map((v) => (v - m) / s)), this.shape);
  }

  minmax(): NDArray {
    const lo = this.min();
    const hi = this.max();
    const span = hi - lo || 1;
    return new NDArray(Float64Array.from(this.toArrayFlat().map((v) => (v - lo) / span)), this.shape);
  }

  static pearsonCorr(a: NDArray, b: NDArray): number {
    const va = a.toArrayFlat();
    const vb = b.toArrayFlat();
    const n = Math.min(va.length, vb.length);
    if (n < 2) return 0;
    const ma = va.slice(0, n).reduce((x, y) => x + y, 0) / n;
    const mb = vb.slice(0, n).reduce((x, y) => x + y, 0) / n;
    let num = 0;
    let da = 0;
    let db = 0;
    for (let i = 0; i < n; i++) {
      const xa = va[i] - ma;
      const xb = vb[i] - mb;
      num += xa * xb;
      da += xa * xa;
      db += xb * xb;
    }
    const denom = Math.sqrt(da * db);
    return denom === 0 ? 0 : num / denom;
  }
}
