"""Ubah region halaman PDF menjadi teks bermarkup (tanpa merender PDF).

Markup yang dihasilkan (dipahami komponen RichText di aplikasi):
  **tebal**          kata bercetak tebal di tengah kalimat biasa
  ^{x}               pangkat / superskrip
  {{frac:a|b}}       pecahan a/b
  | a | b |          tabel (pipe table, baris pertama header bila bukan angka)
  ![gambar](path)    gambar (hanya untuk soal figural, SVG dari grafik vektor)
"""
import re, os
import pymupdf

BOLD_FONT = re.compile(r'Bold|Black|Heavy|SemiBold', re.I)
NOISE = re.compile(r'^(Soal\s+\d+(\s*·)?|PDF\s*#\s*\d+|\d+\s*/\s*\d+|Download aplikasinya|jadiasn|Lanjut halaman berikutnya.*)$')
JAWABANMU = re.compile(r'Jawabanmu\s*:.*$|Kalimat jembatanmu\s*:.*$|Aturannya\s*:\s*[._…]*$')


def _spans(page, clip):
    out = []
    d = page.get_text('dict', clip=clip, flags=pymupdf.TEXT_PRESERVE_WHITESPACE)
    for b in d['blocks']:
        for li, l in enumerate(b.get('lines', [])):
            for s in l['spans']:
                t = s['text']
                if not t.strip():
                    # simpan spasi sebagai pemisah
                    continue
                x0, y0, x1, y1 = s['bbox']
                if not clip.intersects(pymupdf.Rect(s['bbox'])): continue
                cy = (y0 + y1) / 2
                if cy < clip.y0 or cy > clip.y1: continue
                out.append({'t': t, 'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1, 'size': s['size'],
                            'sup': bool(s['flags'] & 1), 'bold': bool(BOLD_FONT.search(s['font'])),
                            'cy': cy})
    return out


def _esc_cell(s):
    return s.replace('|', '\\|').strip()


def _find_fracs(spans):
    """Pasangan pembilang-penyebut: span tepat di atas span lain, saling tumpang-tindih horizontal."""
    used = set(); fr = []
    for i, a in enumerate(spans):
        if i in used: continue
        for j, b in enumerate(spans):
            if j == i or j in used: continue
            if abs(a['size'] - b['size']) > 0.6: continue
            gap = b['y0'] - a['y1']
            if not (-4.5 <= gap <= 0.35 * a['size']): continue
            ca = (a['x0'] + a['x1']) / 2; cb = (b['x0'] + b['x1']) / 2
            w = max(a['x1'] - a['x0'], b['x1'] - b['x0'])
            if abs(ca - cb) > 0.25 * w + 2: continue
            # harus ada teks biasa (lebih besar) di baris yang sama di sekitarnya
            mid = (a['y1'] + b['y0']) / 2
            ctx = [s for k, s in enumerate(spans) if k not in (i, j) and s['y0'] < mid < s['y1']
                   and ((a['x0'] - 40 <= s['x1'] <= a['x0'] + 2) or (a['x1'] - 2 <= s['x0'] <= a['x1'] + 40))]
            if not ctx and not re.search(r'[×÷+\-−]', a['t'] + b['t']): continue
            if not re.search(r'\d', a['t'] + b['t']): continue
            if len(a['t'].strip()) > 18 or len(b['t'].strip()) > 18: continue
            if not re.fullmatch(r'[\d.,\s×x+\-−÷()]+', a['t'].strip() + b['t'].strip()): continue
            strong = bool(re.search(r'[×÷]', a['t'] + b['t'])) and a['bold'] and b['bold'] and gap <= 0.35 * a['size']
            if not strong and ctx and a['size'] > max(c['size'] for c in ctx) - 0.3 and not a['sup']: continue
            if not strong and ctx and not a['sup'] and gap > 1.0: continue
            if not ctx and gap > 0.35 * a['size']: continue
            used.update((i, j))
            a['sup'] = False; b['sup'] = False
            fr.append((i, j))
            break
    return fr


SHORT_CELL = re.compile(r'^[\w?.,\-–−+×÷/:() ]{1,12}$')


