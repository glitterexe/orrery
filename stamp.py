"""Run this after changing any app file:  python3 stamp.py
It gives the app a new version number and lists every file's checksum in sw.js, so installed copies notice the update."""
import datetime, hashlib, json, pathlib, re
here = pathlib.Path(__file__).parent
files = sorted(p.name for p in here.iterdir() if p.suffix in ('.html', '.css', '.js', '.json', '.png', '.webmanifest') and p.name != 'sw.js')
sha = lambda name: hashlib.sha256((here / name).read_bytes()).hexdigest()
swap = lambda name, pattern, line: (here / name).write_text(re.sub(pattern, lambda _: line, (here / name).read_text(), count=1, flags=re.M))
swap('core.js', r"^const APP_VERSION = .*$", "const APP_VERSION = '';")
version = datetime.date.today().isoformat() + '.' + hashlib.sha256(''.join(map(sha, files)).encode()).hexdigest()[:6]
swap('core.js', r"^const APP_VERSION = .*$", f"const APP_VERSION = '{version}';      // written by stamp.py")
swap('sw.js', r"^const VERSION = .*$", f"const VERSION = '{version}';")
swap('sw.js', r"^const FILES = .*$", 'const FILES = ' + json.dumps({f: sha(f) for f in files}) + ';')
written = (here / 'sw.js').read_text()
assert written.count('const FILES = ') == 1 and all(f'"{f}": "{sha(f)}"' in written for f in files), 'sw.js was not written correctly'
print(version, len(files), 'files')
