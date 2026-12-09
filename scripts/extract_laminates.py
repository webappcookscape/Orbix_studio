"""Extract laminates catalog (code, name, finish, kind, hex, 128x128 JPEG texture)
from Merino, Mikasa, and Greenlam PDF catalogues in C:\\Users\\aravi\\Downloads\\laminates.
"""
import os
import re
import io
import sys
import json
import base64
import argparse
import subprocess
import numpy as np
import pypdfium2
from PIL import Image

PDF_FOLDER = r"C:\Users\aravi\Downloads\laminates"
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH_DIR = r"C:\Users\aravi\.gemini\antigravity\brain\33d7f617-7513-4460-b171-8e8475d7bb43\scratch\laminate_extract"

CATALOGS = [
    {
        "brand": "Merino",
        "filename": "Merino-Laminates-Play-E-Catalogue-2027.pdf",
        "scale": 1.6,
        "start_page": 25,   # Skip covers/index tables
        "end_page": 101,
        "prefix": "MRN",
        "default_rate": 68,
    },
    {
        "brand": "Mikasa",
        "filename": "Mikasa-Laminates-E-Catalogue.pdf",
        "scale": 2.0,
        "start_page": 6,
        "end_page": 88,
        "prefix": "MKS",
        "default_rate": 72,
    },
    {
        "brand": "Greenlam",
        "filename": "Greenlam Edition 2023-2025.pdf",
        "scale": 2.2,
        "start_page": 7,
        "end_page": 85,
        "prefix": "GLM",
        "default_rate": 66,
    },
]

CODE_LINE_RE = re.compile(
    r'^(?:P[1-4]\s+)?(\d{3,5})\s*([A-Z0-9\-\+\s]{1,14})?$'
)
VALID_SUFFIX_TOKENS = {
    'PU', 'RH', 'SH', 'STK', 'HGL', 'HDG', 'NDG', '1-IDG', 'SGL', 'NGL', 'MR', 'MR+', 'TM',
    'SUD', 'CNY', 'TRC', 'JUP', 'PWD', 'RSO', 'MES', 'V', 'NL', 'DW', 'BRK', 'VNR', 'LNN',
    'SF', 'SFM', 'MT', 'MTX', 'GLS', 'GL', 'AF', 'AG', 'CH', 'CL', 'GR', 'LF', 'FNW',
    'VX', 'TX', 'W', 'S', 'M', 'A', 'B', 'C', 'P2', 'P3', 'ST', 'PL', 'FL', 'DX', 'SM',
    'PR', 'DR', 'LV', 'VN', 'WD', 'WR', 'SL', 'GT', 'AR', 'CR', 'MS', 'SK', 'VR', 'TN',
    'CLG', 'UNI', 'EXT', 'INT', 'FR', 'AB', 'HS', 'ES', 'PG', 'RF', 'SV', 'OR', 'AL',
    'BR', 'GRN', 'GRD', 'LNR', 'HRZ', 'IMP', 'GMS', 'FLT', 'DZL', 'FB', 'FK', 'FT',
}

WOOD_WORDS = (
    'oak', 'walnut', 'teak', 'pine', 'elm', 'wenge', 'mahogany', 'maple', 'ash',
    'beech', 'birch', 'cherry', 'cedar', 'timber', 'wood', 'anegre', 'sapele',
    'acacia', 'hickory', 'willow', 'noce', 'larch', 'chestnut', 'cane', 'bamboo',
    'sequoia', 'cypress', 'sycamore', 'ebony', 'rosewood', 'palisander', 'sheesham',
    'burl', 'driftwood', 'veneer', 'meranti', 'sal', 'poplar', 'alder', 'spruce'
)
METAL_WORDS = (
    'brass', 'copper', 'gold', 'silver', 'steel', 'bronze', 'metal', 'chrome',
    'titanium', 'aluminium', 'aluminum', 'champagne', 'pewter', 'iron', 'nickel', 'zinc'
)
GLOSS_WORDS = ('gloss', 'acrylic', 'mirror', 'lacquer')
GLOSS_SUFFIXES = ('HGL', 'HDG', 'SGL', 'NGL', 'PU', 'GLS', 'AGL', 'MGL')


