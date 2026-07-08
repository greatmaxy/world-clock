#!/usr/bin/env python3
"""Generate the World Clock extension icons (16/48/128px PNGs).

Pure stdlib: draws a clock face on a warm-orange rounded square,
supersampled 4x for anti-aliasing. Palette matches the popup design
(#d97a33 accent, #fdfcfa background, #1f1c18 text).
"""
import math
import os
import struct
import zlib

ORANGE = (217, 122, 51, 255)   # d97a33
FACE = (253, 252, 250, 255)    # fdfcfa
DARK = (31, 28, 24, 255)       # 1f1c18
CLEAR = (0, 0, 0, 0)


def png_chunk(tag, data):
    chunk = tag + data
    return struct.pack('>I', len(data)) + chunk + struct.pack('>I', zlib.crc32(chunk) & 0xffffffff)


def write_png(path, size, pixels):
    raw = b''.join(
        b'\x00' + b''.join(struct.pack('4B', *px) for px in row)
        for row in pixels
    )
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n')
        f.write(png_chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)))
        f.write(png_chunk(b'IDAT', zlib.compress(raw, 9)))
        f.write(png_chunk(b'IEND', b''))


def seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def sample(x, y, s):
    c = s / 2.0
    # Rounded-square boundary
    corner = 0.22 * s
    dx = max(abs(x - c) - (c - corner), 0.0)
    dy = max(abs(y - c) - (c - corner), 0.0)
    if math.hypot(dx, dy) > corner:
        return CLEAR
    d = math.hypot(x - c, y - c)
    face_r = 0.335 * s
    if d <= face_r:
        # Hands at 10:10
        for angle, length, width in ((300, 0.17, 0.034), (60, 0.24, 0.028)):
            a = math.radians(angle)
            tip_x = c + length * s * math.sin(a)
            tip_y = c - length * s * math.cos(a)
            if seg_dist(x, y, c, c, tip_x, tip_y) <= width * s:
                return DARK
        if d <= 0.04 * s:           # hub
            return DARK
        if d >= face_r - 0.035 * s:  # rim
            return DARK
        return FACE
    return ORANGE


def make_icon(size, path):
    ss = 4
    big = size * ss
    rows = []
    for y in range(size):
        row = []
        for x in range(size):
            r = g = b = a = 0
            for sy in range(ss):
                for sx in range(ss):
                    pr, pg, pb, pa = sample(x * ss + sx + 0.5, y * ss + sy + 0.5, big)
                    r += pr * pa
                    g += pg * pa
                    b += pb * pa
                    a += pa
            n = ss * ss
            if a == 0:
                row.append((0, 0, 0, 0))
            else:
                row.append((round(r / a), round(g / a), round(b / a), round(a / n)))
        rows.append(row)
    write_png(path, size, rows)


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    for size in (16, 48, 128):
        make_icon(size, os.path.join(here, f'icon{size}.png'))
        print(f'wrote icon{size}.png')
