#!/usr/bin/env python3
"""Perceptual near-duplicate scan for CaptureMoments photos.

Exact-hash checking (tools/check-photos.js) cannot catch the same photo
saved twice with a different crop/compression. This script compares every
pair of images with dHash + aHash fingerprints (16x16 each, 512 bits total).
A true near-duplicate scores very low (roughly < 60 differing bits); clearly
different photos score far higher. Requires Pillow: pip install pillow
"""
import itertools
import os
import sys

try:
    from PIL import Image
except ImportError:
    print("Pillow is not installed. Run: pip install pillow")
    sys.exit(2)

ROOT = os.path.join(os.path.dirname(__file__), "..", "public")
THRESHOLD = 60  # out of 512 bits; below this = near-duplicate


def dhash(path, size=16):
    img = Image.open(path).convert("L").resize((size + 1, size))
    px = list(img.getdata())
    bits = 0
    for y in range(size):
        for x in range(size):
            bits = (bits << 1) | (1 if px[y * (size + 1) + x] > px[y * (size + 1) + x + 1] else 0)
    return bits


def ahash(path, size=16):
    img = Image.open(path).convert("L").resize((size, size))
    px = list(img.getdata())
    avg = sum(px) / len(px)
    bits = 0
    for value in px:
        bits = (bits << 1) | (1 if value > avg else 0)
    return bits


def main():
    files = []
    for folder in ("photos", "occasions", "hero"):
        for dirpath, _dirs, names in os.walk(os.path.join(ROOT, folder)):
            for name in names:
                if name.lower().endswith((".jpg", ".jpeg")):
                    files.append(os.path.join(dirpath, name))
    files.sort()
    fingerprints = [(f, dhash(f), ahash(f)) for f in files]
    pairs = []
    for (f1, d1, a1), (f2, d2, a2) in itertools.combinations(fingerprints, 2):
        distance = bin(d1 ^ d2).count("1") + bin(a1 ^ a2).count("1")
        pairs.append((distance, os.path.relpath(f1, ROOT), os.path.relpath(f2, ROOT)))
    pairs.sort()
    near = [p for p in pairs if p[0] < THRESHOLD]
    print(f"Perceptual scan: {len(files)} images, {len(pairs)} pairs compared.")
    print(f"Closest pair distance: {pairs[0][0]}/512 bits ({pairs[0][1]} vs {pairs[0][2]}).")
    print(f"Near-duplicates (distance < {THRESHOLD}): {len(near)}")
    for distance, f1, f2 in near:
        print(f"  NEAR-DUPLICATE {distance}/512  {f1}  ~  {f2}")
    sys.exit(1 if near else 0)


if __name__ == "__main__":
    main()
