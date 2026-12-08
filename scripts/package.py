"""Build a static-only release; never discover public files with recursive globs."""
from pathlib import Path
import argparse
import zipfile

PUBLIC_FILES = (
    '.htaccess', 'index.html', 'style.css', 'game.js', 'config.js', 'dictionary.js',
    'engine.js', 'input.js', 'records.js', 'rectangles.js', 'resolution.js',
    'shapes.js', 'words.js', 'mouse.js', 'assets/jmdict-words.json', 'assets/jmdict-data.js', 'assets/jmdict-metadata.json', 'assets/japanese_dictionary.json', 'licenses/japanese_dictionary_LICENSE.txt', 'licenses/JMdict-licence.html', 'assets/icon.svg', 'assets/fonts/NotoSansJP.woff2',
    'assets/fonts/OFL.txt', 'licenses/dictionary-MIT.txt',
)

def build(source, output):
    root = Path(source).resolve()
    paths = []
    for name in PUBLIC_FILES:
        path = root / name
        if not path.is_file() or not path.resolve().is_relative_to(root):
            raise ValueError(f'Missing or unsafe public file: {name}')
        for part in [path, *path.parents]:
            if part == root:
                break
            if part.is_symlink():
                raise ValueError(f'Symlink is not a release asset: {name}')
        paths.append((path, name))
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path, name in paths:
            archive.write(path, name)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError('Archive integrity check failed')
    print(f'{len(paths)} static public files: {output}')

if __name__ == '__main__':
    default_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=default_root)
    parser.add_argument('--output', type=Path, default=default_root / 'release/kotoblock-web.zip')
    args = parser.parse_args()
    build(args.source, args.output)
