#!/usr/bin/env python3
"""
Dual-theme shadow-preserving vehicle cutout pipeline for Traccar SinoTrack.

Takes a matched light-studio render (on #FFFFFF) and dark-studio render (on #0D1422)
and outputs transparent WebP cutouts that preserve natural floor shadows without
white/gray edge halos on either theme, plus split-background QA sheets.
"""

import argparse
import os
import subprocess
import tempfile
from collections import deque

import numpy as np
from PIL import Image, ImageFilter


def dilate1(mask):
    p = np.pad(mask, 1, mode='constant', constant_values=False)
    return (
        p[:-2, :-2] | p[:-2, 1:-1] | p[:-2, 2:]
        | p[1:-1, :-2] | p[1:-1, 1:-1] | p[1:-1, 2:]
        | p[2:, :-2] | p[2:, 1:-1] | p[2:, 2:]
    )


def erode1(mask):
    p = np.pad(mask, 1, mode='constant', constant_values=False)
    return (
        p[:-2, :-2] & p[:-2, 1:-1] & p[:-2, 2:]
        & p[1:-1, :-2] & p[1:-1, 1:-1] & p[1:-1, 2:]
        & p[2:, :-2] & p[2:, 1:-1] & p[2:, 2:]
    )


def _fill_nearest_opaque_rgb(arr, opaque_mask):
    """Propagate deep opaque interior RGB outward so semi-transparent fringes never carry matte white."""
    h, w, _ = arr.shape
    filled = arr[:, :, :3].copy()
    valid = opaque_mask.copy()
    for _ in range(8):
        if np.all(valid):
            break
        acc = np.zeros((h, w, 3), dtype=np.float32)
        cnt = np.zeros((h, w), dtype=np.float32)
        p_rgb = np.pad(filled, ((1, 1), (1, 1), (0, 0)), mode='edge')
        p_val = np.pad(valid, ((1, 1), (1, 1)), mode='constant', constant_values=False)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ys = slice(1 + dy, 1 + dy + h)
                xs = slice(1 + dx, 1 + dx + w)
                m = p_val[ys, xs]
                acc += p_rgb[ys, xs] * m[:, :, None]
                cnt += m.astype(np.float32)
        update = (~valid) & (cnt > 0)
        if not np.any(update):
            break
        for c in range(3):
            filled[:, :, c] = np.where(update, acc[:, :, c] / np.maximum(cnt, 1.0), filled[:, :, c])
        valid = valid | update
    return filled


