import re, json, sys
# Mengubah teks hasil `pdftotext -layout` pricelist menjadi seed/pricelist.json
txt = open(sys.argv[1], encoding='utf-8').read()
cat = brand = None
out = {}
for line in txt.splitlines():
    if 'KINGLAND' in line: brand = 'Kingland'
    if 'HOT53 PRODUCT' in line: brand = 'HOT53'
    if re.search(r'tipe tube\s*$', line, re.I) and 'less' not in line.lower(): cat = ('Ban Luar Motor Tube', 'Kingland')
    if re.search(r'tipe tubeless', line, re.I): cat = ('Ban Luar Motor Tubeless', 'Kingland')
    if re.match(r'\s*GEAR SET\s*$', line): cat = ('Gear Set Motor', 'HOT53')
    m = re.match(r'\s*(\d+)\s+(.+?)\s+Rp\s*([\d.]+)\s+Rp\s*([\d.]+)\s*$', line)
    if m and cat:
        def num(x):
            if re.fullmatch(r'\d+\.\d{2}', x): x += '0'   # '160.00' di PDF = 160.000 (nol terpotong)
            return int(x.replace('.', ''))
        p1, p5 = num(m.group(3)), num(m.group(4))
        out.setdefault(cat[0], {'brand': cat[1], 'items': []})['items'].append(
            {'name': m.group(2).strip(), 'price_1': p1, 'price_5': p5, 'raw': [m.group(3), m.group(4)]})
json.dump(out, open('seed/pricelist.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for c, v in out.items():
    print(c, len(v['items']))
    for i in v['items']:
        d = i['price_1'] - i['price_5']
        if d != 5000: print('  ANOMALI selisih', d, i['name'], i['raw'])
