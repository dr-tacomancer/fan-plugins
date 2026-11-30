"""Tests for scripts/coverage_report.py.

They run from hand-written istanbul JSON and temporary files, so they need neither Node nor a
real Vitest run. Run with `python3 -m unittest discover -s scripts`.
"""

from __future__ import annotations

import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import coverage_report as cr  # noqa: E402


def _loc(line: int) -> dict[str, Any]:
    """Build an istanbul location spanning one line."""
    return {"start": {"line": line, "column": 0}, "end": {"line": line, "column": 10}}


def _file(root: str, rel: str) -> dict[str, Any]:
    """Build one file's istanbul coverage with known counts.

    Statements on lines 1, 2, 2, 5, 6, 7 with counts 1, 0, 3, 0, 0, 2. So 3 of 6 statements ran;
    lines 1, 2 and 7 ran and 5 and 6 did not (3 of 5 lines). Two functions, one called. An `if`
    with both arms taken, and an `a && b && c` whose third operand never ran.
    """
    statement_lines = [1, 2, 2, 5, 6, 7]
    counts = [1, 0, 3, 0, 0, 2]
    return {
        "path": f"{root}/{rel}",
        "statementMap": {str(i): _loc(line) for i, line in enumerate(statement_lines)},
        "s": {str(i): c for i, c in enumerate(counts)},
        "fnMap": {"0": {"name": "a", "loc": _loc(1)}, "1": {"name": "b", "loc": _loc(5)}},
        "f": {"0": 4, "1": 0},
        "branchMap": {
            "0": {"type": "if", "loc": _loc(2), "locations": [_loc(2), _loc(2)]},
            "1": {
                "type": "binary-expr",
                "loc": _loc(7),
                "locations": [_loc(7), _loc(7), _loc(7)],
            },
        },
        "b": {"0": [2, 1], "1": [2, 1, 0]},
    }


def _empty_file(root: str, rel: str) -> dict[str, Any]:
    """Build istanbul coverage for a file with nothing to count."""
    return {
        "path": f"{root}/{rel}",
        "statementMap": {},
        "s": {},
        "fnMap": {},
        "f": {},
        "branchMap": {},
        "b": {},
    }


ROOT = "/repo"


class SummarizeFileTest(unittest.TestCase):
    """Per-file counts match the istanbul JSON."""

    def setUp(self) -> None:
        self.fc = cr.summarize_file(ROOT, _file(ROOT, "packages/x/src/a.ts"))

    def test_path_is_relative_to_root(self) -> None:
        self.assertEqual(self.fc.path, "packages/x/src/a.ts")

    def test_statements(self) -> None:
        self.assertEqual(self.fc.statements, cr.Count(3, 6))

    def test_lines_use_highest_count_per_line(self) -> None:
        self.assertEqual(self.fc.lines, cr.Count(3, 5))
        self.assertEqual(self.fc.uncovered_lines, [5, 6])

    def test_functions(self) -> None:
        self.assertEqual(self.fc.functions, cr.Count(1, 2))

    def test_branches_count_every_location(self) -> None:
        self.assertEqual(self.fc.branches, cr.Count(4, 5))

    def test_operands_count_only_binary_expr(self) -> None:
        self.assertEqual(self.fc.operands, cr.Count(2, 3))


class FormattingTest(unittest.TestCase):
    """Percentages and line ranges."""

    def test_pct(self) -> None:
        self.assertEqual(cr.pct(cr.Count(1, 3)), "33.3%")
        self.assertEqual(cr.pct(cr.Count(5, 5)), "100.0%")

    def test_pct_of_nothing_is_na(self) -> None:
        self.assertEqual(cr.pct(cr.Count(0, 0)), "n/a")

    def test_line_ranges(self) -> None:
        self.assertEqual(cr.line_ranges([12, 13, 14, 15, 40, 42, 43]), "12-15, 40, 42-43")
        self.assertEqual(cr.line_ranges([]), "")


