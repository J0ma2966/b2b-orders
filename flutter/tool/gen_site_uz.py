#!/usr/bin/env python3
"""Делает lib/i18n_site.dart из узбекского словаря сайта (src/lib/i18n/uz.ts).

Приложение сначала ищет перевод в своём словаре (lib/i18n.dart), потом в словаре сайта.
Так переводятся и тексты, которые приходят с сервера на русском (статусы, причины и т. п.).
Запуск из папки flutter/:  python3 tool/gen_site_uz.py
"""
import json, re, pathlib

root = pathlib.Path(__file__).resolve().parents[1]
src = (root.parent / 'src/lib/i18n/uz.ts').read_text(encoding='utf-8')
pairs = {}
for line in src.splitlines():
    m = re.match(r'^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*"),?\s*$', line)
    if m:
        pairs[json.loads(m.group(1))] = json.loads(m.group(2))

def dart(s):
    return "'" + s.replace('\\', '\\\\').replace("'", "\\'").replace('$', '\\$').replace('\n', '\\n') + "'"

out = ['// Создано tool/gen_site_uz.py из src/lib/i18n/uz.ts. Не править вручную.',
       '// Запасной узбекский словарь: используется, если перевода нет в lib/i18n.dart.',
       '', 'const siteUz = <String, String>{']
out += [f'  {dart(k)}: {dart(v)},' for k, v in sorted(pairs.items())]
out += ['};', '']
(root / 'lib/i18n_site.dart').write_text('\n'.join(out), encoding='utf-8')
print(len(pairs), 'entries')