PS_OCR_SCRIPT = r'''
param([string]$InputDir, [string]$OutJson)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like "IAsyncOperation*" })[0]
function Await($op, $t) { $asTask.MakeGenericMethod($t).Invoke($null, @($op)).GetAwaiter().GetResult() }
$ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$results = @{}
$files = Get-ChildItem -Path $InputDir -Filter "*.png" | Sort-Object Name
foreach ($f in $files) {
  $sf = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f.FullName)) ([Windows.Storage.StorageFile])
  $st = Await ($sf.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($st)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = Await ($ocr.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
  $st.Dispose()
  $lines = @()
  foreach ($ln in $res.Lines) {
    $words = @($ln.Words)
    if ($words.Count -eq 0) { continue }
    $minX = 999999; $minY = 999999; $maxX = 0; $maxY = 0
    foreach ($w in $words) {
      $r = $w.BoundingRect
      if ($r.X -lt $minX) { $minX = $r.X }
      if ($r.Y -lt $minY) { $minY = $r.Y }
      if (($r.X + $r.Width) -gt $maxX) { $maxX = $r.X + $r.Width }
      if (($r.Y + $r.Height) -gt $maxY) { $maxY = $r.Y + $r.Height }
    }
    $lines += @{
      text = $ln.Text
      x = [math]::Round($minX, 1)
      y = [math]::Round($minY, 1)
      w = [math]::Round(($maxX - $minX), 1)
      h = [math]::Round(($maxY - $minY), 1)
    }
  }
  $results[$f.Name] = $lines
}
$results | ConvertTo-Json -Depth 4 | Set-Content -Path $OutJson -Encoding UTF8
'''


def clean_suffix(raw_suf):
    if not raw_suf:
        return ''
    s = raw_suf.upper().strip()
    s = s.replace('1-IDG', 'HDG').replace('NDG', 'HDG').replace('[E', '').replace('(E', '').replace('(D', '')
    toks = [re.sub(r'[^A-Z0-9+]', '', t) for t in s.split()]
    kept = []
    for t in toks:
        if not t:
            continue
        if t in ('1-IDG', 'NDG'):
            t = 'HDG'
        elif t == '5UD':
            t = 'SUD'
        elif t == 'H6L':
            t = 'HGL'
        elif t == 'S6L':
            t = 'SGL'
        elif t == 'N6L':
            t = 'NGL'
        if t in VALID_SUFFIX_TOKENS:
            if t not in ('P2', 'P3'):
                kept.append(t)
    return ' '.join(kept[:3])


def parse_code_line(txt):
    t = txt.strip()
    # Ignore obvious page numbers, dimensions, phone numbers
    if re.search(r'\d+\s*[x×]\s*\d+', t, re.I):
        return None
    if re.match(r'^\d{1,3}$', t):
        return None
    m = re.match(r'^(?:[PO][1-4]\s+)?(\d{3,5})\s*(.*)$', t)
    if not m:
        return None
    num = m.group(1)
    rest = (m.group(2) or '').strip()
    # Require either >=4 digits OR a valid finish suffix for 3-digit codes (like 101 HDG, 265 CNY)
    suf = clean_suffix(rest)
    if len(num) == 3 and not suf:
        return None
    if len(num) == 4 and (1990 <= int(num) <= 2035) and not suf:
        return None
    # Strip trailing noise in rest to see if it's mostly non-code prose
    if rest and not suf and len(rest.split()) > 3:
        return None
    code = f"{num} {suf}".strip() if suf else num
    return num, suf, code


def clean_name(raw_name):
    if not raw_name:
        return ''
    n = raw_name.strip()
    # Strip trailing OCR icon artifacts like " O", " (D O", " [E", " P2", " P3", " P8", " PIO", " New"
    n = re.sub(r'\s*[\(\[]?[DO0E]\s*$', '', n)
    n = re.sub(r'\s+(?:P[1-9]|P10|PIO|NEW|New|V|E|O)\b(?:\s+[EO])*\s*$', '', n)
    n = re.sub(r'\s*\|.*$', '', n).strip(' .,-|')
    if len(n) < 2 or len(n) > 48:
        return ''
    if re.match(r'^\d+(\s+\d+)*$', n):
        return ''
    if re.search(r'(back to index|exclusively available|merino|greenlam|mikasa|catalogue|thickness|application|representative)', n, re.I):
        return ''
    return n


