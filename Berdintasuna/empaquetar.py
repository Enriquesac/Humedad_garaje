"""Crea la versión autónoma y el ZIP a partir del mismo código y los mismos datos."""
from base64 import b64encode
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parent

def read(name):
    return (ROOT / name).read_text(encoding="utf-8")

def url(name, mime):
    return 'data:' + mime + ';base64,' + b64encode((ROOT / name).read_bytes()).decode('ascii')

def script(name):
    code = read(name).replace("vendor/garaje.svg", logo).replace('\x00', r'\x00')
    if '</script' in code.lower():
        raise ValueError('Revisar contenido del script: '+name)
    return '<script>\n'+code+'\n</script>'

logo = url("vendor/garaje.svg", "image/svg+xml")
css = read("styles.css").replace("vendor/inter.woff2", url("vendor/inter.woff2", "font/woff2"))
html = read("index.html").replace("vendor/garaje.svg", logo)
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n'+css+'\n</style>')
pattern = r'<script defer src="([^"]+)"></script>'
scripts = '\n'.join(script(name) for name in re.findall(pattern,html))
html = re.sub(pattern,'',html)
licenses = '\n'.join(p.name+'\n'+read(p) for p in sorted((ROOT/'vendor').glob('*LICENSE.txt')))
html = html.replace('</body>', scripts+'\n<!-- \n'+licenses.replace('--','- -')+'\n-->\n</body>')
out = ROOT.parent / "Berdintasuna.html"
out.write_text(html, encoding="utf-8")
with zipfile.ZipFile(ROOT.parent/'Berdintasuna.zip','w',zipfile.ZIP_DEFLATED) as z:
    for path in sorted(ROOT.rglob('*')):
        if path.is_file() and path.suffix in {'.html','.css','.js','.cjs','.svg','.py','.woff2','.txt','.md'}:
            z.write(path, path.relative_to(ROOT.parent))
with zipfile.ZipFile(ROOT.parent/'Berdintasuna-GitHub.zip','w',zipfile.ZIP_DEFLATED) as z:
    z.write(out,out.name)
    for name in ['README.md','analisis.js','app.js','archivos.js','styles.css','pruebas.cjs','empaquetar.py']:
        z.write(ROOT/name,ROOT.name+'/'+name)
print(out.name, out.stat().st_size, 'bytes')
