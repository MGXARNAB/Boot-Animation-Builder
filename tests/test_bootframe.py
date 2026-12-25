#!/usr/bin/env python3
"""
Automated Test Suite for BootFrame Studio
=========================================
Run with: python3 -m unittest discover -s tests -v
"""

from __future__ import annotations

import ast
import importlib.util
import io
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
import zipfile

ROOT = Path(__file__).resolve().parent.parent
UI_DIR = ROOT / "ui"


def _load_bootframe_module():
    """Import bootframe.py (using real Flask if installed, or a minimal test stub)."""
    src_dir = str(ROOT / "src")
    if src_dir not in sys.path:
        sys.path.insert(0, src_dir)

    try:
        import flask  # noqa: F401
    except ImportError:
        mock_flask = types.ModuleType("flask")

        class _DummyApp:
            def __init__(self, _name):
                self.config = {}
                self.routes = {}

            def before_request(self, fn):
                return fn

            def after_request(self, fn):
                return fn

            def errorhandler(self, _code):
                return lambda fn: fn

            def route(self, rule, **_kw):
                def dec(fn):
                    self.routes[rule] = fn
                    return fn
                return dec

        mock_flask.Flask = _DummyApp
        mock_flask.Response = lambda *a, **k: (a, k)
        mock_flask.abort = lambda code: (_ for _ in ()).throw(RuntimeError(f"HTTP {code}"))
        mock_flask.jsonify = lambda obj: obj
        mock_flask.request = types.SimpleNamespace(
            method="GET", headers={}, args={}, path="/", host="127.0.0.1:5050"
        )
        mock_flask.send_file = lambda *a, **k: (a, k)
        mock_flask.stream_with_context = lambda fn: fn
        sys.modules["flask"] = mock_flask

    if "bootframe.server" in sys.modules:
        return sys.modules["bootframe.server"]
    spec = importlib.util.spec_from_file_location("bootframe.server", str(ROOT / "src" / "bootframe" / "server.py"))
    mod = importlib.util.module_from_spec(spec)
    sys.modules["bootframe.server"] = mod
    spec.loader.exec_module(mod)
    return mod


def _load_install_module():
    if "install" in sys.modules:
        return sys.modules["install"]
    spec = importlib.util.spec_from_file_location("install", str(ROOT / "scripts" / "install.py"))
    mod = importlib.util.module_from_spec(spec)
    sys.modules["install"] = mod
    spec.loader.exec_module(mod)
    return mod


def _hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _contrast_ratio(fg_hex: str, bg_hex: str) -> float:
    def rel_lum(rgb):
        vals = []
        for c in rgb:
            s = c / 255.0
            vals.append(s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4)
        return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2]

    l1 = rel_lum(_hex_to_rgb(fg_hex))
    l2 = rel_lum(_hex_to_rgb(bg_hex))
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


