"""Build a Windows x64 ZIP. Only the explicitly listed files enter the archive."""
import json
import os
from pathlib import Path
import subprocess
import uuid
import shutil
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
out = root / 'out'
cache = out / 'portable-build'
manifest = root / 'src-tauri' / 'Cargo.toml'
target = 'x86_64-pc-windows-msvc'


def runtime_files():
    if 'PORTAU_VC_CRT' in os.environ:
        crt = Path(os.environ['PORTAU_VC_CRT'])
    else:
        choices = [p for key in ('ProgramFiles', 'ProgramFiles(x86)')
                   for p in Path(os.environ[key]).glob(
                       'Microsoft Visual Studio/*/*/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT')]
        if not choices:
            raise RuntimeError('Set PORTAU_VC_CRT to the x64 Microsoft.VC*.CRT redist directory')
        crt = max(choices, key=lambda p: tuple(map(int,p.parts[-3].split('.'))))
    for name in ['msvcp140.dll','msvcp140_1.dll','vcruntime140.dll','vcruntime140_1.dll']:
        yield name, (crt / name).read_bytes()


def rust_notices(metadata):
    parts = []
    for pkg in sorted(metadata['packages'],key=lambda pkg: pkg['name']):
        if not pkg['source']:
            continue
        folder = Path(pkg['manifest_path']).parent
        parts.append(f"\n=== {pkg['name']} {pkg['version']} ({pkg['license']}) ===\n")
        parts.append(pkg['repository'] or f"https://crates.io/crates/{pkg['name']}")
        for f in sorted(folder.iterdir()):
            if f.name.upper().startswith(('LICENSE', 'LICENCE', 'COPYING', 'NOTICE')) and f.is_file():
                parts.append(f.read_text(encoding='utf-8',errors='replace'))
    return '\n'.join(parts).encode('utf-8')


def main():
    if sys.platform != 'win32' or target not in subprocess.check_output(['rustc','-vV'],text=True):
        raise SystemExit('Use the Windows x64 MSVC Rust toolchain')
    version = json.loads((root/'package.json').read_text(encoding='utf-8'))['version']
    cache.mkdir(parents=True,exist_ok=True)
    common = ['--manifest-path',str(manifest),'--locked']
    subprocess.run(['cargo','build','--release',*common],cwd=root,check=True)
    meta = json.loads(subprocess.check_output(['cargo','metadata','--format-version','1',
                      '--filter-platform',target,*common],cwd=root))
    binary = Path(meta['target_directory']) / 'release' / 'portau-lens-public.exe'
    files = dict(runtime_files())
    files['Portau Lens.exe'] = binary.read_bytes()
    files['licenses/Rust.txt'] = rust_notices(meta)
    files['使用说明.txt'] = (root/'docs/PORTABLE.txt').read_bytes()
    folder = f'Portau Lens Public {version} Portable'
    archive = out / f'Portau-Lens-Public-{version}-Windows-x64-Portable.zip'
    staged = cache / (archive.name + '.tmp')
    with zipfile.ZipFile(staged,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,data in files.items():
            z.writestr(folder + '/' + name,data)
    with zipfile.ZipFile(staged) as z:
        if z.testzip() is not None:
            raise RuntimeError('Archive failed CRC check')
        check = cache / ('verify-' + uuid.uuid4().hex)
        check.mkdir()
        try:
            z.extractall(check)
            app = Path(check) / folder
            system = Path(os.environ['SystemRoot'])
            test_env = dict(os.environ, PATH=os.pathsep.join(map(str,[system / 'System32',system])))
            exe = app / 'Portau Lens.exe'
            subprocess.run([exe, '--self-test'], cwd=app, env=test_env, check=True, timeout=45)
            # The asset self-test never creates a WebView2 controller. Exercise
            # the actual unpacked EXE with fresh and obstructed browser profiles.
            for options in ([], ['--blocked-profile'], ['--blocked-storage']):
                subprocess.run(['node', root/'scripts/test-portable-window.cjs', exe, *options],
                               cwd=root, check=True, timeout=90)
        finally:
            shutil.rmtree(check)
    staged.replace(archive)
    print(archive)
    print(f'{archive.stat().st_size/2**20:.2f} MiB ZIP, {sum(map(len,files.values()))/2**20:.2f} MiB extracted')


if __name__ == '__main__':
    main()
