"""Mengubah teks `pdftotext -layout` dari PRICELIST GROSIR (oli, minyak rem, grease, ban dalam, shockbreaker)
menjadi seed/pricelist_distributor.json. Pemakaian:
    pdftotext -layout PRICELIST.pdf out.txt && python3 scripts/parse_distributor.py out.txt
Mencetak daftar PERIKSA untuk angka yang janggal di PDF dan validasi jumlah baris."""
import re, json, sys

raw = open(sys.argv[1], encoding='utf-8').read()
lines = []
for l in raw.splitlines():
    if not l.strip() or re.search(r'WA : 0822|HALAMAN', l): continue
    lines.append(re.sub(r' {3,}', ' | ', l))

def rp(x):  # '1.565.00' di PDF = 1.565.000 (nol terpotong)
    if re.fullmatch(r'\d{1,3}(\.\d{3})*\.\d{2}', x): x += '0'
    return int(x.replace('.', ''))

# ---------- Bagian 1: oli, cairan, grease (tabel "ISI" + "*PER DUS BERISI N BOTOL/PCS") ----------
# Nama produk dipetakan manual sesuai urutan tabel di PDF, lalu diverifikasi terhadap teks sekitarnya.
OIL = [
 ('Gear Oil', 'Pertoasia', 'GEAR OIL MATIC'),
 ('Oli Mesin Manual', 'Pertoasia', 'PETRO MAX 1 SAE 20W-40'), ('Oli Mesin Manual', 'Pertoasia', 'PETRO ICONIC SPORT SAE 20W-40'),
 ('Oli Mesin Manual', 'Pertoasia', 'REVOL POWER SAE 20W-40'), ('Oli Mesin Manual', 'Pertoasia', 'REVOL 4T SAE 20W-50'),
 ('Oli Mesin Manual', 'Pertoasia', 'REVOL RACING SAE 10W-40'),
 ('Oli Mesin Matic', 'Pertoasia', 'PETRO MAX 2 SAE 20W-40'), ('Oli Mesin Matic', 'Pertoasia', 'PETRO ICONIC MATIC SAE 20W-40'),
 ('Oli Mesin Matic', 'Pertoasia', 'REVOL MATIC SAE 10W-40'), ('Oli Mesin Matic', 'Pertoasia', 'REVOL SPORT SAE 10W-30'),
 ('Oli Mesin 2T', 'Pertoasia', 'REVOL 2T 0,7L'),
 ('Minyak Rem', 'Pertoasia', 'MINYAK REM MERAH & NETRAL DOT 3'), ('Minyak Rem', 'Pertoasia', 'MINYAK REM CLEAR DOT 4'),
 ('Radiator Coolant', 'Pertoasia', 'RADIATOR COOLANT MERAH & HIJAU'),
 ('Chain Lube', 'Pertoasia', 'CHAIN LUBE'),
 ('Grease / Gemuk', 'Pertoasia', 'GEMUK CHASIS'), ('Grease / Gemuk', 'Pertoasia', 'GEMUK MULTIPURPOSE'),
 ('Grease / Gemuk', 'Pertoasia', 'GREASE COSMO LC EP-2 (HIGH TEMP)'), ('Grease / Gemuk', 'Pertoasia', 'GEMUK CVT'),
 ('Shell Advance', 'Shell', 'ADVANCE BIRU AX7 SCOOTER OIL 10W-30 4T'), ('Shell Advance', 'Shell', 'ADVANCE BIRU AX7 SCOOTER OIL 10W-40 4T'),
 ('Shell Advance', 'Shell', 'ADVANCE BIRU AX7 MATIC 10W-30 4T'), ('Shell Advance', 'Shell', 'ADVANCE BIRU AX7 MANUAL 10W-40 4T'),
 ('Shell Advance', 'Shell', 'HELIX KUNING HX5 15W-40'),
 ('Shell Advance', 'Shell', 'ADVANCE KUNING AX5 MANUAL 15W-40 4T'), ('Shell Advance', 'Shell', 'ADVANCE KUNING AX5 MANUAL 20W-40 4T'),
 ('Shell Advance', 'Shell', 'ADVANCE KUNING AX5 MATIC 10W-30 4T'), ('Shell Advance', 'Shell', 'ADVANCE KUNING AX5 MATIC 20W-40 4T'),
 ('Shell Advance', 'Shell', 'ADVANCE MERAH AX3 MANUAL 20W-50 4T'), ('Shell Advance', 'Shell', 'ADVANCE HIJAU AX3 MANUAL SX 2T'),
 ('Shell Advance', 'Shell', 'ADVANCE SCOOTER GEAR OIL MATIC'),
 ('Shell Advance', 'Shell', 'ADVANCE ABU ULTRA MANUAL 10W-40 4T'), ('Shell Advance', 'Shell', 'ADVANCE ABU ULTRA MANUAL 15W-50 4T'),
 ('Shell Advance', 'Shell', 'ADVANCE ABU ULTRA SCOOTER 5W-40 4T'),
 ('Shell Advance', 'Shell', 'ADVANCE ABU CITY SCOOTER 10W-30 4T'), ('Shell Advance', 'Shell', 'ADVANCE ABU CITY SCOOTER 10W-40 4T'),
]
GROUP_OF = {'Gear Oil': 'Oli & Pelumas', 'Oli Mesin Manual': 'Oli & Pelumas', 'Oli Mesin Matic': 'Oli & Pelumas', 'Oli Mesin 2T': 'Oli & Pelumas',
            'Minyak Rem': 'Cairan & Grease', 'Radiator Coolant': 'Cairan & Grease', 'Chain Lube': 'Cairan & Grease', 'Grease / Gemuk': 'Cairan & Grease',
            'Shell Advance': 'Oli Shell Advance'}