def _find_grid(spans, opt_marks):
    """Tabel = kumpulan sel pendek yang tersusun dalam kolom & baris sejajar (≥2×2)."""
    def in_opt_row(c):
        return any(abs(c['cy'] - y) < 4 and c['x0'] >= x - 1 for x, y in opt_marks)
    cand = [c for c in spans if SHORT_CELL.match(c['t'].strip()) and not re.fullmatch(r'[A-E]', c['t'].strip())
            and not in_opt_row(c) and not c.get('frac')]
    if len(cand) < 4: return None
    # baris
    cand.sort(key=lambda c: (c['cy'], c['x0']))
    rows = []
    for c in cand:
        if rows and abs(rows[-1][0]['cy'] - c['cy']) < 5: rows[-1].append(c)
        else: rows.append([c])
    # kolom (pusat x)
    cols = []
    for c in sorted(cand, key=lambda c: (c['x0'] + c['x1']) / 2):
        cx = (c['x0'] + c['x1']) / 2
        if cols and cx - cols[-1]['cx'] < 14: cols[-1]['m'].append(c); cols[-1]['cx'] = (cols[-1]['cx'] + cx) / 2
        else: cols.append({'cx': cx, 'm': [c]})
    good_cols = [col for col in cols if len(col['m']) >= 2]
    if len(good_cols) < 2: return None
    keep = {id(c) for col in good_cols for c in col['m']}
    rows = [[c for c in r if id(c) in keep] for r in rows]
    rows = [r for r in rows if len(r) >= 2]
    if len(rows) < 2: return None
    # ambil blok baris berurutan yang berdekatan
    blocks = [[rows[0]]]
    for r in rows[1:]:
        if r[0]['cy'] - blocks[-1][-1][0]['cy'] < 45: blocks[-1].append(r)
        else: blocks.append([r])
    blk = max(blocks, key=lambda b: sum(len(r) for r in b))
    if len(blk) < 2: return None
    # susun matriks berdasarkan kolom
    centers = sorted({round(next(col['cx'] for col in good_cols if c in col['m'])) for r in blk for c in r})
    grid = []
    for r in blk:
        row = [''] * len(centers); cells = []
        for c in r:
            cx = next(col['cx'] for col in good_cols if c in col['m'])
            k = min(range(len(centers)), key=lambda i: abs(centers[i] - cx))
            row[k] = (row[k] + ' ' + c['t'].strip()).strip(); cells.append(c)
        grid.append((row, cells))
    vals = [v for row, _ in grid for v in row if v]
    if len(vals) < 4: return None
    numeric = [v for v in vals if re.fullmatch(r'[-−]?[\d.,]+|[?xXyY]', v)]
    if len(numeric) < 0.6 * len(vals): return None
    return grid


def _lines_from_spans(spans):
    spans = sorted(spans, key=lambda s: (s['cy'], s['x0']))
    lines = []
    for s in spans:
        placed = False
        for l in lines[-3:]:
            if abs(l['cy'] - s['cy']) < max(4, 0.45 * s['size']) and not (s['x0'] > l['x1'] + 60 and l['solo']):
                l['parts'].append(s); l['x1'] = max(l['x1'], s['x1']); l['x0'] = min(l['x0'], s['x0'])
                placed = True; break
        if not placed:
            lines.append({'cy': s['cy'], 'parts': [s], 'x0': s['x0'], 'x1': s['x1'], 'solo': False})
    for l in lines:
        l['parts'].sort(key=lambda p: p['x0'])
        l['text'] = ' '.join(p['t'].strip() for p in l['parts'])
        l['y0'] = min(p['y0'] for p in l['parts']); l['y1'] = max(p['y1'] for p in l['parts'])
    return lines


def _split_columns(lines):
    """Pisahkan potongan yang berjauhan secara horizontal (mis. tabel di kiri, soal di kanan)."""
    out = []
    for l in lines:
        cur = [l['parts'][0]]
        for p in l['parts'][1:]:
            if p['x0'] - cur[-1]['x1'] > 40:
                out.append(cur); cur = [p]
            else:
                cur.append(p)
        out.append(cur)
    res = []
    for parts in out:
        res.append({'parts': parts, 'x0': parts[0]['x0'], 'x1': parts[-1]['x1'],
                    'cy': sum(p['cy'] for p in parts) / len(parts),
                    'y0': min(p['y0'] for p in parts), 'y1': max(p['y1'] for p in parts),
                    'text': ' '.join(p['t'].strip() for p in parts)})
    return res