def decontaminate_light_to_universal(src_webp, out_webp):
    """Strip white studio matte from a -light.webp cutout so it renders identically on light and dark cards."""
    im = Image.open(src_webp).convert('RGBA')
    arr = np.array(im, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b, a_raw = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = (r + g + b) / 3.0
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = maxc - minc
    yy, _ = np.mgrid[0:h, 0:w]

    semi = (a_raw > 0.0) & (a_raw < 245.0)
    floor_shadow = semi & (yy >= int(h * 0.55)) & (sat <= 20.0) & (lum < 90.0)
    # Strip tiny WebP quantization specks outside the ground shadow
    arr[:, :, 3] = np.where((~floor_shadow) & (a_raw < 8.0), 0.0, a_raw)
    a_raw = arr[:, :, 3]
    semi = (a_raw > 0.0) & (a_raw < 245.0)
    silhouette_edge = semi & (~floor_shadow)

    # Recolor floor shadow to deep twilight ink while preserving smooth ground shadow alpha
    arr[:, :, 0] = np.where(floor_shadow, 6.0, arr[:, :, 0])
    arr[:, :, 1] = np.where(floor_shadow, 12.0, arr[:, :, 1])
    arr[:, :, 2] = np.where(floor_shadow, 24.0, arr[:, :, 2])

    deep_opaque = erode1(a_raw >= 250.0)
    if not np.any(deep_opaque):
        deep_opaque = a_raw >= 245.0
    nearest_rgb = _fill_nearest_opaque_rgb(arr, deep_opaque)
    a_norm = a_raw / 255.0
    strong_edge = silhouette_edge & (a_norm >= 0.35)
    faint_edge = silhouette_edge & (a_norm < 0.35)

    for c in range(3):
        decontam = np.clip((arr[:, :, c] - (1.0 - np.maximum(a_norm, 0.35)) * 255.0) / np.maximum(a_norm, 0.35), 0.0, 255.0)
        arr[:, :, c] = np.where(strong_edge, decontam, arr[:, :, c])
        arr[:, :, c] = np.where(faint_edge, nearest_rgb[:, :, c], arr[:, :, c])

    arr[:, :, 3] = np.where(faint_edge, a_raw * 0.75, arr[:, :, 3])
    arr[:, :, 3] = np.clip(arr[:, :, 3], 0.0, 255.0)

    out_im = Image.fromarray(arr.astype(np.uint8))
    out_im.save(out_webp, 'WEBP', quality=88, method=6)
    return out_im.size, os.path.getsize(out_webp)


def finalize_vision_png_to_webp(png_path, out_webp, width=560):
    """Apply interior-RGB edge decontamination and padded LANCZOS export on a Vision PNG."""
    im = Image.open(png_path).convert('RGBA')
    arr = np.array(im, dtype=np.float32)
    a_raw = arr[:, :, 3]

    # Zero out faint background specks
    a_clean = np.where(a_raw < 14.0, 0.0, a_raw)
    arr[:, :, 3] = a_clean

    # Decontaminate silhouette edge using deep 2px-eroded interior opaque RGB
    deep_opaque = erode1(erode1(a_clean >= 250.0))
    if not np.any(deep_opaque):
        deep_opaque = erode1(a_clean >= 245.0)
    nearest_rgb = _fill_nearest_opaque_rgb(arr, deep_opaque)

    edge_mask = (a_clean > 0.0) & (a_clean < 250.0)
    for c in range(3):
        arr[:, :, c] = np.where(edge_mask, nearest_rgb[:, :, c], arr[:, :, c])

    out_im = Image.fromarray(arr.astype(np.uint8))
    bbox = out_im.getbbox()
    if not bbox:
        raise RuntimeError(f'Empty Vision mask in {png_path}')
    trimmed = out_im.crop(bbox)
    pad = 14
    canvas = Image.new('RGBA', (trimmed.width + pad * 2, trimmed.height + pad * 2), (0, 0, 0, 0))
    canvas.paste(trimmed, (pad, pad), trimmed)

    th = round(canvas.height * (width / canvas.width))
    final_im = canvas.resize((width, th), Image.Resampling.LANCZOS)
    final_im.save(out_webp, 'WEBP', quality=92, method=6)
    return final_im.size, os.path.getsize(out_webp)


def extract_vision_cutout(src_path, out_webp, width=560):
    """Lift pure foreground subject via Apple Vision + interior-RGB decontamination (zero floor shadow bleed)."""
    swift_script = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lift-subject.swift')
    with tempfile.NamedTemporaryFile(suffix='.png', dir='/tmp', delete=False) as tmp:
        tmp_png = tmp.name
    try:
        env = os.environ.copy()
        env['CLANG_MODULE_CACHE_PATH'] = '/tmp/clang-modcache'
        env['HOME'] = '/tmp'
        subprocess.run(
            ['swift', '-module-cache-path', '/tmp/clang-modcache', swift_script, src_path, tmp_png],
            check=True,
            env=env,
        )
        return finalize_vision_png_to_webp(tmp_png, out_webp, width=width)
    finally:
        if os.path.exists(tmp_png):
            os.remove(tmp_png)


def extract_light_cutout(src_path, out_webp, qa_path, width=440, shadow_min=82):
    im = Image.open(src_path).convert('RGBA')
    arr = np.array(im, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = maxc - minc
    lum = (r + g + b) / 3.0
    yy, _ = np.mgrid[0:h, 0:w]

    # Protect bright interior metallic/white paint and headlight housings by keeping
    # upper BFS strict (#FFFFFF sky) and allowing floor shadow flood only below 58% Y.
    floor_y = int(h * 0.58)
    bg_upper = (lum >= 244.0) & (sat <= 12.0)
    bg_floor = (yy >= floor_y) & (lum >= float(shadow_min)) & (sat <= 9.0)
    bg_candidate = bg_upper | bg_floor

    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_candidate[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    is_floor_shadow = visited & (yy >= floor_y) & (lum < 248.0) & (sat <= 10.0)
    is_clear_bg = visited & (~is_floor_shadow)

    ring1 = dilate1(is_clear_bg) & (~visited)
    alpha = np.where(is_clear_bg, 0.0, 255.0)
    a_ring1 = np.where(sat < 22.0, np.clip((248.0 - lum) / 60.0, 0.12, 1.0) * 255.0, 230.0)
    alpha = np.where(ring1, a_ring1, alpha)

    # Convert studio floor shadow into translucent deep twilight ink (RGB 6, 12, 24)
    shadow_alpha = np.clip((248.0 - lum) / 185.0, 0.0, 1.0) * 165.0
    shadow_alpha *= np.clip((248.0 - lum) / 22.0, 0.0, 1.0)

    arr[:, :, 0] = np.where(is_floor_shadow, 6.0, arr[:, :, 0])
    arr[:, :, 1] = np.where(is_floor_shadow, 12.0, arr[:, :, 1])
    arr[:, :, 2] = np.where(is_floor_shadow, 24.0, arr[:, :, 2])
    alpha = np.where(is_floor_shadow, shadow_alpha, alpha)

    # Decontaminate semi-transparent non-shadow silhouette fringes against white studio backdrop
    silhouette_edge = ring1 & (~is_floor_shadow) & (alpha > 0.0) & (alpha < 245.0)
    if np.any(silhouette_edge):
        nearest_rgb = _fill_nearest_opaque_rgb(arr, alpha >= 245.0)
        a_norm = alpha / 255.0
        strong_edge = silhouette_edge & (a_norm >= 0.35)
        faint_edge = silhouette_edge & (a_norm < 0.35)
        for c in range(3):
            decontam = np.clip(
                (arr[:, :, c] - (1.0 - np.maximum(a_norm, 0.35)) * 255.0) / np.maximum(a_norm, 0.35),
                0.0,
                255.0,
            )
            arr[:, :, c] = np.where(strong_edge, decontam, arr[:, :, c])
            arr[:, :, c] = np.where(faint_edge, nearest_rgb[:, :, c], arr[:, :, c])
        alpha = np.where(faint_edge, alpha * 0.75, alpha)

    arr[:, :, 3] = np.clip(alpha, 0.0, 255.0)

    out_im = Image.fromarray(arr.astype(np.uint8))
    bbox = out_im.getbbox()
    trimmed = out_im.crop(bbox)
    pad = 10
    canvas = Image.new('RGBA', (trimmed.width + pad * 2, trimmed.height + pad * 2), (0, 0, 0, 0))
    canvas.paste(trimmed, (pad, pad), trimmed)

    th = round(canvas.height * (width / canvas.width))
    final_im = canvas.resize((width, th), Image.Resampling.LANCZOS)
    final_im.save(out_webp, 'WEBP', quality=86, method=6)

    if qa_path:
        qa = Image.new('RGBA', final_im.size, (255, 255, 255, 255))
        qa_arr = np.array(qa)
        qa_arr[:, width // 2 :, :3] = [234, 240, 248]
        qa = Image.fromarray(qa_arr)
        qa.alpha_composite(final_im)
        qa.convert('RGB').save(qa_path)

    return final_im.size, os.path.getsize(out_webp)


def extract_dark_cutout(src_path, out_webp, qa_path, width=440, bg_tol=15.0):
    im = Image.open(src_path).convert('RGBA')
    arr = np.array(im, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    yy, xx = np.mgrid[0:h, 0:w]

    # Sample uniform studio corners dynamically
    corners = np.concatenate([
        arr[:18, :18, :3].reshape(-1, 3),
        arr[:18, -18:, :3].reshape(-1, 3),
        arr[-18:, :18, :3].reshape(-1, 3),
        arr[-18:, -18:, :3].reshape(-1, 3),
    ])
    bg = np.median(corners, axis=0)
    bg_lum = float(bg.mean())

    dist = np.sqrt((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2)
    lum = (r + g + b) / 3.0
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    # Sky-only BFS stopping cleanly at opaque dark tires and dark lower sills
    bg_sky = (dist <= float(bg_tol)) & (b >= bg[2] - 9.0) & (r <= bg[0] + 16.0)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if bg_sky[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bg_sky[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_sky[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    # Protect opaque tire rubber centered around detected silver alloy wheels
    rim_front = (yy > h * 0.62) & (yy < h * 0.90) & (xx > w * 0.35) & (xx < w * 0.62) & (lum > 95) & (sat < 35)
    rim_rear = (yy > h * 0.48) & (yy < h * 0.78) & (xx > w * 0.72) & (xx < w * 0.95) & (lum > 95) & (sat < 35)
    fy, fx = np.where(rim_front)
    ry, rx = np.where(rim_rear)
    in_tires = np.zeros((h, w), dtype=bool)
    if len(fy) > 20:
        fc = (float(fy.mean()), float(fx.mean()))
        in_tires |= (((yy - fc[0]) / (h * 0.088)) ** 2 + ((xx - fc[1]) / (w * 0.058)) ** 2) <= 1.0
    if len(ry) > 20:
        rc = (float(ry.mean()), float(rx.mean()))
        in_tires |= (((yy - rc[0]) / (h * 0.076)) ** 2 + ((xx - rc[1]) / (w * 0.047)) ** 2) <= 1.0

    # Connected non-tire dark floor contact shadow (darker than studio backdrop)
    floor_y = int(h * 0.58)
    bg_shadow_cand = (~visited) & (~in_tires) & (yy >= floor_y) & (lum < bg_lum - 0.5) & (r <= b + 3.0)
    shadow_mask = np.zeros((h, w), dtype=bool)
    sq = deque()
    sy, sx = np.where(dilate1(visited) & bg_shadow_cand)
    for yi, xi in zip(sy, sx):
        shadow_mask[yi, xi] = True
        sq.append((int(yi), int(xi)))
    while sq:
        cy, cx = sq.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not shadow_mask[ny, nx] and bg_shadow_cand[ny, nx]:
                shadow_mask[ny, nx] = True
                sq.append((ny, nx))

    ring1 = dilate1(visited) & (~visited) & (~shadow_mask)
    alpha = np.where(visited, 0.0, 255.0)
    a_ring1 = np.where(dist <= (bg_tol + 15.0), np.clip((dist - (bg_tol - 2.0)) / 17.0, 0.14, 1.0) * 255.0, 255.0)
    alpha = np.where(ring1, a_ring1, alpha)

    shadow_alpha = np.clip((bg_lum - lum) / max(bg_lum - 5.0, 8.0), 0.0, 1.0) * 185.0
    sh_im = Image.fromarray(shadow_alpha.astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius=3.5))
    shadow_alpha_smooth = np.array(sh_im, dtype=np.float32)

    arr[:, :, 0] = np.where(shadow_mask, 0.0, arr[:, :, 0])
    arr[:, :, 1] = np.where(shadow_mask, 0.0, arr[:, :, 1])
    arr[:, :, 2] = np.where(shadow_mask, 0.0, arr[:, :, 2])
    alpha = np.where(shadow_mask, shadow_alpha_smooth, alpha)
    arr[:, :, 3] = np.clip(alpha, 0.0, 255.0)

    out_im = Image.fromarray(arr.astype(np.uint8))
    bbox = out_im.getbbox()
    trimmed = out_im.crop(bbox)
    pad = 10
    canvas = Image.new('RGBA', (trimmed.width + pad * 2, trimmed.height + pad * 2), (0, 0, 0, 0))
    canvas.paste(trimmed, (pad, pad), trimmed)

    th = round(canvas.height * (width / canvas.width))
    final_im = canvas.resize((width, th), Image.Resampling.LANCZOS)
    final_im.save(out_webp, 'WEBP', quality=86, method=6)

    if qa_path:
        qa = Image.new('RGBA', final_im.size, (13, 20, 34, 255))
        qa_arr = np.array(qa)
        qa_arr[:, width // 2 :, :3] = [22, 32, 51]
        qa = Image.fromarray(qa_arr)
        qa.alpha_composite(final_im)
        qa.convert('RGB').save(qa_path)

    return final_im.size, os.path.getsize(out_webp)


def main():
    parser = argparse.ArgumentParser(description='Extract dual-theme vehicle WebP cutouts with soft contact shadows.')
    parser.add_argument('--id', required=True, help='Vehicle catalog id (e.g. honda-city-2017-gray)')
    parser.add_argument('--light', required=True, help='Path to light studio source render (#FFFFFF backdrop)')
    parser.add_argument('--dark', required=True, help='Path to dark studio source render (#0D1422 backdrop)')
    parser.add_argument('--out-dir', default='public/vehicles', help='Output directory for WebPs')
    parser.add_argument('--qa-dir', default='', help='Optional directory for split-backdrop QA sheets')
    parser.add_argument('--width', type=int, default=440, help='Target output width in px')
    parser.add_argument('--light-shadow-min', type=int, default=82, help='Min luminance (0-255) for lower studio shadow BFS')
    parser.add_argument('--dark-bg-tol', type=float, default=15.0, help='Euclidean RGB tolerance around dark studio corners')
    args = parser.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    if args.qa_dir:
        os.makedirs(args.qa_dir, exist_ok=True)

    light_out = os.path.join(args.out_dir, f'{args.id}-light.webp')
    dark_out = os.path.join(args.out_dir, f'{args.id}-dark.webp')
    light_qa = os.path.join(args.qa_dir, f'qa_{args.id}_light.png') if args.qa_dir else ''
    dark_qa = os.path.join(args.qa_dir, f'qa_{args.id}_dark.png') if args.qa_dir else ''

    lsz, lbytes = extract_light_cutout(args.light, light_out, light_qa, args.width, args.light_shadow_min)
    dsz, dbytes = extract_dark_cutout(args.dark, dark_out, dark_qa, args.width, args.dark_bg_tol)
    print(f'{args.id}: light={lsz} ({lbytes} B), dark={dsz} ({dbytes} B)')


if __name__ == '__main__':
    main()