cats = {}   # nama kategori -> dict
def cat(name, group, brand, unit='dus', qty_low=1):
    return cats.setdefault(name, {'group': group, 'brand': brand, 'unit': unit, 'qty_low': qty_low, 'items': []})
checks = []

ROW2 = re.compile(r'^\s*\|?\s*(\d+)\s*\|\s*(.+?)\s*\|\s*Rp\s*\|?\s*([\d.]+)\s*\|\s*Rp\s*\|?\s*([\d.]+)\s*(?:\|[^|]*)?$')
PACK = re.compile(r'\*PER DUS BERISI\s+(\d+)\s+(BOTOL|PCS)', re.I)
end_oil = next(i for i, l in enumerate(lines) if 'GENTIRE PRODUCT' in l)
tables, cur = [], None
for i, l in enumerate(lines[:end_oil]):
    if 'Range Harga Pembelian' in l: cur = {'at': i, 'rows': [], 'pack': None}; tables.append(cur); continue
    m = ROW2.match(l)
    if m and cur is not None: cur['rows'].append((m.group(2), rp(m.group(3)), rp(m.group(4))))
    m = PACK.search(l)
    if m and cur is not None and cur['pack'] is None: cur['pack'] = (int(m.group(1)), m.group(2).lower())
assert len(tables) == len(OIL), f'tabel oli {len(tables)} != daftar nama {len(OIL)}'
for t, (cn, brand, pname) in zip(tables, OIL):
    ctx = ' '.join(lines[max(0, t['at'] - 8):t['at']]).upper()
    key = pname.split()[-1] if pname != 'GEAR OIL MATIC' else 'GEAR'
    assert key in ctx or key.strip('0,L') in ctx, f'nama {pname} tidak cocok dengan konteks tabel'
    assert t['rows'] and t['pack'], f'tabel {pname} kosong / tanpa isi per dus'
    c = cat(cn, GROUP_OF[cn], brand)
    for isi, p1, p5 in t['rows']:
        c['items'].append({'name': pname.title().replace('Sae', 'SAE').replace('4T', '4T').replace('Dot', 'DOT') if False else pname,
                           'variant': isi, 'code': '', 'pack_size': t['pack'][0], 'pack_unit': t['pack'][1], 'price_1': p1, 'price_5': p5})
n_oil_rows = sum(len(t['rows']) for t in tables)
oil_rp = sum(len(re.findall(r'Rp\s*\|?\s*[\d.]+', l)) for l in lines[:end_oil])
checks.append(('oli: baris vs harga di teks', n_oil_rows * 2, oil_rp))