def _render_line(parts):
    """Gabungkan span menjadi teks bermarkup (tebal campuran, pangkat)."""
    weights = set(p['bold'] for p in parts if not p['sup'])
    nb = sum(len(p['t'].strip()) for p in parts if p['bold']); na = sum(len(p['t'].strip()) for p in parts) or 1
    mixed = len(weights) > 1 and nb / na < 0.5  # tebal hanya bila menonjolkan sebagian kecil kalimat
    s = ''; prev = None
    for p in parts:
        t = p['t']
        if p.get('frac'):
            piece = p['frac']
        elif p['sup']:
            piece = '^{' + t.strip() + '}'
        else:
            piece = t
            if mixed and p['bold'] and t.strip() and not re.fullmatch(r'\s*[A-E][.)]?\s*|\s*\d{1,2}[.)]?\s*', t):
                lead = len(t) - len(t.lstrip()); trail = len(t) - len(t.rstrip())
                piece = t[:lead] + '**' + t.strip() + '**' + (t[len(t) - trail:] if trail else '')
        if prev is not None and not p['sup'] and not s.endswith((' ', '(')) and not piece.startswith((' ', ',', '.', ')', ':', ';')):
            if p['x0'] - prev['x1'] > 1.5: s += ' '
        s += piece; prev = p
    s = re.sub(r'\*\*\s*\*\*', ' ', s)
    s = re.sub(r'[ \u00a0]+', ' ', s)
    return s.strip()


def region_markup(page, rect, figures=False, img_dir=None, img_name=None, img_url=None):
    """Kembalikan (markup, daftar_gambar)."""
    clip = pymupdf.Rect(rect)
    spans = [s for s in _spans(page, clip) if not NOISE.match(s['t'].strip())]
    images = []
    fig_rects = []
    if figures:
        fig_rects = _figure_clusters(page, clip)
        spans = [s for s in spans if not any(pymupdf.Rect(s['x0'], s['y0'], s['x1'], s['y1']).intersects(f) for f in fig_rects)]
    # pecahan
    for i, j in _find_fracs(spans):
        a, b = spans[i], spans[j]
        a['frac'] = '{{frac:' + a['t'].strip() + '|' + b['t'].strip() + '}}'
        a['cy'] = (a['y0'] + b['y1']) / 2
        b['drop'] = True
    spans = [s for s in spans if not s.get('drop')]
    # gabungkan superskrip ke baris induknya: samakan cy dengan span sebelah
    for s in spans:
        if s['sup']:
            near = [o for o in spans if not o['sup'] and o['x1'] <= s['x0'] + 2 and abs(o['cy'] - s['cy']) < o['size']]
            if near: s['cy'] = max(near, key=lambda o: o['x1'])['cy']
    opt_marks = [(s['x0'], s['cy']) for s in spans if re.fullmatch(r'[A-E]', s['t'].strip()) and s['bold']]
    grid = _find_grid(spans, opt_marks)
    blocks = []  # (y, x, markup)
    if grid:
        ids = {id(c) for _, cells in grid for c in cells}
        spans = [x for x in spans if id(x) not in ids]
        rows = [[_esc_cell(v) for v in row] for row, _ in grid]
        gy0 = min(c['y0'] for _, cells in grid for c in cells)
        if not any(re.search(r'\d', c) for c in rows[0]) or (len(rows[0]) == 2 and not re.fullmatch(r'[\d.,?x\- ]+', rows[0][1])):
            hdr, body = rows[0], rows[1:]
        else:
            hdr, body = [''] * len(rows[0]), rows
        head = ('| ' + ' | '.join(hdr) + ' |\n|' + '|'.join([' --- '] * len(hdr)) + '|\n') if any(hdr) else ''
        tbl = head + '\n'.join('| ' + ' | '.join(r) + ' |' for r in body)
        gx1 = max(c['x1'] for _, cells in grid for c in cells)
        blocks.append((gy0 - 0.5, -1, tbl, 'table', gx1, max(c['y1'] for _, cells in grid for c in cells)))
    lines = _split_columns(_lines_from_spans(spans))
    used = set()
    for f in fig_rects:
        name = _save_svg(page, f, os.path.join(img_dir, f'{img_name}-{len(images) + 1}.png'))
        images.append(name)
        blocks.append((f.y0, -1, f'![gambar]({img_url}/{name})', 'img', f.x1, f.y1))
    prev = None
    for l in sorted(lines, key=lambda l: (l['y0'], l['x0'])):
        txt = JAWABANMU.sub('', _render_line(l['parts'])).strip()
        txt = re.sub(r'^\**Soal\s+\d+\**\s*(·\s*)?', '', txt).strip()
        if not txt: continue
        size = max(p['size'] for p in l['parts'])
        if re.fullmatch(r'(MUDAH|SEDANG|SULIT)', txt): continue
        txt = re.sub(r'\s+(MUDAH|SEDANG|SULIT)$', '', txt)
        if prev and blocks and blocks[-1][3] == 'text' and -6 <= l['y0'] - prev['y1'] < 0.45 * size \
                and l['x0'] >= prev['x0'] - 3 and abs(l['x0'] - prev['x0']) < 120 \
                and not re.match(r'^([A-E](\s|\.|$)|\(\d+\)|\d+[.)]\s|[•✓\-–]\s)', txt):
            y, x, t, k = blocks[-1][:4]
            blocks[-1] = (y, x, t + ' ' + txt, k, max(blocks[-1][4], l['x1']), l['y1'])
        else:
            blocks.append((l['y0'], l['x0'], txt, 'text', l['x1'], l['y1']))
        prev = l
    # konten di kiri kolom opsi (mis. pecahan di samping daftar A–E) = bagian soal, letakkan sebelum opsi
    letters = sorted((s_ for s_ in _spans(page, clip) if re.fullmatch(r'[A-E][.)]?', s_['t'].strip()) and s_['bold']),
                     key=lambda s_: s_['y0'])
    if len(letters) >= 3 and max(l_['x0'] for l_ in letters) - min(l_['x0'] for l_ in letters) < 8:
        ox = min(l_['x0'] for l_ in letters); oy0 = letters[0]['y0']; oy1 = letters[-1]['y1']
        blocks = [(oy0 - 1, b[1], *b[2:]) if (b[4] and b[4] < ox - 10 and b[0] < oy1 and b[5] > oy0) else b for b in blocks]
    sort_override = {}
    # teks di kanan tabel yang sejajar vertikal (soal/opsi di samping tabel) diletakkan sesudah tabel
    for T in [b for b in blocks if b[3] == 'table']:
        ty0, tx1, ty1 = T[0], T[4], T[5]
        moved = {id(b) for b in blocks if b[3] == 'text' and b[1] > tx1 - 5 and b[0] < ty1 and b[5] > ty0}
        for b in blocks:
            if id(b) in moved: sort_override[id(b)] = (round(ty1 / 6), 1, b[0])
    # urut: atas ke bawah; tabel/gambar sebelum teks yang sejajar dengannya
    blocks.sort(key=lambda b: sort_override.get(id(b), (round(b[0] / 6), 0, b[1])))
    out = []; prev_kind = None; prev_y1 = None
    for y0, _, m, kind, _, y1 in blocks:
        if kind in ('table', 'img') or prev_kind in ('table', 'img') or (prev_y1 is not None and y0 - prev_y1 > 30):
            out.append('')
        out.append(m); prev_kind = kind; prev_y1 = y1
    text = '\n'.join(out)
    text = re.sub(r'\n{3,}', '\n\n', text).strip()
    return text, images


