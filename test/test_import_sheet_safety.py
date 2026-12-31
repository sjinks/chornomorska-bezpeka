"""Exercise safe spreadsheet staging through the actual command-line entry point."""

import csv
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from test_import_sheet import write_fixture

from scripts.import_sheet import import_sheet

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/import_sheet.py"


class ImportSheetSafetyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.script = self.root / "scripts" / SCRIPT.name
        self.script.parent.mkdir()
        shutil.copyfile(SCRIPT, self.script)
        self.source = self.root / "source.xlsx"
        self.catalog = self.root / "chornomorska-catalog.csv"
        self.stage = self.root / "chornomorska-catalog.next.csv"
        write_fixture(self.source)
        import_sheet(self.source, self.catalog)

        with self.catalog.open(encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            rows = list(reader)
            fields = reader.fieldnames + ["PDF"]
        # Simulate locally edited PDF metadata and an annotation omitted by XLSX.
        rows[0]["PDF"] = "https://example.invalid/article.pdf"
        rows[0]["Пошукові автори"] = "Редакційна позначка"
        rows[0]["Додаткові рубрики"] = "Редакційна рубрика"
        # The same year, issue and page can appear more than once.
        duplicate = dict(rows[0])
        duplicate["Назва статті"] = "Another article"
        rows.append(duplicate)
        with self.catalog.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields)
            writer.writeheader()
            writer.writerows(rows)
        self.original = self.catalog.read_bytes()

    def run_import(self, *arguments):
        return subprocess.run(
            [sys.executable, str(self.script), str(self.source), *map(str, arguments)],
            capture_output=True,
            text=True,
            check=False,
        )

    def test_default_stages_and_warns_without_touching_catalog(self):
        result = self.run_import()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.catalog.read_bytes(), self.original)
        self.assertIn("3 -> 2 publications", result.stdout)
        for field in ("PDF", "Пошукові автори", "Додаткові рубрики"):
            self.assertIn(f"WARNING: 2 existing {field} values", result.stdout)
        with self.stage.open(encoding="utf-8-sig", newline="") as handle:
            rows = list(csv.DictReader(handle))
        self.assertEqual(len(rows), 2)
        self.assertNotIn("PDF", rows[0])
        self.assertEqual(rows[0]["Пошукові автори"], "Мамедов Рустам")

    def test_explicit_output_refuses_to_overwrite_manual_data(self):
        result = self.run_import("--output", self.catalog)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("already exists", result.stderr)
        self.assertEqual(self.catalog.read_bytes(), self.original)

    def test_existing_edited_stage_is_not_overwritten(self):
        self.stage.write_bytes(b"manual edits")
        result = self.run_import()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.stage.read_bytes(), b"manual edits")
        self.assertEqual(self.catalog.read_bytes(), self.original)

    def test_explicit_apply_replaces_destination_after_warning(self):
        result = self.run_import("--output", self.catalog, "--apply")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("WARNING: 2 existing PDF values", result.stdout)
        self.assertNotEqual(self.catalog.read_bytes(), self.original)
        self.assertFalse(self.stage.exists())

    def test_bad_workbook_cannot_overwrite_even_with_apply(self):
        write_fixture(self.source, valid_headers=False)
        result = self.run_import("--output", self.catalog, "--apply")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.catalog.read_bytes(), self.original)

    def test_header_only_workbook_cannot_create_or_replace_catalog(self):
        write_fixture(self.source, header_only=True)
        staged = self.run_import()
        self.assertNotEqual(staged.returncode, 0)
        self.assertIn("no publications", staged.stderr)
        self.assertFalse(self.stage.exists())

        result = self.run_import("--output", self.catalog, "--apply")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("no publications", result.stderr)
        self.assertEqual(self.catalog.read_bytes(), self.original)

    def test_source_cannot_be_overwritten(self):
        original = self.source.read_bytes()
        result = self.run_import("--output", self.source, "--apply")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.source.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
