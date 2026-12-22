"""Ekstraksi bank soal dari PDF JadiASN.

Hasil:
  app/public/data/index.json      metadata ringan semua soal (untuk filter/pencarian)
  app/public/data/pdf/<n>.json    detail per PDF (teks soal, opsi, pembahasan, region)
  sources/extract_report.json     laporan validasi

Setiap soal menyimpan region (halaman + koordinat) di PDF asli, sehingga aplikasi
bisa menampilkan soal persis seperti sumbernya (tabel, pecahan, gambar figural).
"""
import json, os, re, sys, glob, collections
import pymupdf
import richify

SRC = 'E:/cpns/sources/pdf'
OUT = 'E:/cpns/sources/bank'
REPORT = 'E:/cpns/sources/extract_report.json'
IMG_URL = 'img'

FOOTER_RE = re.compile(r'Download aplikasinya|Dapat PDF ini dari teman|PDF gratis lainnya ada di|Info CPNS, Grup WhatsApp')
PAGE_NO_RE = re.compile(r'^(PDF\s*#\s*\d+)?\s*\d+\s*/\s*\d+$|^PDF\s*#\s*\d+$')
E_HDR_RE = re.compile(r'^(PEMBAHASAN|LANJUTAN)\s+SOAL\s+(\d+)\b\s*(?:·\s*(.*))?$')
Q_HDR_RE = re.compile(r'\bSOAL\s+(\d+)(?:\s*[–—-]\s*(\d+))?\b')
SOAL_MARK_RE = re.compile(r'^Soal\s+(\d+)\b')
SOAL_SINGLE_HDR_RE = re.compile(r'^SOAL\s+(\d+)\s*·\s*(.+)$')
NUM_MARK_RE = re.compile(r'^(\d{1,2})[.)]?\s+(?!Jawabanmu|Aturannya)[“"‘(]?[A-Za-z][A-Za-z]{2,}')
CAPS_HDR_RE = re.compile(r'^[A-Z0-9][A-Z0-9 &/·:,()×\-–—→+]{3,}$')
DIFF_RE = re.compile(r'\b(MUDAH|SEDANG|SULIT)\b')

# ---------------------------------------------------------------- kategori
TKP_SUB = [
    ('PROFESIONALISME', 'Profesionalisme'),
    ('PELAYANAN PUBLIK', 'Pelayanan Publik'),
    ('JEJARING KERJA', 'Jejaring Kerja'),
    ('SOSIAL BUDAYA', 'Sosial Budaya'),
    ('ANTI RADIKALISME', 'Anti-Radikalisme'),
    ('ANTI-RADIKALISME', 'Anti-Radikalisme'),
    ('TIK', 'Teknologi Informasi dan Komunikasi'),
]

def classify(label):
    """label = judul file atau label header pembahasan (huruf besar). Return (kategori, subtopik) atau None."""
    L = ' ' + label.upper().replace('-', ' ') + ' '
    if 'FIGURAL' in L and 'SERIAL' in L: return ('TIU', 'Figural Serial')
    if 'FIGURAL' in L and 'ANALOGI' in L: return ('TIU', 'Figural Analogi')
    if 'KECUKUPAN DATA' in L: return ('TIU', 'Kecukupan Data')
    if 'ANALOGI' in L: return ('TIU', 'Analogi Verbal')
    if 'TABEL URUTAN' in L: return ('TIU', 'Tabel Urutan')
    if 'DERET' in L: return ('TIU', 'Deret Tabel')
    if 'ESTIMASI' in L or 'TAKSIRAN' in L: return ('TIU', 'Estimasi')
    if 'HITUNG CEPAT' in L or 'KESETARAAN' in L: return ('TIU', 'Hitung Cepat')
    if 'MEMPERKUAT' in L and 'MEMPERLEMAH' in L: return None  # campuran, tentukan per soal
    if 'MEMPERKUAT' in L: return ('TIU', 'Memperkuat Argumen')
    if 'MEMPERLEMAH' in L: return ('TIU', 'Memperlemah Argumen')
    if 'KESIMPULAN PARAGRAF' in L: return ('TWK', 'Kesimpulan Paragraf')
    if 'KALIMAT EFEKTIF' in L: return ('TWK', 'Kalimat Efektif')
    if 'GAGASAN' in L or 'IDE POKOK' in L or 'POKOK PIKIRAN' in L or 'KALIMAT UTAMA' in L:
        return ('TWK', 'Gagasan Utama')
    if 'KATA BAKU' in L: return ('TWK', 'Kata Baku')
    if 'TANDA BACA' in L: return ('TWK', 'Tanda Baca')
    if 'TKP' in L or 'BAB:' in L or ' BAB ' in L or True:
        for k, v in TKP_SUB:
            if f' {k} ' in L or f' {k}:' in L:
                if 'CAMPURAN' in L: return None
                return ('TKP', v)
    return None

