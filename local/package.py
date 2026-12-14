"""Build the Windows x64 portable ZIP from a committed source checkout."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
STEM = 'special-school-curriculum-review-local-v0.1.1-windows-x64'
APP_EXE = '特校課審通.exe'
REMOTE_BASELINE = '9bed14f821e1e8be874727d21be1a912f390f61cd7bc8e49a4efdc5fa320a361'


def output(*command, cwd=ROOT):
    return subprocess.check_output(command, cwd=cwd, text=True).strip()


def sha(path):
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


def files_in(folder):
    return sorted(path for path in folder.rglob('*') if path.is_file())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--go', default='go', help='Path to the Go 1.27.5 executable')
    parser.add_argument('--output', type=Path, default=ROOT / 'portable-build')
    args = parser.parse_args()
    if (ROOT / '.git').exists():
        if output('git', 'status', '--porcelain'):
            parser.error('Commit source changes so the manifest can identify them.')
        revision = output('git', 'rev-parse', 'HEAD')
    else:
        stamp = ROOT / 'SOURCE_REVISION.txt'
        revision = stamp.read_text(encoding='ascii').strip() if stamp.exists() else ''
        if not re.fullmatch(r'[0-9a-f]{40}|[0-9a-f]{64}', revision):
            parser.error('Use the original Git checkout or the fixed source ZIP with SOURCE_REVISION.txt.')
    version = output(args.go, 'env', 'GOVERSION', cwd=ROOT / 'local')
    if version != 'go1.27.5':
        parser.error(f'Expected go1.27.5, found {version}.')
    goroot = Path(output(args.go, 'env', 'GOROOT', cwd=ROOT / 'local'))
    dist = args.output.resolve()
    dist.mkdir(parents=True, exist_ok=True)
    npm = 'npm.cmd' if os.name == 'nt' else 'npm'
    subprocess.run([npm, 'run', 'build:local'], cwd=ROOT, check=True)

    with tempfile.TemporaryDirectory(dir=dist) as scratch:
        stage = Path(scratch) / '特校課審通 Local v0.1.1'
        stage.mkdir()
        shutil.copytree(ROOT / 'local-dist', stage / 'app')
        shutil.copy2(goroot / 'LICENSE', stage / 'app' / 'notices' / 'Go.txt')
        for filename in ('使用說明.txt', 'PRIVACY_LOCAL.md', 'WINDOWS_ACCEPTANCE.md', 'CHANGELOG_LOCAL.md'):
            shutil.copy2(ROOT / 'local' / filename, stage / filename)
        for filename in ('LICENSE', 'THIRD_PARTY.md'):
            shutil.copy2(ROOT / filename, stage / filename)
        with (stage / 'THIRD_PARTY.md').open('a', encoding='utf-8') as notices:
            notices.write('\n- Windows 啟動器使用 Go 1.27.5 標準函式庫。授權見 [Go.txt](app/notices/Go.txt)。工作台授權檔收錄於 [app/notices](app/notices)。\n')
        subprocess.run(
            [args.go, 'build', '-trimpath', '-buildvcs=false', '-ldflags=-s -w', '-o', str(stage / APP_EXE), '.'],
            cwd=ROOT / 'local',
            env=dict(os.environ, GOOS='windows', GOARCH='amd64', CGO_ENABLED='0', GOTOOLCHAIN='local'),
            check=True,
        )
        manifest = {
            'version': 'Local v0.1.1',
            'status': 'test build / Windows acceptance pending',
            'target': 'windows/amd64',
            'origin': 'http://127.0.0.1:18742',
            'sourceRevision': revision,
            'officialV142Revision': REMOTE_BASELINE,
            'go': version,
            'node': output('node', '--version'),
            'npm': output(npm, '--version'),
            'launcherSHA256': sha(stage / APP_EXE),
        }
        (stage / 'VERSION.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
        (stage / 'SHA256SUMS.txt').write_text(
            ''.join(f'{sha(path)}  {path.relative_to(stage).as_posix()}\n' for path in files_in(stage)),
            encoding='utf-8', newline='\n',
        )
        archive = Path(scratch) / (STEM + '.zip')
        with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for path in files_in(stage):
                info = zipfile.ZipInfo(path.relative_to(stage.parent).as_posix(), (2026, 12, 14, 0, 0, 0))
                z.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
        result = dist / archive.name
        archive.replace(result)
        print(f'{sha(result)}  {result}')


if __name__ == '__main__':
    main()