# ---------- Bagian 2: ban dalam Gentire ----------
GNT = re.compile(r'^\s*\|?\s*(\d+)\s*\|\s*(GNT[^|]*?)\s*\|\s*(GNT[^|]*?)\s*\|\s*Rp\s*\|?\s*([\d.]+)\s*\|\s*Rp\s*\|?\s*([\d.]+)\s*$')
start_shock = next(i for i, l in enumerate(lines) if l.strip() == 'LUMINAIRE')
tube_lines = lines[end_oil:start_shock]
c = cat('Ban Dalam Motor (Gentire)', 'Ban Dalam', 'Gentire')
pk = None
for l in tube_lines:
    m = GNT.match(l)
    if m: c['items'].append({'name': m.group(3), 'variant': '', 'code': re.sub(r'\s+', '', m.group(2)), 'pack_size': 0, 'pack_unit': 'pcs',
                              'price_1': rp(m.group(4)), 'price_5': rp(m.group(5))})
    m = PACK.search(l)
    if m: pk = int(m.group(1))
for it in c['items']: it['pack_size'] = pk
checks.append(('ban dalam: baris vs harga', len(c['items']) * 2, sum(len(re.findall(r'Rp\s*\|?\s*[\d.]+', l)) for l in tube_lines)))

# ---------- Bagian 3: shockbreaker (Luminaire & Scorch) ----------
SUBS = [  # (pola judul, nama kategori)
    (r'^\s*\|?\s*AS PEREDAM KEJUT DEPAN\s*$', 'As Peredam Kejut Depan'),
    (r'AS SHOCK DEPAN \+ BAUT/KLIP$', 'As Shock Depan + Baut/Klip'),
    (r'PEREDAM KEJUT BELAKANG', 'Peredam Kejut Belakang'),
    (r'HEAVY DUTY/BEBAN BERAT', 'Peredam Kejut Heavy Duty'),
    (r'SHOCK VARIASI NON TABUNG', 'Shock Variasi Non Tabung'),
    (r'SHOCK VARIASI TABUNG', 'Shock Variasi Tabung'),
    (r'AS SHOCK DEPAN BLACK \+ BAUT/KLIP', 'As Shock Depan Black + Baut/Klip'),
    (r'AS SHOCK DEPAN GOLD \+ BAUT/KLIP', 'As Shock Depan Gold + Baut/Klip'),
    (r'SEGITIGA ATAS / KUPU-KUPU', 'Segitiga Atas / Kupu-Kupu'),
    (r'OIL SEAL SHOCK', 'Oil Seal Shock'),
    (r'AS \+ TABUNG PEREDAM KEJUT DEPAN', 'As + Tabung Peredam Kejut Depan'),
    (r'PEREDAM KEJUT DEPAN \+ T\s*$', 'Peredam Kejut Depan + Tabung'),
]
START = re.compile(r'^\s*\|?\s*(\d+)\s*\|')           # baris data dimulai dengan nomor urut
QTY = re.compile(r'(\d+)\s*(SET|PCS)\b')
PRICE = re.compile(r'Rp\s*\|?\s*([\d.]+)')
shock = lines[start_shock:]
NOISE = re.compile(r'^\s*\|?\s*(LUMINAIRE|SCORCH|SHOCK|PRICE LIST|BREAKER|Harga( Pembelian)?|Min\. 1 Dus|NO\b.*|\|? ?BREAKER)\s*$')
brand, sub, recs, rec = None, None, [], None
for l in shock:
    s = l.strip(' |')
    if s in ('LUMINAIRE', 'SCORCH'): brand = s.title(); rec = None; continue
    hit = next((n for p, n in SUBS if re.search(p, l)), None)
    if hit: sub = hit; rec = None; continue
    if NOISE.match(l) or s.startswith('NO ') or s == 'NO': rec = None if 'NO' in s[:3] else rec; continue
    if START.match(l):
        rec = {'brand': brand, 'sub': sub, 'parts': [l]}; recs.append(rec)
    elif rec is not None:
        rec['parts'].append(l)

