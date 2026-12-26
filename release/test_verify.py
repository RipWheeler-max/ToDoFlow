"""Offline regression checks for the website and the downloads it advertises."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

import render_site
from verify import FORMATS, check, verify, HOME


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.site = self.root/'checkout'
        self.dist = self.site/'dist'
        (self.dist/'files').mkdir(parents=True)
        (self.site/'.openai').mkdir()
        (self.site/'.openai/hosting.json').write_text(
            '{"project_id":"appgprj_6b268929ad048191880a32a1751249e8"}')
        src = Path(__file__).resolve().parent
        shutil.copytree(src/'web', self.root/'release/web')
        (self.root/'client/public').mkdir(parents=True)
        (self.root/'client/public/icon.png').write_bytes(b'test')
        self.version = json.loads((src.parent/'client/package.json').read_bytes())['version']
        (self.root/'client/package.json').write_text(json.dumps({'version':self.version}))
        packages = {}
        for key, (_, pattern) in FORMATS.items():
            name = pattern.format(self.version)
            body = ('isolated test ' + key).encode()
            (self.dist/'files'/name).write_bytes(body)
            packages[key] = dict(file=name, size=len(body), sha256=hashlib.sha256(body).hexdigest())
        self.manifest = dict(version=self.version, packages=packages)
        (self.root/f'release/v{self.version}.json').write_text(json.dumps(self.manifest))
        with patch.dict(os.environ, TODOFLOW_SITE_DIR=str(self.site)), \
                patch.object(render_site, '__file__', str(self.root/'release/render_site.py')):
            render_site.render()
        self.files = {f.relative_to(self.dist).as_posix():f.read_bytes()
                      for f in self.dist.rglob('*') if f.is_file()}

    def validate(self):
        check(self.version, self.manifest, self.files.__getitem__)

    def test_verify_downloads_from_homepage(self):
        urls = []
        def download(url):
            urls.append(url)
            return self.files[url.removeprefix(HOME) or 'index.html']
        with patch('verify.get', download), patch('verify.__file__', str(self.root/'release/verify.py')):
            verify()
        self.assertCountEqual(urls, [HOME, HOME+'release.json'] +
                              [HOME+name for name in self.files if name.startswith('files/')])

    def test_reject_stale_windows_label(self):
        self.files['index.html'] = self.files['index.html'].replace(
            ('<small>v'+self.version).encode(), b'<small>v0.3.3', 1)
        with self.assertRaisesRegex(ValueError, 'Windows card'):
            self.validate()

    def test_reject_swapped_downloads(self):
        page = self.files['index.html']
        self.files['index.html'] = page.replace(b'ToDoFlow-Windows-x64-', b'TEMP-', 1).replace(
            b'ToDoFlow-macOS-arm64-', b'ToDoFlow-Windows-x64-', 1).replace(b'TEMP-', b'ToDoFlow-macOS-arm64-', 1)
        with self.assertRaisesRegex(ValueError, 'Windows card'):
            self.validate()

    def test_reject_stale_manifest(self):
        self.files['release.json'] = b'{}'
        with self.assertRaisesRegex(ValueError, 'manifest'):
            self.validate()

    def test_reject_wrong_apk_even_at_same_size(self):
        name = 'files/' + self.manifest['packages']['apk']['file']
        self.files[name] = b'x' * len(self.files[name])
        with self.assertRaisesRegex(ValueError, 'Invalid package'):
            self.validate()

    def test_reject_replacing_existing_version(self):
        (self.dist/'files'/self.manifest['packages']['win']['file']).write_bytes(b'older bytes')
        with self.assertRaisesRegex(ValueError, 'bump version'):
            render_site.check_existing(self.dist, self.manifest)

    def test_reject_rollback(self):
        (self.dist/'files/ToDoFlow-Android-99.0.0.apk').touch()
        with self.assertRaisesRegex(ValueError, 'newer download'):
            render_site.check_existing(self.dist, self.manifest)

    def test_reject_different_site(self):
        (self.site/'.openai/hosting.json').write_text('{"project_id":"other"}')
        with patch.dict(os.environ, TODOFLOW_SITE_DIR=str(self.site)), self.assertRaises(ValueError):
            render_site.site_dist(self.root)


if __name__ == '__main__':
    unittest.main()
