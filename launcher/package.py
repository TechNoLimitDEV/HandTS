"""Run from project root before compiling the Windows launcher."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, sys
lite="--lite" in sys.argv
out=Path('dist')
out.mkdir(exist_ok=True)
payload=out/'app.zip'
with ZipFile(payload,'w',ZIP_DEFLATED) as archive:
    if lite:
        archive.write('dist/HandTS-Lite.html','index.html')
        for file in sorted(Path('src').glob('*.cjs')):
            archive.write(file)
        archive.write('package.json')
    for pattern in [] if lite else ['package.json','index.html','src/*.cjs','src/*.js','src/*.css','models/*.glb','assets/*.jpg']:
        for file in sorted(Path().glob(pattern)):
            archive.write(file)
key=hashlib.sha256(payload.read_bytes()).hexdigest()[:16]
(out/'bundle.h').write_text(f'#define APP L"app-{key}"\n#define SIZE {payload.stat().st_size}u\n')