# ---------------------------------------------------------------- figur (SVG)
def _figure_clusters(page, clip):
    W = page.rect.width
    rects = []
    for dr in page.get_drawings():
        r = dr['rect']
        if not clip.intersects(r): continue
        if r.width > 0.6 * W or r.height > 0.6 * clip.height and r.width > 0.4 * W: continue  # latar kartu
        if r.width < 3 and r.height < 3: continue
        rects.append(pymupdf.Rect(r) & clip)
    if not rects: return []
    # klaster berdasarkan kedekatan vertikal
    rects.sort(key=lambda r: r.y0)
    clusters = []
    for r in rects:
        if clusters and r.y0 <= clusters[-1].y1 + 30:
            clusters[-1] |= r
        else:
            clusters.append(pymupdf.Rect(r))
    # sertakan label teks pendek di dalam/di bawah klaster (mis. "(1)", "A")
    out = []
    for c in clusters:
        if c.width < 25 or c.height < 25: continue
        c2 = pymupdf.Rect(c)
        for b in page.get_text('dict', clip=pymupdf.Rect(c.x0 - 4, c.y0 - 4, c.x1 + 4, c.y1 + 22))['blocks']:
            for l in b.get('lines', []):
                t = ''.join(s['text'] for s in l['spans']).strip()
                if re.fullmatch(r'\(?\d{1,2}\)?|[A-E]|\?', t):
                    c2 |= pymupdf.Rect(l['bbox'])
        out.append(c2 + (-3, -3, 3, 3))
    return out


def _save_svg(page, rect, path):
    """Simpan figur sebagai PNG abu-abu dari PDF ramping (tanpa gambar latar)."""
    path = path[:-4] + '.png' if path.endswith('.svg') else path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    slim = SLIM_DIR + '/' + os.path.basename(page.parent.name)
    src = _slim_cache.get(slim)
    if src is None:
        src = _slim_cache[slim] = pymupdf.open(slim) if os.path.exists(slim) else page.parent
    pix = src[page.number].get_pixmap(clip=rect, dpi=110, colorspace=pymupdf.csGRAY)
    pix.save(path)
    return os.path.basename(path)


SLIM_DIR = 'E:/cpns/sources/pdf_slim'
_slim_cache = {}