seen_num = {}
for r in recs:
    text = ' | '.join(r['parts'])
    prices = PRICE.findall(text)
    assert len(prices) == 1, f'harga tidak tepat 1: {text}'
    q = QTY.search(text)
    if not q: print('CATATAN isi per dus tidak tertulis di PDF, dihitung harga per dus:', ' '.join(text.split()))
    cells = [c.strip() for c in re.split(r'\s*\|\s*', text) if c.strip()]
    cells = [c for c in cells if not re.fullmatch(r'Rp', c) and not re.fullmatch(r'[\d.]+', c) or c == cells[0]]
    num = cells[0]
    body = [c for c in cells[1:] if not QTY.fullmatch(c) and not c.startswith('Rp')]
    # varian warna/keterangan yang terpisah baris (mis. "BLACK-BLUE / GOLD / PURPLE/ RED") ikut dihitung
    code, name, variant = '', body[0], ''
    if sub_has_code := r['sub'] in ('Shock Variasi Non Tabung', 'Shock Variasi Tabung', 'Oil Seal Shock'):
        code = body[0]; name = body[1] if len(body) > 1 else body[0]; variant = ' / '.join(body[2:]) if len(body) > 2 else ''
        if r['sub'] == 'Shock Variasi Non Tabung' and len(body) >= 2 and len(body) > 2: name, variant = body[1], ' '.join(body[2:])
    else:
        variant = ' '.join(body[1:])
    catname = f"{r['brand']} - {r['sub']}"
    c = cat(catname, f"Shockbreaker {r['brand']}", r['brand'])
    c['items'].append({'name': name if not code else code, 'variant': (name + (' ' + variant if variant else '')) if code and name != code else variant,
                       'code': code, 'pack_size': int(q.group(1)) if q else 1, 'pack_unit': q.group(2).lower() if q else 'dus', 'price_1': rp(prices[0]), 'price_5': None})
checks.append(('shock: baris vs harga', len(recs), sum(len(PRICE.findall(l)) for l in shock)))

# ---------- Koreksi yang dikonfirmasi pemilik ----------
# Tabel Scorch "As + Tabung" baris 56-59 di PDF memakai harga tabel "As Peredam Kejut Depan" (Rp115.000 / Rp76.000).
# Nama VIXION NEW, WIN, X RIDE sudah ada di baris 51-55 dengan harga benar -> baris salinan dibuang.
# XEON RC selalu sama harga dengan X RIDE di semua tabel lain -> diisi Rp190.000 (harga X RIDE di tabel ini). Mohon dikonfirmasi.
_c = cats['Scorch - As + Tabung Peredam Kejut Depan']['items']
_drop = {('VIXION NEW', 115000), ('WIN', 115000), ('X RIDE', 76000)}
_n = len(_c); _c[:] = [i for i in _c if (i['name'], i['price_1']) not in _drop]
assert _n - len(_c) == 3, 'baris salinan tidak ditemukan'
for i in _c:
    if i['name'] == 'XEON RC' and i['price_1'] == 76000: i['price_1'] = 190000; print('KOREKSI XEON RC (As + Tabung): 76.000 -> 190.000 (disamakan dengan X RIDE)')

# ---------- Validasi & laporan ----------
ok = True
for name, a, b in checks:
    print(('OK   ' if a == b else 'BEDA ') + f'{name}: {a} vs {b}'); ok &= (a == b)
total = 0
for n, c in cats.items():
    total += len(c['items']); print(f"  {c['group']:<28} {n:<55} {len(c['items'])} item")
print('TOTAL item:', total)
for n, c in cats.items():
    for it in c['items']:
        if it['price_5'] is not None and it['price_5'] > it['price_1']: print('PERIKSA 5 dus > 1 dus:', n, it['name'], it['variant'], it['price_1'], it['price_5'])
        if it['price_1'] < 1000 or it['price_1'] % 10: print('PERIKSA harga aneh:', n, it['name'], it['price_1'])
json.dump(cats, open('seed/pricelist_distributor.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
sys.exit(0 if ok else 1)
