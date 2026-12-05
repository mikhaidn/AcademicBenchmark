/** Solve A x = b by Gaussian elimination with partial pivoting. A and b are copied. */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < 1e-14) throw new Error("singular system");
    [M[c], M[p]] = [M[p]!, M[c]!];
    const piv = M[c]!;
    for (let r = c + 1; r < n; r++) {
      const row = M[r]!;
      const f = row[c]! / piv[c]!;
      if (f === 0) continue;
      for (let k = c; k <= n; k++) row[k]! -= f * piv[k]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r]![n]!;
    for (let k = r + 1; k < n; k++) s -= M[r]![k]! * x[k]!;
    x[r] = s / M[r]![r]!;
  }
  return x;
}

export const zeros = (n: number, m: number) => Array.from({ length: n }, () => new Array<number>(m).fill(0));