# Label "kata kunci" TKP (dipakai di PDF campuran) -> aspek TKP
TKP_KEYWORD = {
    'KEAHLIAN DALAM BIDANGNYA': 'Profesionalisme', 'AKUNTABILITAS': 'Profesionalisme',
    'INTEGRITAS': 'Profesionalisme', 'KOMITMEN DALAM BEKERJA': 'Profesionalisme',
    'MEMATUHI PRINSIP ETIS': 'Profesionalisme',
    'SIKAP RAMAH': 'Pelayanan Publik', 'RESPONS CEKATAN': 'Pelayanan Publik',
    'PELAYANAN TANPA PAMRIH': 'Pelayanan Publik', 'PELAYANAN SESUAI TUGAS': 'Pelayanan Publik',
    'PERBAIKAN BERKELANJUTAN': 'Pelayanan Publik',
    'KOLABORASI INTERNAL': 'Jejaring Kerja', 'KOLABORASI EKSTERNAL': 'Jejaring Kerja',
    'MEMELIHARA KOLABORASI': 'Jejaring Kerja', 'KONTRIBUSI DALAM ORGANISASI': 'Jejaring Kerja',
    'TUJUAN ORGANISASI': 'Jejaring Kerja',
    'HUBUNGAN SOSIAL POSITIF': 'Sosial Budaya', 'MENGHARGAI KERAGAMAN': 'Sosial Budaya',
    'KOMUNITAS HARMONIS': 'Sosial Budaya', 'KOMUNITAS TERINTEGRASI': 'Sosial Budaya',
    'MENDORONG PERAN AKTIF': 'Sosial Budaya',
    'ADAPTASI PERUBAHAN TIK': 'Teknologi Informasi dan Komunikasi',
    'PENERIMAAN TIK': 'Teknologi Informasi dan Komunikasi',
    'PEMANFAATAN TIK SECARA BIJAK': 'Teknologi Informasi dan Komunikasi',
    'MEMPERMUDAH PENYELESAIAN TUGAS': 'Teknologi Informasi dan Komunikasi',
    'BERPIKIR DAN BERTINDAK BIJAK': 'Anti-Radikalisme', 'MENOLAK KEKERASAN': 'Anti-Radikalisme',
    'MENOLAK PEMAKSAAN KEHENDAK': 'Anti-Radikalisme', 'MENERIMA PERBEDAAN IDEOLOGI': 'Anti-Radikalisme',
}

def classify_label(label, file_cls):
    """Klasifikasi per soal dari label header pembahasan; fallback ke klasifikasi file."""
    if label:
        lab = re.sub(r'\s*·\s*LEVEL.*$', '', label.upper()).strip()
        lab = re.sub(r'^(KATA KUNCI|BAB)\s*:\s*', '', lab)
        if lab in TKP_KEYWORD:
            return ('TKP', TKP_KEYWORD[lab])
        if 'PALING MEMPERKUAT' in lab: return ('TIU', 'Memperkuat Argumen')
        if 'PALING MEMPERLEMAH' in lab: return ('TIU', 'Memperlemah Argumen')
        c = classify(lab)
        if c and (file_cls is None or file_cls[0] != c[0] or file_cls[1] in ('Campuran',)):
            return c
        if c and file_cls is None:
            return c
    return file_cls

TEXT_FRIENDLY = {
    'Analogi Verbal', 'Memperkuat Argumen', 'Memperlemah Argumen',
    'Kesimpulan Paragraf', 'Kalimat Efektif', 'Gagasan Utama', 'Kata Baku', 'Tanda Baca',
    'Profesionalisme', 'Pelayanan Publik', 'Jejaring Kerja', 'Sosial Budaya',
    'Teknologi Informasi dan Komunikasi', 'Anti-Radikalisme',
}