class TestSyntaxAndScripts(unittest.TestCase):
    def test_python_files_parse_and_compile(self):
        for rel in ("bootframe.py", "app.py", "installer.py", "src/bootframe/__init__.py", "src/bootframe/__main__.py", "src/bootframe/server.py", "scripts/install.py"):
            path = ROOT / rel
            src = path.read_text(encoding="utf-8")
            ast.parse(src)
            compile(src, str(path), "exec")

    def test_shell_scripts_syntax(self):
        bash = shutil.which("bash")
        if not bash:
            self.skipTest("bash not available")
        for rel in ("installer.sh", "scripts/install_linux.sh", "scripts/start_linux.sh"):
            res = subprocess.run([bash, "-n", str(ROOT / rel)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, f"Syntax error in {rel}: {res.stderr}")

    def test_windows_batch_uses_crlf(self):
        raw = (ROOT / "scripts" / "start_windows.bat").read_bytes()
        self.assertIn(b"\r\n", raw)




    def test_shell_scripts_handle_piped_stdin_without_unbound_bash_source(self):
        for rel in ("installer.sh", "scripts/install_linux.sh"):
            text = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn("${BASH_SOURCE[0]:-}", text, f"{rel} must guard BASH_SOURCE[0] for curl | bash")

    def test_root_compatibility_shims_present(self):
        for rel in ("app.py", "installer.py", "installer.sh", ".gitignore"):
            self.assertTrue((ROOT / rel).is_file(), f"Missing {rel}")

    def test_clean_project_layout_and_resolved_paths(self):
        bf = _load_bootframe_module()
        self.assertEqual(bf.BASE_DIR, ROOT.resolve())
        self.assertEqual(bf.UI_DIR, (ROOT / "ui").resolve())
        self.assertTrue((bf.UI_DIR / "index.html").is_file())
        self.assertTrue((ROOT / "docs" / "CHANGELOG.md").is_file())


class TestSecurityAndSanitization(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bf = _load_bootframe_module()

    def test_same_origin_guard_rejects_null_and_cross_origin(self):
        self.assertTrue(self.bf._is_same_origin("http://127.0.0.1:5050", "127.0.0.1:5050"))
        self.assertFalse(self.bf._is_same_origin("null", "127.0.0.1:5050"))
        self.assertFalse(self.bf._is_same_origin("", "127.0.0.1:5050"))
        self.assertFalse(self.bf._is_same_origin("https://evil.example", "127.0.0.1:5050"))

    def test_windows_filename_sanitization(self):
        self.assertEqual(self.bf.sanitize_zip_filename("CON.zip"), "Custom_BootAnimation_KSU.zip")
        self.assertEqual(self.bf.sanitize_zip_filename("NUL"), "Custom_BootAnimation_KSU.zip")
        self.assertEqual(self.bf.sanitize_zip_filename("my:bad*file?"), "my_bad_file_.zip")

    def test_zip_member_safety(self):
        self.assertTrue(self.bf.is_safe_zip_member("part0/00001.png"))
        self.assertTrue(self.bf.is_safe_zip_member("anim/part0/00001.png"))
        self.assertFalse(self.bf.is_safe_zip_member("../escape.txt"))
        self.assertFalse(self.bf.is_safe_zip_member("/etc/passwd"))
        self.assertFalse(self.bf.is_safe_zip_member("C:/Windows/evil.dll"))
        self.assertFalse(self.bf.is_safe_zip_member("part0//00001.png"))

    def test_shell_and_prop_sanitization(self):
        self.assertEqual(self.bf.clean_prop_value("line1\r\nline2\x00"), "line1 line2")
        quoted = self.bf.sh_single_quote("test'; rm -rf / #")
        self.assertTrue(quoted.startswith("'") and quoted.endswith("'"))
        self.assertIn("'\"'\"'", quoted)


class TestBootAnimationPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bf = _load_bootframe_module()

    def test_infinite_loop_bootloop_guard(self):
        self.assertEqual(
            self.bf.resolve_part_directive({"role": "loop", "part_type": "c", "play_count": 0, "pause": 0}, "custom"),
            ("p", 0, 0),
        )
        self.assertEqual(
            self.bf.resolve_part_directive({"role": "intro", "part_type": "c", "play_count": 2, "pause": 5}, "custom"),
            ("c", 2, 5),
        )

    def test_parse_desc_txt_bom_crlf_nested(self):
        raw = "\ufeff720 1600 30\r\np 1 0 anim/part0\r\np 0 0 anim/part1\r\n"
        parsed = self.bf.parse_desc_txt(raw)
        self.assertEqual((parsed["width"], parsed["height"], parsed["fps"]), (720, 1600, 30))
        self.assertEqual([p["path"] for p in parsed["parts"]], ["anim/part0", "anim/part1"])

    def test_premade_build_end_to_end_with_real_png_and_donor(self):
        try:
            from PIL import Image
            buf = io.BytesIO()
            Image.new("RGB", (32, 32), (20, 80, 45)).save(buf, format="PNG")
            png_bytes = buf.getvalue()
        except ImportError:
            png_bytes = b"\x89PNG\r\n\x1a\nFAKEPNGDATA"

        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            premade = td_path / "premade_bad.zip"
            with zipfile.ZipFile(premade, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("desc.txt", b"\xef\xbb\xbf720 1600 30\r\np 0 0 anim/part0\r\n")
                zf.writestr("anim/part0/00000.png", png_bytes)
                zf.writestr("anim/part0/00001.png", png_bytes)

            donor = td_path / "donor.zip"
            with zipfile.ZipFile(donor, "w", compression=zipfile.ZIP_STORED) as zf:
                zf.writestr("module.prop", "id=old_id\r\nname=Old\r\n")
                zf.writestr("customize.sh", "#!/system/bin/sh\r\nui_print 'donor'\r\n")

            meta = self.bf.inspect_premade_bootanim(premade)
            self.assertTrue(meta["needs_fix"])
            self.assertEqual(meta["total_frames"], 2)

            out_zip = td_path / "BootFrame_Test_KSU.zip"
            self.bf.BUILD_LOCK.acquire()
            job = self.bf.BuildJob(job_id="utest001", mode="premade")
            self.bf.execute_premade_build(
                job,
                {
                    "premade_zip_path": str(premade),
                    "donor_path": str(donor),
                    "output_path": str(out_zip),
                    "media_dir": "system/product/media",
                    "include_dark": True,
                    "module_prop": {
                        "id": "bootframe_xmas",
                        "name": "Holiday Boot",
                        "version": "v1.0",
                        "versionCode": "1",
                        "author": "mgxarnab",
                        "description": "Test holiday build",
                    },
                },
            )
            self.assertEqual(job.status, "done", job.error)
            self.assertTrue(out_zip.is_file())
            self.bf.verify_module_zip(out_zip, "system/product/media", True)

            # Verify donor customize.sh had CRLF stripped & credit appended
            with zipfile.ZipFile(out_zip, "r") as zf:
                cust = zf.read("customize.sh")
                self.assertNotIn(b"\r", cust)
                self.assertIn(b"@mgxarnab", cust)


class TestUpgradeMigrationAndInstaller(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bf = _load_bootframe_module()
        cls.inst = _load_install_module()

    def test_legacy_work_dir_migration_is_non_destructive_and_idempotent(self):
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            legacy = td_path / ".bootanim_studio_work"
            (legacy / "uploads").mkdir(parents=True)
            (legacy / "uploads" / "clip1.mp4").write_bytes(b"video-data")

            new_dir = td_path / ".bootframe_studio_work"
            res1 = self.bf.migrate_legacy_work_dir(legacy, new_dir)
            self.assertTrue(res1["migrated"])
            self.assertEqual(res1["copied_uploads"], 1)
            self.assertTrue((new_dir / "uploads" / "clip1.mp4").is_file())
            self.assertTrue((legacy / "uploads" / "clip1.mp4").is_file())

            # Second run should be a clean no-op
            res2 = self.bf.migrate_legacy_work_dir(legacy, new_dir)
            self.assertFalse(res2["migrated"])

    def test_installer_safe_zip_extraction_and_multidistro_support(self):
        self.assertEqual(set(self.inst.LINUX_PM_SPECS.keys()), {"apt", "dnf", "pacman", "zypper"})
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            fake_zip = td_path / "repo.zip"
            with zipfile.ZipFile(fake_zip, "w") as zf:
                zf.writestr("BootFrame-main/bootframe.py", "print('ok')\n")
                zf.writestr("BootFrame-main/ui/index.html", "<html></html>\n")
                zf.writestr("BootFrame-main/../evil.txt", "blocked")
            out = td_path / "out"
            cnt = self.inst.extract_github_zip_safely(fake_zip, out)
            self.assertEqual(cnt, 2)
            self.assertTrue((out / "bootframe.py").is_file())
            self.assertFalse((td_path / "evil.txt").exists())


class TestUIAccessibilityAndChristmasTheme(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (UI_DIR / "index.html").read_text(encoding="utf-8")
        cls.css = (UI_DIR / "style.css").read_text(encoding="utf-8")
        cls.js = (UI_DIR / "app.js").read_text(encoding="utf-8")

    def test_platform_neutral_ui_no_debian_or_linux_lockin(self):
        for name, text in (("index.html", self.html), ("style.css", self.css), ("app.js", self.js)):
            self.assertIsNone(re.search(r"\bdebian\b", text, re.I), f"Found 'Debian' in {name}")
            self.assertIsNone(re.search(r"\blinux\b", text, re.I), f"Found 'Linux' in {name}")
        self.assertIn("BootFrame Studio", self.html)
        self.assertNotIn("desktop-gate", self.html)

    def test_dom_ids_and_svg_icons_consistent(self):
        html_ids = set(re.findall(r'\bid="([^"]+)"', self.html))
        js_ids = set(re.findall(r"\$\('([^']+)'\)", self.js))
        self.assertEqual(sorted(js_ids - html_ids), [])

        pids_match = re.search(r"const PIDS = \[([^\]]+)\]", self.js)
        self.assertIsNotNone(pids_match)
        pids = re.findall(r"'([^']+)'", pids_match.group(1))
        self.assertEqual([p for p in pids if p not in html_ids], [])

        svg_symbols = set(re.findall(r'<symbol id="i-([^"]+)"', self.html))
        used_icons = set(re.findall(r'href="#i-([^"]+)"', self.html)) | set(re.findall(r"IC\('([^']+)'\)", self.js)) | {"play", "pause"}
        self.assertEqual(sorted(used_icons - svg_symbols), [])

    def test_accessibility_and_mobile_responsiveness(self):
        self.assertIn('class="skip-link"', self.html)
        self.assertIn('role="progressbar"', self.html)
        self.assertIn('role="log"', self.html)
        self.assertIn('role="radiogroup"', self.html)
        self.assertIn('aria-pressed="false"', self.html)
        self.assertIn("@media (max-width: 1099px)", self.css)
        self.assertIn("@media (max-width: 760px)", self.css)

        # Ensure no unlinked <label> elements exist without `for` or a nested input
        for m in re.finditer(r"<label([^>]*)>(.*?)</label>", self.html, re.S):
            attrs, body = m.group(1), m.group(2)
            has_for = "for=" in attrs
            has_input = "<input" in body
            self.assertTrue(has_for or has_input, f"Orphan <label> found: {m.group(0)}")

    def test_legacy_browser_pref_migration_present(self):
        self.assertIn("bootframe_studio_prefs_v1", self.js)
        self.assertIn("bas_desktop_v2_prefs", self.js)

    def test_christmas_theme_rules_snow_safety_and_wcag_contrast(self):
        self.assertEqual(self.css.count("{"), self.css.count("}"))
        self.assertGreater(self.css.index(":root[data-theme=christmas]"), self.css.index(":root[data-accent=teal]"))
        self.assertIn(":root[data-theme=christmas-light]", self.css)
        self.assertIn("pointer-events: none;", self.css.split(".snow-canvas")[1][:220])
        self.assertIn(".snow-canvas { display: none !important; }", self.css)
        self.assertNotIn("<audio", self.html.lower())
        self.assertNotIn("new Audio", self.js)

        # Verify WCAG AA (>= 4.5:1) contrast on primary text, muted text, and accent buttons
        palettes = {
            "dark": ("#ece7f3", "#a49fb0", "#212029", "#2a145c", "#c8b6ff"),
            "light": ("#1b1922", "#595466", "#ffffff", "#ffffff", "#5e43a3"),
            "christmas": ("#f6f2ea", "#a4bfb2", "#162820", "#260508", "#ff7a7a"),
            "christmas-light": ("#14231c", "#4a6357", "#ffffff", "#ffffff", "#b81f30"),
        }
        for name, (tx, mu, s1, on_ac, ac) in palettes.items():
            self.assertGreaterEqual(_contrast_ratio(tx, s1), 7.0, f"{name} primary text contrast low")
            self.assertGreaterEqual(_contrast_ratio(mu, s1), 4.5, f"{name} muted text contrast low")
            self.assertGreaterEqual(_contrast_ratio(on_ac, ac), 4.5, f"{name} button contrast low")


if __name__ == "__main__":
    unittest.main()