class DiagnosticCodesTest(unittest.TestCase):
    """Diagnostic-code coverage from ast.ts, tests, fixtures and the spec."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.root = root
        core = root / "packages/fan-core"
        (core / "src").mkdir(parents=True)
        (core / "test/fixtures/invalid").mkdir(parents=True)
        (root / "docs").mkdir()
        (core / "src/ast.ts").write_text(
            '/** Mentions "FAN-zz" in a comment. */\n'
            'export type DiagnosticCode =\n  | "FAN-4a"\n  | "FAN-5"\n  | "FAN-ref";\n'
        )
        (core / "test/parser.test.ts").write_text('expect(code).toBe("FAN-4a");\n')
        (core / "test/fixtures/invalid/x.fan").write_text(
            "% source: test\n% expect: FAN-5, FAN-4a\nbody mentioning FAN-ref\n"
        )
        (root / "docs/implementation-plan.md").write_text(
            "| Code | Where |\n|---|---|\n| `FAN-4a` | a |\n| `FAN-5` | b |\n"
            "| `FAN-ref` | c |\n| `FAN-link` | d |\n"
        )

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_codes_come_from_the_union_only(self) -> None:
        dc = cr.diagnostic_coverage(self.root)
        self.assertEqual(dc.implemented, ["FAN-4a", "FAN-5", "FAN-ref"])

    def test_tested_from_test_files_and_expect_lines(self) -> None:
        dc = cr.diagnostic_coverage(self.root)
        # FAN-ref only appears in a fixture's body, not its expect line.
        self.assertEqual(dc.tested, ["FAN-4a", "FAN-5"])
        self.assertEqual(dc.untested, ["FAN-ref"])

    def test_specified_not_implemented(self) -> None:
        dc = cr.diagnostic_coverage(self.root)
        self.assertEqual(dc.not_implemented, ["FAN-link"])


class RenderReportTest(unittest.TestCase):
    """Layout of the plain-text report."""

    def setUp(self) -> None:
        files = [
            cr.summarize_file(ROOT, _file(ROOT, "packages/z/src/b.ts")),
            cr.summarize_file(ROOT, _empty_file(ROOT, "packages/a/src/empty.ts")),
            cr.summarize_file(ROOT, _file(ROOT, "packages/a/src/a.ts")),
        ]
        codes = cr.DiagnosticCoverage(
            implemented=["FAN-4a", "FAN-5"], tested=["FAN-4a"], not_implemented=["FAN-link"]
        )
        self.files = files
        self.codes = codes

    def render(self, tests_failed: bool = False) -> str:
        return cr.render_report(self.files, self.codes, tests_failed=tests_failed, generated="T")

    def test_ascii_and_width(self) -> None:
        text = self.render()
        text.encode("ascii")
        for line in text.splitlines():
            self.assertLessEqual(len(line), 100, line)

    def test_sorted_by_path(self) -> None:
        text = self.render()
        order = [text.index(p) for p in ("packages/a/src/a.ts", "packages/a/src/empty.ts")]
        self.assertEqual(order, sorted(order))
        self.assertLess(text.index("packages/a/src/empty.ts"), text.index("packages/z/src/b.ts"))

    def test_empty_file_shows_na(self) -> None:
        row = next(line for line in self.render().splitlines() if "empty.ts" in line)
        self.assertIn("n/a", row)
        self.assertNotIn("0.0%", row)

    def test_totals_and_sections(self) -> None:
        text = self.render()
        self.assertIn("TOTAL", text)
        self.assertIn("6/12", text)  # statements across the two non-empty files
        self.assertIn("UNCOVERED LINES", text)
        self.assertIn("5-6", text)
        self.assertIn("OPERANDS REACHED", text)
        self.assertIn("DIAGNOSTIC CODES", text)
        self.assertIn("FAN-link", text)
        self.assertIn("UNTESTED FILES", text)

    def test_untested_files_lists_files_where_nothing_ran(self) -> None:
        zero = _file(ROOT, "packages/q/src/never.ts")
        zero["s"] = {k: 0 for k in zero["s"]}
        self.files.append(cr.summarize_file(ROOT, zero))
        section = self.render().split("UNTESTED FILES", 1)[1]
        self.assertIn("packages/q/src/never.ts", section)
        self.assertNotIn("packages/a/src/a.ts", section)

    def test_failed_banner(self) -> None:
        self.assertTrue(self.render(tests_failed=True).startswith("*** TESTS FAILED"))
        self.assertNotIn("TESTS FAILED", self.render())


class MainTest(unittest.TestCase):
    """Command-line behaviour, with Vitest stubbed out."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "packages/fan-core/src").mkdir(parents=True)
        (self.root / "packages/fan-core/src/ast.ts").write_text(
            'export type DiagnosticCode = "FAN-4a";\n'
        )
        self.json_path = self.root / "coverage/coverage-final.json"
        self.out = self.root / "report.txt"

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def write_json(self, data: dict[str, Any] | None = None) -> None:
        """Write coverage JSON, low coverage by default."""
        self.json_path.parent.mkdir(exist_ok=True)
        rel = "packages/fan-core/src/a.ts"
        payload = data if data is not None else {rel: _file(str(self.root), rel)}
        self.json_path.write_text(json.dumps(payload))

    def run_main(self, args: list[str], returncode: int = 0, writes: bool = True) -> int:
        """Run main() with a fake Vitest that optionally writes the JSON."""

        def fake_run(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
            self.calls.append(cmd)
            if writes:
                self.write_json()
            return subprocess.CompletedProcess(cmd, returncode)

        self.calls: list[list[str]] = []
        with redirect_stderr(io.StringIO()) as err:
            code = cr.main(["--root", str(self.root), "--output", str(self.out), *args], fake_run)
        self.stderr = err.getvalue()
        return code

    def test_low_coverage_still_exits_zero(self) -> None:
        self.assertEqual(self.run_main([]), 0)
        self.assertIn("coverage", " ".join(self.calls[0]))
        self.assertTrue(self.out.read_text().startswith("FAN PLUGINS"))

    def test_failing_tests_write_report_and_exit_one(self) -> None:
        self.assertEqual(self.run_main([], returncode=1), 1)
        self.assertTrue(self.out.read_text().startswith("*** TESTS FAILED"))

    def test_skip_run_reuses_json(self) -> None:
        self.write_json()
        self.assertEqual(self.run_main(["--skip-run"]), 0)
        self.assertEqual(self.calls, [])
        self.assertTrue(self.out.exists())

    def test_missing_json_exits_two(self) -> None:
        self.assertEqual(self.run_main([], writes=False), 2)
        self.assertIn("coverage-final.json", self.stderr)
        self.assertFalse(self.out.exists())

    def test_missing_npx_exits_two(self) -> None:
        def no_npx(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
            raise FileNotFoundError("npx")

        with redirect_stderr(io.StringIO()) as err:
            code = cr.main(["--root", str(self.root), "--output", str(self.out)], no_npx)
        self.assertEqual(code, 2)
        self.assertIn("npx", err.getvalue())


if __name__ == "__main__":
    unittest.main()