# ---------------------------------------------------------------- util halaman
def page_lines(page):
    d = page.get_text('dict')
    out = []
    for b in d['blocks']:
        if b.get('type') != 0: continue
        for l in b['lines']:
            t = ''.join(s['text'] for s in l['spans']).strip()
            if not t: continue
            x0, y0, x1, y1 = l['bbox']
            out.append({'t': re.sub(r'\s+', ' ', t), 'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1})
    # gabungkan potongan baris dengan baseline sama agar "1" + "Nilai x ..." jadi satu baris
    out.sort(key=lambda r: (round(r['y0'] / 3), r['x0']))
    return out

def merged_rows(lines, tol=6.0):
    rows = []
    for l in sorted(lines, key=lambda r: (r['y0'], r['x0'])):
        if rows and abs(rows[-1]['y0'] - l['y0']) <= tol:
            r = rows[-1]; r['parts'].append(l)
            r['y1'] = max(r['y1'], l['y1'])
        else:
            rows.append({'y0': l['y0'], 'y1': l['y1'], 'parts': [l]})
    for r in rows:
        r['parts'].sort(key=lambda p: p['x0'])
        r['t'] = ' '.join(p['t'] for p in r['parts'])
    return rows

def header_lines(lines, k=4):
    res = []
    for l in sorted(lines, key=lambda r: (r['y0'], r['x0'])):
        if PAGE_NO_RE.match(l['t']): continue
        res.append(l)
        if len(res) >= k: break
    return res

def footer_top(lines, H):
    ys = [l['y0'] for l in lines if FOOTER_RE.search(l['t'])]
    return min(ys) - 4 if ys else H - 30

def norm(s):
    return re.sub(r'[^a-z0-9]+', '', s.lower())

def clean_text(s):
    s = s.replace('\u00a0', ' ')
    s = re.sub(r'[ \t]+', ' ', s)
    s = re.sub(r' *\n *', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()

# ---------------------------------------------------------------- opsi
OPT_LINE_RE = re.compile(r'^([A-E])(?:[.)]\s*|\s+|$)(.*)$')
INLINE_OPTS_RE = re.compile(r'^A\.?\s*(.+?)\s+B\.?\s*(.+?)\s+C\.?\s*(.+?)\s+D\.?\s*(.+?)\s+E\.?\s*(.+?)$')

def snippet_of(t):
    t = re.sub(r'!\[[^\]]*\]\([^)]*\)', '[gambar]', t)
    t = re.sub(r'\{\{frac:([^|}]*)\|([^}]*)\}\}', r'(\1)/(\2)', t)
    t = re.sub(r'\^\{([^}]*)\}', r'^\1', t).replace('**', '')
    t = re.sub(r'(?m)^\|.*\|$', '', t)  # tabel tidak dimasukkan ke cuplikan
    return re.sub(r'\s+', ' ', t).strip()[:160] or '[tabel]'


def parse_options(text):
    # opsi berhenti di jeda paragraf; teks sesudah opsi (mis. kalimat tanya di bawah daftar) kembali ke stem
    paras = re.split(r'\n\s*\n', text)
    for pi_, para in enumerate(paras):
        st, op = _parse_options_block(para)
        if op:
            rest = [p_ for p_ in paras[pi_ + 1:] if p_.strip()]
            stem_ = '\n\n'.join([p_ for p_ in paras[:pi_] if p_.strip()] + ([st] if st.strip() else []) + rest)
            return stem_, op
    return _parse_options_block(text)

def _parse_options_block(text):
    lines = [l.strip() for l in text.split('\n') if l.strip()]
    # bentuk satu baris: "A 1.000 B 1.100 C ..."
    for i, l in enumerate(lines):
        m = INLINE_OPTS_RE.match(l)
        if m and l.startswith('A'):
            return '\n'.join(lines[:i]), {k: v.strip() for k, v in zip('ABCDE', m.groups())}
    # bentuk dua baris: "A 10 B 24 C 28" + "D 52 E 58"
    joined = ' '.join(lines)
    starts = []
    expect = 'ABCDE'; idx = 0
    for i, l in enumerate(lines):
        m = OPT_LINE_RE.match(l)
        if m and idx < 5 and m.group(1) == expect[idx] and (m.group(2) or idx == 4 or True):
            starts.append(i); idx += 1
    if len(starts) == 5:
        opts = {}
        for j, s in enumerate(starts):
            e = starts[j + 1] if j + 1 < 5 else len(lines)
            body = [OPT_LINE_RE.match(lines[s]).group(2)] + lines[s + 1:e]
            opts['ABCDE'[j]] = ' '.join(b for b in body if b).strip()
        return '\n'.join(lines[:starts[0]]), opts
    m = re.search(r'(?:^|\s)A\s+(\S.*?)\s+B\s+(\S.*?)\s+C\s+(\S.*?)\s+D\s+(\S.*?)\s+E\s+(\S+(?:\s+\S+)*?)\s*$', joined)
    if m:
        stem = joined[:m.start()].strip()
        return stem, {k: v.strip() for k, v in zip('ABCDE', m.groups())}
    return text, None

# ---------------------------------------------------------------- per PDF
def file_meta(fname):
    m = re.match(r'JadiASN-PDF-(\d+)-(.*)\.pdf$', fname)
    n = int(m.group(1)); title = m.group(2)
    title = re.sub(r'-(CPNS|Konteks-Baru)-?\d{4}$', '', title)
    title = re.sub(r'-CPNS-\d{4}$', '', title)
    return n, title.replace('-', ' ')

def extract_pdf(path):
    fname = os.path.basename(path)
    n, title = file_meta(fname)
    file_cls = classify(title)
    doc = pymupdf.open(path)
    P = len(doc)
    info = {'pdf': n, 'file': fname, 'title': title, 'pages': P, 'problems': []}
    pl = []
    for i in range(P):
        page = doc[i]
        lines = page_lines(page)
        H = page.rect.height; W = page.rect.width
        hdr = header_lines(lines)
        pl.append({'lines': lines, 'hdr': hdr, 'H': H, 'W': W})

    # ---- klasifikasi halaman
    e_pages = {}  # i -> (num, label, kind)
    for i, p in enumerate(pl):
        for l in p['hdr'][:2]:
            m = E_HDR_RE.match(l['t'])
            if m:
                e_pages[i] = (int(m.group(2)), (m.group(3) or '').strip(), m.group(1))
                break
    if not e_pages:
        info['problems'].append('tidak ada halaman PEMBAHASAN SOAL')
        return info, []
    first_e = min(e_pages)

    # ---- pembahasan: segmen (halaman + rentang y) per soal; bisa >1 soal per halaman
    expl_segs = collections.OrderedDict()
    labels = {}
    cur = None
    for i in range(first_e, P):
        p = pl[i]; rows = merged_rows(p['lines']); ftop = footer_top(p['lines'], p['H'])
        body = [r for r in rows if not PAGE_NO_RE.match(r['t']) and r['y0'] < ftop]
        hdr_rows = []
        for r in body:
            m = E_HDR_RE.match(r['parts'][0]['t']) or E_HDR_RE.match(r['t'])
            if m: hdr_rows.append((r, m))
        if hdr_rows:
            first_y = hdr_rows[0][0]['y0']
            if cur is not None and any(r['y0'] < first_y - 2 for r in body):
                expl_segs[cur].append({'page': i, 'y0': body[0]['y0'] - 4, 'y1': first_y - 4})
            for j, (r, m) in enumerate(hdr_rows):
                num = int(m.group(2)); cur = num
                y1 = hdr_rows[j + 1][0]['y0'] - 4 if j + 1 < len(hdr_rows) else ftop
                expl_segs.setdefault(num, []).append({'page': i, 'y0': r['y0'] - 6, 'y1': y1})
                lab = re.sub(r'\s+(MUDAH|SEDANG|SULIT)$', '', (m.group(3) or '').strip())
                if m.group(1) == 'PEMBAHASAN' and lab: labels.setdefault(num, lab)
        else:
            h = [l['t'] for l in p['hdr'][:2]]
            if cur is not None and body and not any(CAPS_HDR_RE.match(t) and len(t) > 6 for t in h):
                expl_segs[cur].append({'page': i, 'y0': body[0]['y0'] - 4, 'y1': ftop})
            else:
                cur = None
    expl_pages = collections.OrderedDict((k, sorted(set(sg['page'] for sg in v))) for k, v in expl_segs.items())
    nums = sorted(expl_pages)
    if nums != list(range(1, len(nums) + 1)):
        info['problems'].append(f'nomor pembahasan tidak berurutan: {nums[:5]}..{nums[-5:]}')

    # ---- region soal di bagian soal
    regions = collections.defaultdict(list)
    last_q = None
    for i in range(0, first_e):
        p = pl[i]; lines = p['lines']; H = p['H']; W = p['W']
        htxt = ' '.join(l['t'] for l in p['hdr'][:3])
        if re.search(r'\b(KUNCI JAWABAN|REKAP|CARA|RUMUS|ISI PDF|SENJATA|KENALAN|TRIK|KISI-KISI)\b|\bLANGKAH \d', htxt) and not SOAL_MARK_RE.search(htxt):
            # halaman pengantar / kunci: bukan soal
            if not any(SOAL_MARK_RE.match(l['t']) for l in lines):
                last_q = None if 'KUNCI' in htxt or 'REKAP' in htxt else last_q
                continue
        rows = merged_rows(lines)
        ftop = footer_top(lines, H)
        marks = []  # (num, y_start, y_content)
        hm = None
        for l in p['hdr'][:3]:
            hm = Q_HDR_RE.search(l['t'])
            if hm and not E_HDR_RE.match(l['t']): break
            hm = None
        exp = None
        if hm:
            a = int(hm.group(1)); b = int(hm.group(2) or hm.group(1))
            if 0 < b - a < 12: exp = set(range(a, b + 1))
            else: exp = {a}
        # 1) penanda "Soal N"
        for r in rows:
            m = SOAL_MARK_RE.match(r['t'])
            if m: marks.append((int(m.group(1)), r['y0']))
        # 2) header tunggal "SOAL N · TOPIK"
        if not marks:
            for r in rows[:4]:
                m = SOAL_SINGLE_HDR_RE.match(r['t'])
                if m and not r['t'].startswith('PEMBAHASAN'):
                    marks.append((int(m.group(1)), r['y1'] + 2)); break
        # 3) nomor di awal baris (format BAGIAN 1 · SOAL 1–3)
        if not marks and exp:
            used = set()
            for r in rows:
                for pi in range(len(r['parts'])):
                    m = NUM_MARK_RE.match(' '.join(pp['t'] for pp in r['parts'][pi:]))
                    if not m and re.fullmatch(r'\d{1,2}', r['parts'][pi]['t']) and pi + 1 < len(r['parts']) \
                            and re.search(r'[A-Za-z]{3,}', r['parts'][pi + 1]['t']) \
                            and not r['parts'][pi + 1]['t'].startswith(('Jawabanmu', 'Aturannya')):
                        m = re.match(r'(\d{1,2})', r['parts'][pi]['t'])
                    if m:
                        k = int(m.group(1))
                        if k in exp and k not in used and (not marks or k > marks[-1][0]):
                            marks.append((k, r['y0'])); used.add(k); break
        # 4) header tunggal "BAGIAN SOAL · SOAL N" tanpa penanda lain
        if not marks and exp and len(exp) == 1:
            hl = [l for l in p['hdr'][:3] if Q_HDR_RE.search(l['t'])]
            marks.append((min(exp), hl[0]['y1'] + 2))
        if not marks:
            # halaman lanjutan soal sebelumnya
            if last_q is not None and rows:
                body = [r for r in rows if not PAGE_NO_RE.match(r['t']) and r['y0'] < ftop]
                if body:
                    regions[last_q].append({'page': i, 'y0': max(0, body[0]['y0'] - 6), 'y1': ftop})
            continue
        if exp and set(k for k, _ in marks) != exp and len(exp) > 1:
            info['problems'].append(f'hal {i+1}: penanda {sorted(k for k,_ in marks)} != header {sorted(exp)}')
        marks.sort(key=lambda m: m[1])
        # perluas awal region ke atas selama ada konten yang menempel (mis. tabel yang label soalnya di tengah)
        hdr_bottom = max([l['y1'] for l in p['hdr'][:1]] + [0])
        ext = []
        for j, (k, y) in enumerate(marks):
            floor = marks[j - 1][1] + 4 if j > 0 else hdr_bottom + 2
            top = y; changed = True
            while changed:
                changed = False
                for l in lines:
                    if floor < l['y0'] < top and l['y1'] > top - 9 and not PAGE_NO_RE.match(l['t']):
                        top = l['y0']; changed = True
            ext.append((k, min(y, top)))
        marks = ext
        for j, (k, y) in enumerate(marks):
            y_end = marks[j + 1][1] - 6 if j + 1 < len(marks) else ftop
            regions[k].append({'page': i, 'y0': max(0, y - 8), 'y1': y_end})
            last_q = k

    # ---- kunci global (rekap skor TKP) untuk validasi
    full_text = '\n'.join(doc[i].get_text() for i in range(P))
    rekap = re.findall(r'A\s*([1-5])\s+B\s*([1-5])\s+C\s*([1-5])\s+D\s*([1-5])\s+E\s*([1-5])', full_text)

    # ---- rapatkan batas bawah region ke baris teks terakhir (hindari ruang kosong)
    def tighten(regs_):
        for r in regs_:
            ys = [l['y1'] for l in pl[r['page']]['lines'] if r['y0'] <= l['y0'] < r['y1']]
            if ys: r['y1'] = min(r['y1'], max(ys) + 14)
    for regs_ in regions.values(): tighten(regs_)
    for segs in expl_segs.values(): tighten(segs)

    # ---- opsi dari halaman soal (untuk mencocokkan skor TKP berbasis teks)
    q_opts_for_match = {}
    for k, regs_ in regions.items():
        txt = '\n'.join('\n'.join(w['t'] for w in merged_rows(pl[r['page']]['lines']) if r['y0'] <= w['y0'] < r['y1']) for r in regs_)
        txt = re.sub(r'Jawabanmu\s*:\s*A\s*/\s*B\s*/\s*C\s*/\s*D\s*/\s*E', '', txt)
        q_opts_for_match[k] = parse_options(clean_text(re.sub(r'^Soal\s+\d+\s*(·\s*)?', '', txt)))[1]

    # ---- susun soal
    out = []
    for num in nums:
        qid = f'p{n}-q{num}'
        flags = []
        label = labels.get(num, '')
        cls = classify_label(label, file_cls)
        if cls is None or 'PENALARAN ANALITIS' in label.upper() or cls[1] == 'Campuran':
            probe = ' '.join(pl[r['page']]['lines'][0]['t'] for r in regions.get(num, [])) + ' ' + ' '.join(
                l['t'] for r in regions.get(num, []) for l in pl[r['page']]['lines'] if r['y0'] <= l['y0'] < r['y1'])
            probe += ' ' + ' '.join(l['t'] for l in pl[expl_pages[num][0]]['lines'][:40])
            if 'MEMPERLEMAH' in probe: cls = ('TIU', 'Memperlemah Argumen')
            elif 'MEMPERKUAT' in probe: cls = ('TIU', 'Memperkuat Argumen')
        if cls is None:
            cls = ('?', '?'); flags.append('kategori tidak terdeteksi')
        cat, sub = cls
        epages = expl_pages[num]
        etext_raw = '\n'.join('\n'.join(r['t'] for r in merged_rows(pl[sg['page']]['lines'])
                                        if sg['y0'] <= r['y0'] < sg['y1']) for sg in expl_segs[num])
        # bersihkan header/footer pembahasan
        ex_lines = []
        for l in etext_raw.split('\n'):
            s = l.strip()
            if not s or PAGE_NO_RE.match(s) or FOOTER_RE.search(s) or s in ('jadiasn',):
                ex_lines.append('') if s == '' else None; continue
            ex_lines.append(l.rstrip())
        etext = clean_text('\n'.join(ex_lines))
        flat = re.sub(r'\s+', ' ', etext)

        answer = None; tkp = None
        if cat == 'TKP':
            sc = {}
            for s, letter in re.findall(r'(?m)^[ \t]*SKOR[ \t]*([1-5])[ \t]+([A-E])[ \t]*[.)]', etext):
                sc.setdefault(letter, int(s))
            for letter, s in re.findall(r'\b([A-E])\s*·\s*SKOR\s*([1-5])', flat):
                sc.setdefault(letter, int(s))
            # label "SKOR n" bisa berada di antara baris teks pilihan
            el = etext.split('\n')
            for li, line in enumerate(el):
                m = re.fullmatch(r'SKOR\s*([1-5])', line.strip())
                if m:
                    for back in (1, 2):
                        if li - back >= 0:
                            mm = re.match(r'^([A-E])\.\s', el[li - back].strip())
                            if mm: sc.setdefault(mm.group(1), int(m.group(1))); break
            m5 = re.search(r'SKOR\s*5\s*:\s*([A-E])\b', flat)
            if len(sc) < 5:
                # format "SKOR n <teks pilihan>": cocokkan teks ke opsi
                eopts = None
                body_before = etext.split('SKOR DAN ALASAN')[0]
                _, eopts = parse_options(re.sub(r'^PEMBAHASAN.*\n', '', body_before))
                cand = [o for o in (q_opts_for_match.get(num), eopts) if o]
                for s_, txt in re.findall(r'SKOR\s*([1-5])\s+(?![A-E]\s*[.)])(?!:)(.{12,60})', flat):
                    tw = set(re.findall(r'\w{3,}', txt.lower()))
                    for o in cand:
                        ranked = sorted(((len(tw & set(re.findall(r'\w{3,}', v.lower()))), L) for L, v in o.items()), reverse=True)
                        if ranked[0][0] >= 3 and ranked[0][0] > ranked[1][0] and ranked[0][1] not in sc:
                            sc[ranked[0][1]] = int(s_); break
            if len(sc) == 5 and sorted(sc.values()) == [1, 2, 3, 4, 5]:
                tkp = dict(sorted(sc.items()))
            elif len(rekap) == len(nums):
                tkp = dict(zip('ABCDE', map(int, rekap[num - 1])))  # dari tabel rekap skor di PDF yang sama
            else:
                flags.append(f'skor TKP tidak lengkap: {sc}')
            if tkp and m5 and tkp.get(m5.group(1)) != 5:
                flags.append('SKOR 5 tidak cocok dengan rincian skor')
            if tkp and len(rekap) == len(nums):
                rk = dict(zip('ABCDE', map(int, rekap[num - 1])))
                if rk != tkp: flags.append('skor TKP beda dengan tabel rekap')
        else:
            ms = re.findall(r'JAWABAN\s*(?:BENAR)?\s*:\s*([A-E])\b', flat)
            if not ms: ms = re.findall(r'KUNCI\s*(?:JAWABAN)?\s*:?\s*([A-E])\b[.)]?', flat)
            if ms:
                answer = ms[-1]
                if len(set(ms)) > 1: flags.append(f'lebih dari satu kunci di pembahasan: {ms}')
            else:
                flags.append('kunci jawaban tidak ditemukan')

        # difficulty: hanya jika tertulis di sumber
        diff = None
        sg0 = expl_segs[num][0]
        hdr_txt = ' '.join(r['t'] for r in merged_rows(pl[sg0['page']]['lines']) if sg0['y0'] <= r['y0'] < sg0['y0'] + 30)
        md = DIFF_RE.search(hdr_txt)
        if md: diff = md.group(1).capitalize()

        # region & teks soal
        regs = regions.get(num, [])
        qtext = ''; stem = ''; opts = None
        if regs:
            parts = []
            for r in regs:
                rws = merged_rows(pl[r['page']]['lines'])
                parts.append('\n'.join(w['t'] for w in rws if r['y0'] <= w['y0'] < r['y1']))
            qtext = clean_text('\n'.join(parts))
            qtext = re.sub(r'^Soal\s+\d+\s*(·\s*)?', '', qtext)
            qtext = re.sub(r'Jawabanmu\s*:\s*(A\s*/\s*B\s*/\s*C\s*/\s*D\s*/\s*E)?\s*[_.…]*\s*(·\s*(Aturannya|Kalimat jembatanmu)\s*:\s*[_.…]*)?', '', qtext)
            qtext = re.sub(r'^SOAL\s+\d+\s*·.*\n', '', qtext)
            qtext = clean_text(qtext)
            stem, opts = parse_options(qtext)
            if opts: opts = {k_: re.sub(r'\s*(Jawabanmu|Aturannya|Kalimat jembatanmu)\b.*$', '', v_).strip() for k_, v_ in opts.items()}
            stem = re.sub(r'^\d{1,2}\s+(?=[A-Z])', '', stem.strip())
        else:
            flags.append('region soal tidak ditemukan')
        # ---- versi teks terformat (tanpa render PDF)
        fig = sub.startswith('Figural')
        rparts = []; imgs = []
        for ri, r in enumerate(regs):
            pg = doc[r['page']]
            m_, im_ = richify.region_markup(pg, (0, r['y0'], pg.rect.width, r['y1']), figures=fig,
                                           img_dir=OUT + '/img', img_name=f'{qid}-s{ri}', img_url=IMG_URL)
            rparts.append(m_); imgs += im_
        rich = '\n\n'.join(rparts).strip()
        rstem, ropts = parse_options(rich) if rich else ('', None)
        if ropts:
            ropts = {k_: re.sub(r'\s*(Jawabanmu|Aturannya|Kalimat jembatanmu)\b.*$', '', v_).strip() for k_, v_ in ropts.items()}
        rstem = re.sub(r'^\s*(\*\*)?\d{1,2}[.)]?(\*\*)?\s+', '', rstem.strip())
        rstem = re.sub(r'^[.·]\s*', '', rstem).strip()
        # buang paragraf petunjuk pengerjaan PDF (bukan bagian soal)
        rstem = '\n'.join(l_ for l_ in rstem.split('\n')
                          if not re.match(r'\s*(Kerjakan (dulu semua|\d+ soal)|Urutan soal\b|Catatan: skor TKP|(\*\*)?[–-]\s*\d+(\*\*)?\s*(Level \d+\b.*)?$|Level \d+\s*·)', l_))
        rstem = re.sub(r'(?m)^\s*(\*\*)?%d[.)]?(\*\*)?\s+(?=[A-Z])' % num, '', rstem.strip(), count=1).strip()
        eparts = []
        for si, sg in enumerate(expl_segs[num]):
            pg = doc[sg['page']]
            m_, im_ = richify.region_markup(pg, (0, sg['y0'], pg.rect.width, sg['y1']), figures=fig,
                                           img_dir=OUT + '/img', img_name=f'{qid}-e{si}', img_url=IMG_URL)
            eparts.append(m_); imgs += im_
        rexpl = '\n\n'.join(eparts).strip()
        rexpl = re.sub(r'^PEMBAHASAN SOAL\s+\d+\s*(·[^\n]*)?\n', '', rexpl)
        rexpl = re.sub(r'(?m)^LANJUTAN SOAL\s+\d+\s*·\s*', '', rexpl)
        if not ropts and not fig:
            flags.append('opsi tidak terurai dari teks')
        if not rstem or (len(re.sub(r'[^A-Za-z]', '', rstem)) < 5 and '{{frac:' not in rstem and '|' not in rstem):
            flags.append('teks soal terlalu pendek')
        text_ok = bool(opts) and len(stem) >= 8
        display = 'text' if (text_ok and sub in TEXT_FRIENDLY and sub != 'Kata Baku') else 'pdf'
        if not regs: display = 'pdf-expl'

        out.append({
            'id': qid, 'category': cat, 'subtopic': sub, 'label': label,
            'source_pdf': n, 'source_file': fname, 'source_title': title,
            'source_question_number': num, 'difficulty': diff,
            'display': 'text', 'question_text': rstem, 'question_images': imgs,
            'options': ropts, 'correct_answer': answer, 'tkp_scores': tkp,
            'explanation': rexpl, 'question_regions': [
                {'page': r['page'], 'y0': round(r['y0'], 1), 'y1': round(r['y1'], 1)} for r in regs],
            'explanation_pages': epages,
            'explanation_regions': [{'page': sg['page'], 'y0': round(sg['y0'], 1), 'y1': round(sg['y1'], 1)} for sg in expl_segs[num]],
            'page_width': round(pl[0]['W'], 1),
            'needs_review': flags,
        })
    return info, out


def main():
    os.makedirs(OUT + '/pdf', exist_ok=True)
    files = sorted(glob.glob(SRC + '/JadiASN-PDF-*.pdf'), key=lambda f: file_meta(os.path.basename(f))[0])
    only = set(int(a) for a in sys.argv[1:])
    report = []; index = []; pdfs = []
    todo = [f for f in files if not only or file_meta(os.path.basename(f))[0] in only]
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(extract_pdf, todo))
    for f, (info, qs) in zip(todo, results):
        n, title = file_meta(os.path.basename(f))
        m = re.search(r'(\d+)\s+Soal', title)
        info['expected'] = int(m.group(1)) if m else None
        info['extracted'] = len(qs)
        info['flagged'] = sum(1 for q in qs if q['needs_review'])
        report.append(info)
        if qs:
            with open(f'{OUT}/pdf/{n}.json', 'w', encoding='utf8') as fh:
                json.dump(qs, fh, ensure_ascii=False)
            pdfs.append({'pdf': n, 'file': os.path.basename(f), 'title': title, 'count': len(qs),
                         'categories': sorted(set(q['category'] for q in qs)),
                         'subtopics': sorted(set(q['subtopic'] for q in qs))})
        for q in qs:
            index.append({k: q[k] for k in ('id', 'category', 'subtopic', 'source_pdf', 'source_question_number',
                                             'difficulty', 'display')} |
                         {'snippet': snippet_of(q['question_text']),
                          'review': bool(q['needs_review'])})
        print(f"#{n:3d} {info['extracted']:3d}/{info['expected']} flagged={info['flagged']} {'; '.join(info['problems'])[:150]}")
    if not only:
        with open(f'{OUT}/index.json', 'w', encoding='utf8') as fh:
            json.dump({'questions': index, 'pdfs': pdfs}, fh, ensure_ascii=False)
        with open(REPORT, 'w', encoding='utf8') as fh:
            json.dump(report, fh, ensure_ascii=False, indent=1)

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
