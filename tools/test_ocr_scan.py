"""Exercise the OCR bridge without starting the desktop window."""
import ast
import base64
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


class OCRScan(unittest.TestCase):
    def test_keeps_uncertain_words_in_readable_lines(self):
        source = Path(__file__).resolve().parents[1] / "launch.py"
        tree = ast.parse(source.read_text(encoding="utf-8"))
        scan = next(node for node in ast.walk(tree)
                    if isinstance(node, ast.FunctionDef) and node.name == "ocr_image")
        commands = []

        def spawn(args, job):
            commands.append(args)
            rows = [
                (1, 1, 1, 99, "This"),
                (1, 1, 2, 12, "isn't"),
                (1, 1, 3, 92, "certain."),
                (1, 2, 1, 10, "noise"),
                (2, 1, 1, 84, "Next line."),
                (3, 1, 1, 95, "in the"),
                (3, 1, 2, 18, "2000s,'*"),
                (3, 1, 3, 96, "most"),
                (3, 1, 4, 12, "==="),
            ]
            tsv = "\n".join(f"5\t1\t1\t{par}\t{line}\t{i}\t20\t40\t60\t40\t{conf}\t{word}"
                            for par, line, i, conf, word in rows)
            Path(args[2] + ".tsv").write_text("header\n" + tsv, encoding="utf-8")
            return args

        namespace = {
            "base64": base64, "os": os, "subprocess": subprocess, "tempfile": tempfile,
            "_tess_exe": lambda: "tesseract", "_ocr_spawn": spawn,
            "_ocr_wait": lambda process, job: (0, b"", b""), "_OCR_DEAD": set(), "OCR_ENGINE": 2,
        }
        exec(compile(ast.Module(body=[scan], type_ignores=[]), str(source), "exec"), namespace)
        image = base64.b64encode(b"\x89PNG" + b" " * 2000).decode()
        result = namespace["ocr_image"](None, image, 300 / 72)
        self.assertTrue(result["ok"])
        self.assertEqual(result["text"], "This isn't certain.\nNext line.\nin the 2000s,'* most")  # a low-confidence word inside a readable line is kept
        self.assertEqual([word["t"] for word in result["words"]], ["This", "isn't", "certain.", "Next line.", "in the", "2000s,'*", "most"])
        self.assertEqual(result["words"][0]["x"], 4.8)
        self.assertIn("300", commands[0])
        self.assertEqual(result["v"], 2)  # the page is stamped, so older OCR can be found and read again

    def test_prefers_bundled_ocr_and_passes_tessdata_dir(self):
        source = Path(__file__).resolve().parents[1] / "launch.py"
        tree = ast.parse(source.read_text(encoding="utf-8"))
        tess_fn = next(node for node in ast.walk(tree)
                       if isinstance(node, ast.FunctionDef) and node.name == "_tess_exe")
        scan_fn = next(node for node in ast.walk(tree)
                       if isinstance(node, ast.FunctionDef) and node.name == "ocr_image")
        with tempfile.TemporaryDirectory() as td:
            app = Path(td) / "app"
            bundled = app / "ocr" / "tesseract.exe"
            trained = app / "ocr" / "tessdata" / "eng.traineddata"
            other = Path(td) / "system" / "tesseract.exe"
            bundled.parent.mkdir(parents=True)
            trained.parent.mkdir(parents=True)
            other.parent.mkdir(parents=True)
            bundled.write_bytes(b"")
            trained.write_bytes(b"")
            other.write_bytes(b"")
            ns = {
                "os": os,
                "shutil": type("Shutil", (), {"which": staticmethod(lambda _: str(other))})(),
                "APP_DIR": str(app),
                "ROOT": str(Path(td) / "data"),
                "_TESS": {"checked": False, "path": None},
            }
            exec(compile(ast.Module(body=[tess_fn], type_ignores=[]), str(source), "exec"), ns)
            self.assertEqual(ns["_tess_exe"](), str(bundled))

            commands = []

            def spawn(args, job):
                commands.append(args)
                Path(args[2] + ".tsv").write_text("header\n5\t1\t1\t1\t1\t1\t20\t40\t60\t40\t95\tHello\n", encoding="utf-8")
                return args

            scan_ns = {
                "base64": base64, "os": os, "subprocess": subprocess, "tempfile": tempfile,
                "_tess_exe": lambda: str(bundled), "_ocr_spawn": spawn,
                "_ocr_wait": lambda process, job: (0, b"", b""), "_OCR_DEAD": set(), "OCR_ENGINE": 2,
            }
            exec(compile(ast.Module(body=[scan_fn], type_ignores=[]), str(source), "exec"), scan_ns)
            image = base64.b64encode(b"\x89PNG" + b" " * 2000).decode()
            result = scan_ns["ocr_image"](None, image, 300 / 72)
            self.assertTrue(result["ok"])
            self.assertIn("--tessdata-dir", commands[0])
            idx = commands[0].index("--tessdata-dir")
            self.assertEqual(commands[0][idx + 1], str(app / "ocr" / "tessdata"))


if __name__ == "__main__":
    unittest.main()
