// Fastest top-10 word frequency: byte-level scan, tiered exact counting.
// Code authored by Gemini Neon high; assembled and tested by Muse.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function main() {
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

  const files = readdirSync(inDir);
  let inName = '';
  for (let i = 0; i < files.length; i++) {
    if (files[i].endsWith('.in')) {
      inName = files[i];
      break;
    }
  }
  if (!inName) return;

  const inPath = join(inDir, inName);
  const outPath = join(outDir, inName.slice(0, -3) + '.out');

  const buf = readFileSync(inPath);
  const n = buf.length;
  const data = new Uint8Array(buf.buffer, buf.byteOffset, n);

  function writeOutput(content) {
    try {
      writeFileSync(outPath, content);
    } catch {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(outPath, content);
    }
  }

  let end = n;
  while (end > 0 && data[end - 1] <= 32) end--;
  if (end === 0) {
    writeOutput('');
    return;
  }

  let lastStart = end;
  while (lastStart > 0 && data[lastStart - 1] > 32) lastStart--;
  const safeEnd = lastStart;

  const SEED1 = ((Math.random() * 0x100000000) | 0) ^ 0x9e3779b9;
  const SEED2 = ((Math.random() * 0x100000000) | 0) ^ 0x85ebca6b;
  const MUL1 = (((Math.random() * 0x100000000) | 0) | 0x40100401) & ~0x20080200;
  const MUL2 = (((Math.random() * 0x100000000) | 0) | 0x10400105) & ~0x08200082;

  // Tier 1: len 1..3 direct table
  const c3 = new Int32Array(27483);

  // Tier 2: len 4..6 open-addressing hash table
  let t6Cap = 65536;
  let t6Mask = t6Cap - 1;
  let t6Limit = t6Cap >>> 1;
  let t6Size = 0;
  let t6Keys = new Int32Array(t6Cap);
  let t6Cnt = new Int32Array(t6Cap);

  // Tier 3: len 7..12 open-addressing hash table
  let t12Cap = 65536;
  let t12Mask = t12Cap - 1;
  let t12Limit = t12Cap >>> 1;
  let t12Size = 0;
  let t12K1 = new Int32Array(t12Cap);
  let t12K2 = new Int32Array(t12Cap);
  let t12Cnt = new Int32Array(t12Cap);

  // Tier 4: len >= 13 open-addressing hash table
  let tLongCap = 4096;
  let tLongMask = tLongCap - 1;
  let tLongLimit = tLongCap >>> 1;
  let tLongSize = 0;
  let tLongOff = new Int32Array(tLongCap);
  let tLongLen = new Int32Array(tLongCap);
  let tLongHash = new Int32Array(tLongCap);
  let tLongCnt = new Int32Array(tLongCap);

  function resize6() {
    const oldKeys = t6Keys;
    const oldCnt = t6Cnt;
    const oldCap = t6Cap;
    const newCap = oldCap << 1;
    const newMask = newCap - 1;
    const newKeys = new Int32Array(newCap);
    const newCnt = new Int32Array(newCap);
    for (let i = 0; i < oldCap; i++) {
      const k = oldKeys[i];
      if (k !== 0) {
        const h = Math.imul(k ^ SEED1, MUL1);
        let slot = (h ^ (h >>> 15)) & newMask;
        while (newKeys[slot] !== 0) slot = (slot + 1) & newMask;
        newKeys[slot] = k;
        newCnt[slot] = oldCnt[i];
      }
    }
    t6Keys = newKeys;
    t6Cnt = newCnt;
    t6Cap = newCap;
    t6Mask = newMask;
    t6Limit = newCap >>> 1;
  }

  function add6(k1) {
    const h = Math.imul(k1 ^ SEED1, MUL1);
    let slot = (h ^ (h >>> 15)) & t6Mask;
    while (true) {
      const cur = t6Keys[slot];
      if (cur === k1) {
        t6Cnt[slot]++;
        return;
      }
      if (cur === 0) {
        t6Keys[slot] = k1;
        t6Cnt[slot] = 1;
        if (++t6Size >= t6Limit) resize6();
        return;
      }
      slot = (slot + 1) & t6Mask;
    }
  }

  function resize12() {
    const oldK1 = t12K1;
    const oldK2 = t12K2;
    const oldCnt = t12Cnt;
    const oldCap = t12Cap;
    const newCap = oldCap << 1;
    const newMask = newCap - 1;
    const newK1 = new Int32Array(newCap);
    const newK2 = new Int32Array(newCap);
    const newCnt = new Int32Array(newCap);
    for (let i = 0; i < oldCap; i++) {
      const k1 = oldK1[i];
      if (k1 !== 0) {
        const k2 = oldK2[i];
        const h = Math.imul(k1 ^ SEED1, MUL1) ^ Math.imul(k2 ^ SEED2, MUL2);
        let slot = (h ^ (h >>> 15)) & newMask;
        while (newK1[slot] !== 0) slot = (slot + 1) & newMask;
        newK1[slot] = k1;
        newK2[slot] = k2;
        newCnt[slot] = oldCnt[i];
      }
    }
    t12K1 = newK1;
    t12K2 = newK2;
    t12Cnt = newCnt;
    t12Cap = newCap;
    t12Mask = newMask;
    t12Limit = newCap >>> 1;
  }

  function add12(k1, k2) {
    const h = Math.imul(k1 ^ SEED1, MUL1) ^ Math.imul(k2 ^ SEED2, MUL2);
    let slot = (h ^ (h >>> 15)) & t12Mask;
    while (true) {
      const c1 = t12K1[slot];
      if (c1 === k1 && t12K2[slot] === k2) {
        t12Cnt[slot]++;
        return;
      }
      if (c1 === 0) {
        t12K1[slot] = k1;
        t12K2[slot] = k2;
        t12Cnt[slot] = 1;
        if (++t12Size >= t12Limit) resize12();
        return;
      }
      slot = (slot + 1) & t12Mask;
    }
  }

  function resizeLong() {
    const oldOff = tLongOff;
    const oldLen = tLongLen;
    const oldHash = tLongHash;
    const oldCnt = tLongCnt;
    const oldCap = tLongCap;
    const newCap = oldCap << 1;
    const newMask = newCap - 1;
    const newOff = new Int32Array(newCap);
    const newLen = new Int32Array(newCap);
    const newHash = new Int32Array(newCap);
    const newCnt = new Int32Array(newCap);
    for (let i = 0; i < oldCap; i++) {
      const len = oldLen[i];
      if (len !== 0) {
        const h = oldHash[i];
        let slot = h & newMask;
        while (newLen[slot] !== 0) slot = (slot + 1) & newMask;
        newOff[slot] = oldOff[i];
        newLen[slot] = len;
        newHash[slot] = h;
        newCnt[slot] = oldCnt[i];
      }
    }
    tLongOff = newOff;
    tLongLen = newLen;
    tLongHash = newHash;
    tLongCnt = newCnt;
    tLongCap = newCap;
    tLongMask = newMask;
    tLongLimit = newCap >>> 1;
  }

  function addLong(start, wlen, h) {
    let slot = h & tLongMask;
    while (true) {
      const elen = tLongLen[slot];
      if (elen === 0) {
        tLongOff[slot] = start;
        tLongLen[slot] = wlen;
        tLongHash[slot] = h;
        tLongCnt[slot] = 1;
        if (++tLongSize >= tLongLimit) resizeLong();
        return;
      }
      if (elen === wlen && tLongHash[slot] === h) {
        const eoff = tLongOff[slot];
        if (
          data[start + wlen - 1] === data[eoff + wlen - 1] &&
          data[start] === data[eoff]
        ) {
          let eq = true;
          if (wlen < 64) {
            for (let j = 1, endJ = wlen - 1; j < endJ; j++) {
              if (data[start + j] !== data[eoff + j]) {
                eq = false;
                break;
              }
            }
          } else {
            eq = buf.compare(buf, eoff, eoff + wlen, start, start + wlen) === 0;
          }
          if (eq) {
            tLongCnt[slot]++;
            return;
          }
        }
      }
      slot = (slot + 1) & tLongMask;
    }
  }

  function processWord(start, wend) {
    const wlen = wend - start;
    if (wlen <= 6) {
      let k1 = 0;
      for (let p = start; p < wend; p++) k1 = (k1 << 5) | (data[p] - 96);
      if (wlen <= 3) c3[k1]++;
      else add6(k1);
    } else if (wlen <= 12) {
      let k1 = 0;
      for (let p = start; p < start + 6; p++) k1 = (k1 << 5) | (data[p] - 96);
      let k2 = 0;
      for (let p = start + 6; p < wend; p++) k2 = (k2 << 5) | (data[p] - 96);
      add12(k1, k2);
    } else {
      let k1 = 0;
      for (let p = start; p < start + 6; p++) k1 = (k1 << 5) | (data[p] - 96);
      let k2 = 0;
      for (let p = start + 6; p < start + 12; p++) k2 = (k2 << 5) | (data[p] - 96);
      let h = Math.imul(k1 ^ SEED1, MUL1) ^ Math.imul(k2 ^ SEED2, MUL2);
      for (let p = start + 12; p < wend; p++) {
        h = Math.imul(h ^ data[p], MUL1);
      }
      h ^= h >>> 16;
      h = Math.imul(h, 0x85ebca6b);
      h ^= h >>> 13;
      addLong(start, wlen, h);
    }
  }

  let i = 0;
  outer: while (i < safeEnd) {
    let b = data[i];
    while (b <= 32) {
      if (++i >= safeEnd) break outer;
      b = data[i];
    }
    const start = i;
    let k1 = b - 96;
    b = data[++i];
    if (b <= 32) { c3[k1]++; i++; continue; }
    k1 = (k1 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { c3[k1]++; i++; continue; }
    k1 = (k1 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { c3[k1]++; i++; continue; }

    k1 = (k1 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add6(k1); i++; continue; }
    k1 = (k1 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add6(k1); i++; continue; }
    k1 = (k1 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add6(k1); i++; continue; }

    let k2 = b - 96;
    b = data[++i];
    if (b <= 32) { add12(k1, k2); i++; continue; }
    k2 = (k2 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add12(k1, k2); i++; continue; }
    k2 = (k2 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add12(k1, k2); i++; continue; }
    k2 = (k2 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add12(k1, k2); i++; continue; }
    k2 = (k2 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add12(k1, k2); i++; continue; }
    k2 = (k2 << 5) | (b - 96);
    b = data[++i];
    if (b <= 32) { add12(k1, k2); i++; continue; }

    let h = Math.imul(k1 ^ SEED1, MUL1) ^ Math.imul(k2 ^ SEED2, MUL2);
    do {
      h = Math.imul(h ^ b, MUL1);
      b = data[++i];
    } while (b > 32);
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    addLong(start, i - start, h);
    i++;
  }

  processWord(lastStart, end);

  const decBuf = Buffer.allocUnsafe(12);
  function decode1(k) {
    let idx = 6;
    while (k > 0) {
      decBuf[--idx] = (k & 31) + 96;
      k >>>= 5;
    }
    return decBuf.toString('latin1', idx, 6);
  }

  function decode2(k1, k2) {
    let idx = 12;
    while (k2 > 0) {
      decBuf[--idx] = (k2 & 31) + 96;
      k2 >>>= 5;
    }
    decBuf[--idx] = (k1 & 31) + 96; k1 >>>= 5;
    decBuf[--idx] = (k1 & 31) + 96; k1 >>>= 5;
    decBuf[--idx] = (k1 & 31) + 96; k1 >>>= 5;
    decBuf[--idx] = (k1 & 31) + 96; k1 >>>= 5;
    decBuf[--idx] = (k1 & 31) + 96; k1 >>>= 5;
    decBuf[--idx] = (k1 & 31) + 96;
    return decBuf.toString('latin1', idx, 12);
  }

  function packFirst6(w) {
    const l = w.length;
    const m = l < 6 ? l : 6;
    let k = 0;
    for (let j = 0; j < m; j++) {
      k = (k << 5) | (w.charCodeAt(j) - 96);
    }
    if (m < 6) k <<= (6 - m) * 5;
    return k;
  }

  function cmpBufWord(off, wlen, word) {
    const m = wlen < word.length ? wlen : word.length;
    for (let j = 0; j < m; j++) {
      const diff = data[off + j] - word.charCodeAt(j);
      if (diff !== 0) return diff;
    }
    return wlen - word.length;
  }

  const topWords = new Array(10);
  const topCounts = new Int32Array(10);
  let topLen = 0;
  let minCnt = 0;
  let worstK1 = 0x3fffffff;

  function insertTop(word, cnt) {
    if (topLen === 10) {
      if (cnt < minCnt) return;
      if (cnt === minCnt && word >= topWords[9]) return;
    }
    let pos = topLen < 10 ? topLen++ : 9;
    while (pos > 0) {
      const pc = topCounts[pos - 1];
      if (cnt < pc || (cnt === pc && word >= topWords[pos - 1])) break;
      topCounts[pos] = pc;
      topWords[pos] = topWords[pos - 1];
      pos--;
    }
    topCounts[pos] = cnt;
    topWords[pos] = word;
    if (topLen === 10) {
      minCnt = topCounts[9];
      worstK1 = packFirst6(topWords[9]);
    }
  }

  for (let k = 1; k <= 27482; k++) {
    const cnt = c3[k];
    if (cnt === 0) continue;
    if (topLen === 10) {
      if (cnt < minCnt) continue;
      if (cnt === minCnt) {
        const aligned = k < 32 ? k << 25 : k < 1024 ? k << 20 : k << 15;
        if (aligned > worstK1) continue;
      }
    }
    insertTop(decode1(k), cnt);
  }

  if (t6Size > 0) {
    for (let j = 0; j < t6Cap; j++) {
      const cnt = t6Cnt[j];
      if (cnt === 0) continue;
      if (topLen === 10) {
        if (cnt < minCnt) continue;
        if (cnt === minCnt) {
          const k = t6Keys[j];
          const aligned = k < 0x100000 ? k << 10 : k < 0x2000000 ? k << 5 : k;
          if (aligned > worstK1) continue;
        }
      }
      insertTop(decode1(t6Keys[j]), cnt);
    }
  }

  if (t12Size > 0) {
    for (let j = 0; j < t12Cap; j++) {
      const cnt = t12Cnt[j];
      if (cnt === 0) continue;
      if (topLen === 10) {
        if (cnt < minCnt) continue;
        if (cnt === minCnt && t12K1[j] > worstK1) continue;
      }
      insertTop(decode2(t12K1[j], t12K2[j]), cnt);
    }
  }

  if (tLongSize > 0) {
    for (let j = 0; j < tLongCap; j++) {
      const cnt = tLongCnt[j];
      if (cnt === 0) continue;
      if (topLen === 10) {
        if (cnt < minCnt) continue;
        if (cnt === minCnt && cmpBufWord(tLongOff[j], tLongLen[j], topWords[9]) >= 0) continue;
      }
      const off = tLongOff[j];
      insertTop(buf.toString('latin1', off, off + tLongLen[j]), cnt);
    }
  }

  let out = '';
  for (let j = 0; j < topLen; j++) {
    out += topWords[j] + ' ' + topCounts[j] + '\n';
  }
  writeOutput(out);
}

main();
// Entry: node main.ts (Node.js 22, standard library only).