def classify_kind(name, suf):
    nm_l = (name or '').lower()
    sf_u = (suf or '').upper()
    if any(k in sf_u.split() for k in GLOSS_SUFFIXES) or any(w in nm_l for w in GLOSS_WORDS):
        return 'gloss'
    if any(w in nm_l for w in METAL_WORDS) or 'MTL' in sf_u:
        return 'metallic'
    if any(w in nm_l for w in WOOD_WORDS) or any(k in sf_u.split() for k in ('PWD', 'FNW', 'VNR', 'GRN')):
        return 'wood'
    return 'solid'


def estimate_page_bg(arr):
    h, w, _ = arr.shape
    samples = np.vstack([
        arr[8:24, 8:24].reshape(-1, 3),
        arr[8:24, max(0, w - 24):w - 8].reshape(-1, 3),
        arr[max(0, h - 24):h - 8, 8:24].reshape(-1, 3),
    ])
    return np.median(samples, axis=0)


def crop_swatch_above(arr, bg_col, lx, ly, lw):
    h, w, _ = arr.shape
    # Sample column well inside the swatch above the code text (avoid QR code near lx-40..lx)
    probe_x = int(min(w - 20, max(15, lx + max(28, min(90, lw * 0.6)))))
    start_y = int(max(10, ly - 10))

    # Walk upward from just above the caption until we exit page background into the panel
    def is_bg(px):
        return np.linalg.norm(px.astype(np.float32) - bg_col) < 15.0

    y_bot = None
    for y in range(start_y, max(8, start_y - 95), -1):
        # Check 3-pixel horizontal strip to avoid hitting stray specks
        patch = arr[y, max(0, probe_x - 8):min(w, probe_x + 9)].mean(axis=0)
        if not is_bg(patch):
            y_bot = y
            break
    if y_bot is None:
        return None, None

    # Walk further upward while inside continuous swatch (stop at border/background or 240px max)
    y_top = y_bot
    bg_streak = 0
    for y in range(y_bot, max(8, y_bot - 260), -1):
        patch = arr[y, max(0, probe_x - 8):min(w, probe_x + 9)].mean(axis=0)
        if is_bg(patch):
            bg_streak += 1
            if bg_streak >= 4:
                y_top = y + bg_streak
                break
        else:
            bg_streak = 0
            y_top = y

    panel_h = y_bot - y_top
    if panel_h < 55:
        return None, None

    mid_y = (y_top + y_bot) // 2
    x_left = probe_x
    bg_streak = 0
    for x in range(probe_x, max(4, probe_x - 220), -1):
        if is_bg(arr[mid_y, x]):
            bg_streak += 1
            if bg_streak >= 4:
                x_left = x + bg_streak
                break
        else:
            bg_streak = 0
            x_left = x

    x_right = probe_x
    bg_streak = 0
    for x in range(probe_x, min(w - 4, probe_x + 320)):
        if is_bg(arr[mid_y, x]):
            bg_streak += 1
            if bg_streak >= 4:
                x_right = x - bg_streak
                break
        else:
            bg_streak = 0
            x_right = x

    if (x_right - x_left) < 50:
        return None, None

    # Inset cleanly to eliminate border anti-aliasing or icon overlays
    ix0 = int(x_left + 10)
    ix1 = int(x_right - 10)
    iy0 = int(y_top + 10)
    iy1 = int(y_bot - 10)
    if (ix1 - ix0) < 32 or (iy1 - iy0) < 32:
        return None, None

    crop = arr[iy0:iy1, ix0:ix1]
    med = np.median(crop.reshape(-1, 3), axis=0).astype(int)
    std_val = float(crop.reshape(-1, 3).std())
    # Reject accidental blank paper/canvas crops when std is tiny AND color is near-identical to page background
    if std_val < 1.5 and np.linalg.norm(med.astype(np.float32) - bg_col) < 12.0:
        return None, None
    hex_col = f"#{med[0]:02X}{med[1]:02X}{med[2]:02X}"

    # Center-crop to square up to 160x160 then resize to 128x128 JPEG for crisp texture
    ch, cw, _ = crop.shape
    side = min(ch, cw, 200)
    sy = max(0, (ch - side) // 2)
    sx = max(0, (cw - side) // 2)
    sq = Image.fromarray(crop[sy:sy + side, sx:sx + side]).resize((128, 128), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    sq.save(buf, format='JPEG', quality=74, optimize=True)
    b64 = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode('ascii')
    return hex_col, b64


def extract_all(sample_only=False):
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    ps_path = os.path.join(SCRATCH_DIR, "win_ocr_batch.ps1")
    with open(ps_path, "w", encoding="utf-8") as f:
        f.write(PS_OCR_SCRIPT)

    all_items = []
    all_textures = {}
    seen_brand_code = set()

    for cat in CATALOGS:
        brand = cat["brand"]
        pdf_path = os.path.join(PDF_FOLDER, cat["filename"])
        b_dir = os.path.join(SCRATCH_DIR, brand.lower())
        os.makedirs(b_dir, exist_ok=True)

        doc = pypdfium2.PdfDocument(pdf_path)
        n_pages = len(doc)
        if sample_only:
            page_indices = [p - 1 for p in [cat["start_page"] + 5, cat["start_page"] + 25] if p - 1 < n_pages]
            for old_f in os.listdir(b_dir):
                if old_f.endswith('.png'):
                    os.remove(os.path.join(b_dir, old_f))
        else:
            page_indices = list(range(cat["start_page"] - 1, min(n_pages, cat["end_page"])))

        def is_valid_png(fp):
            if not os.path.exists(fp) or os.path.getsize(fp) < 2048:
                return False
            try:
                with Image.open(fp) as im:
                    im.load()
                return True
            except Exception:
                return False

        missing_indices = [idx for idx in page_indices if not is_valid_png(os.path.join(b_dir, f"p_{idx+1:03d}.png"))]
        print(f"[{brand}] Rendering {len(missing_indices)}/{len(page_indices)} missing pages at {cat['scale']}x...", flush=True)
        for idx in missing_indices:
            out_png = os.path.join(b_dir, f"p_{idx+1:03d}.png")
            doc[idx].render(scale=cat["scale"]).to_pil().convert("RGB").save(out_png)
        doc.close()

        ocr_json = os.path.join(SCRATCH_DIR, f"{brand.lower()}_ocr.json")
        if sample_only or not os.path.exists(ocr_json):
            print(f"[{brand}] Running Windows OCR...", flush=True)
            subprocess.run(
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps_path, "-InputDir", b_dir, "-OutJson", ocr_json],
                check=True,
            )
        else:
            print(f"[{brand}] Reusing cached {ocr_json}", flush=True)
        with open(ocr_json, "r", encoding="utf-8-sig") as jf:
            ocr_map = json.load(jf)

        brand_count = 0
        for img_name, lines in sorted(ocr_map.items()):
            if not isinstance(lines, list) or not lines:
                continue
            img_path = os.path.join(b_dir, img_name)
            arr = np.array(Image.open(img_path).convert("RGB"))
            bg_col = estimate_page_bg(arr)

            # Sort lines top-to-bottom, left-to-right
            lines_sorted = sorted(lines, key=lambda l: (round(l["y"] / 12), l["x"]))
            for i, ln in enumerate(lines_sorted):
                parsed = parse_code_line(ln["text"])
                if not parsed:
                    continue
                num, suf, raw_code = parsed
                # Look for name line right below ln
                name_val = ''
                best_dy = 9999
                for j in range(len(lines_sorted)):
                    if i == j:
                        continue
                    cand = lines_sorted[j]
                    dy = cand["y"] - ln["y"]
                    dx = abs(cand["x"] - ln["x"])
                    if 4 <= dy <= max(48, ln["h"] * 3.0) and dx <= 160 and dy < best_dy:
                        if parse_code_line(cand["text"]):
                            continue
                        cn = clean_name(cand["text"])
                        if cn:
                            best_dy = dy
                            name_val = cn
                if not name_val:
                    continue

                hex_col, b64 = crop_swatch_above(arr, bg_col, ln["x"], ln["y"], ln["w"])
                if not hex_col or not b64:
                    continue

                full_code = f"{cat['prefix']} {raw_code}"
                key = (brand, full_code)
                if key in seen_brand_code:
                    continue
                seen_brand_code.add(key)

                kind = classify_kind(name_val, suf)
                rate = 92 if kind == 'gloss' else (74 if kind == 'wood' else (86 if kind == 'metallic' else cat["default_rate"]))
                all_items.append({
                    "code": full_code,
                    "rawCode": raw_code,
                    "brand": brand,
                    "name": f"{name_val}" + (f" ({suf})" if suf else ""),
                    "title": name_val,
                    "finish": suf or kind.capitalize(),
                    "hex": hex_col,
                    "kind": kind,
                    "rate": rate,
                    "hasTex": True,
                })
                all_textures[full_code] = b64
                brand_count += 1

        print(f"[{brand}] Extracted {brand_count} verified swatches with textures.")

    if sample_only:
        print("\nSample extracted items:")
        for it in all_items[:15]:
            print(" ", {k: v for k, v in it.items() if k != "hasTex"})
        print(f"Total sample swatches: {len(all_items)}")
    else:
        write_outputs(all_items, all_textures)


def write_outputs(all_items, all_textures):
    cat_path = os.path.join(ROOT_DIR, "orbix-laminates-catalog.js")
    tex_path = os.path.join(ROOT_DIR, "orbix-laminate-textures.js")

    cat_js = (
        "/* Auto-generated Branded Laminates Catalog (Merino, Mikasa, Greenlam) — Orbix Studio */\n"
        "(function (root) {\n"
        "  'use strict';\n"
        "  var BRAND_LAMINATES = " + json.dumps(all_items, ensure_ascii=False) + ";\n"
        "  root.ORBIX_BRAND_LAMINATES = BRAND_LAMINATES;\n"
        "  if (Array.isArray(root.LAMINATES)) {\n"
        "    var seen = Object.create(null);\n"
        "    root.LAMINATES.forEach(function (l) { if (l && l.code) seen[l.code] = true; });\n"
        "    BRAND_LAMINATES.forEach(function (l) {\n"
        "      if (l && l.code && !seen[l.code]) {\n"
        "        seen[l.code] = true;\n"
        "        root.LAMINATES.push(l);\n"
        "      }\n"
        "    });\n"
        "  } else {\n"
        "    root.LAMINATES = BRAND_LAMINATES.slice();\n"
        "  }\n"
        "})(typeof window !== 'undefined' ? window : globalThis);\n"
    )
    with open(cat_path, "w", encoding="utf-8") as f:
        f.write(cat_js)

    tex_js = (
        "/* Auto-generated Lazy-Loaded Branded Laminate Swatch Textures (Merino, Mikasa, Greenlam) */\n"
        "(function (root) {\n"
        "  'use strict';\n"
        "  root.ORBIX_LAMINATE_TEXTURES = Object.assign(root.ORBIX_LAMINATE_TEXTURES || {}, "
        + json.dumps(all_textures, ensure_ascii=False)
        + ");\n"
        "})(typeof window !== 'undefined' ? window : globalThis);\n"
    )
    with open(tex_path, "w", encoding="utf-8") as f:
        f.write(tex_js)

    print(f"Wrote {cat_path}: {len(all_items)} items ({os.path.getsize(cat_path)//1024} KB)")
    print(f"Wrote {tex_path}: {len(all_textures)} textures ({os.path.getsize(tex_path)//1024} KB)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample", action="store_true")
    args = ap.parse_args()
    extract_all(sample_only=args.sample)
