"""Write a plain-text test coverage report for the fan-plugins monorepo.

Runs `npx vitest run --coverage` (istanbul provider, configured in `vitest.config.mts`), reads
`coverage/coverage-final.json` and writes a fixed-width ASCII report with:

- statement, line, function and branch coverage per source file, with totals;
- uncovered line ranges per file;
- operands reached: how many operands of `&&`, `||` and `??` ran at least once;
- diagnostic-code coverage: which `DiagnosticCode` values in `fan-core` a test expects, and
  which codes the spec lists but the code doesn't have yet;
- source files where no statement ran.

The report never fails on low coverage. Exit codes: 0 when the report is written and the tests
passed, 1 when the report is written but tests failed, 2 when no report could be made.
Standard library only; Python 3.9+.

Example:
    python3 scripts/coverage_report.py --output coverage-report.txt
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import textwrap
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Iterable, Optional, Sequence

REPO_ROOT = Path(__file__).resolve().parent.parent
COVERAGE_JSON = Path("coverage/coverage-final.json")
VITEST_CMD = ["npx", "vitest", "run", "--coverage"]
WIDTH = 100
METRIC_COL = 9
METRICS = ("statements", "lines", "functions", "branches", "operands")
HEADINGS = ("Stmts", "Lines", "Funcs", "Branch", "Operands")

Runner = Callable[[Sequence[str], Path], "subprocess.CompletedProcess[Any]"]


@dataclass(frozen=True)
class Count:
    """How many of something were covered, out of how many.

    Attributes:
        covered: Items that ran at least once. 0 <= covered <= total.
        total: Items that could run.
    """

    covered: int
    total: int

    def __add__(self, other: Count) -> Count:
        """Add two counts item by item."""
        return Count(self.covered + other.covered, self.total + other.total)


@dataclass
class FileCoverage:
    """Coverage of one source file.

    Attributes:
        path: Path relative to the repo root, with forward slashes.
        statements: Statements that ran.
        lines: Lines with at least one statement that ran (istanbul's line rule).
        functions: Functions that were called.
        branches: Branch arms taken, over every branch type.
        operands: Operands of `&&`, `||` and `??` that were evaluated.
        uncovered_lines: Sorted line numbers holding statements that never ran.
    """

    path: str
    statements: Count
    lines: Count
    functions: Count
    branches: Count
    operands: Count
    uncovered_lines: list[int] = field(default_factory=list)


@dataclass
class DiagnosticCoverage:
    """Which diagnostic codes tests expect.

    Attributes:
        implemented: Codes in the `DiagnosticCode` union in `fan-core/src/ast.ts`, sorted.
        tested: Implemented codes that a test file or a fixture's `% expect:` line names.
        not_implemented: Codes in the spec's tables that the union lacks, sorted.
    """

    implemented: list[str]
    tested: list[str]
    not_implemented: list[str]

    @property
    def untested(self) -> list[str]:
        """Implemented codes no test expects."""
        return [c for c in self.implemented if c not in self.tested]


def _count(counts: Iterable[int]) -> Count:
    """Count how many of the hit counts are above zero."""
    values = list(counts)
    return Count(sum(1 for c in values if c > 0), len(values))


def summarize_file(root: str, data: dict[str, Any]) -> FileCoverage:
    """Reduce one file's istanbul coverage to counts.

    Args:
        root: Absolute repo root; stripped from the start of the file's path.
        data: One value from `coverage-final.json` (`statementMap`, `s`, `fnMap`, `f`,
            `branchMap`, `b`).

    Returns:
        The file's coverage counts.
    """
    path = str(data["path"])
    prefix = root.rstrip("/") + "/"
    rel = path[len(prefix) :] if path.startswith(prefix) else path

    # istanbul's own line rule: a line's count is the highest count of any statement starting on it.
    line_hits: dict[int, int] = {}
    for sid, loc in data["statementMap"].items():
        line = int(loc["start"]["line"])
        line_hits[line] = max(line_hits.get(line, 0), int(data["s"][sid]))

    branch_hits: list[int] = []
    operand_hits: list[int] = []
    for bid, branch in data["branchMap"].items():
        hits = [int(h) for h in data["b"][bid]]
        branch_hits.extend(hits)
        if branch.get("type") == "binary-expr":
            operand_hits.extend(hits)

    return FileCoverage(
        path=rel.replace("\\", "/"),
        statements=_count(int(v) for v in data["s"].values()),
        lines=_count(line_hits.values()),
        functions=_count(int(v) for v in data["f"].values()),
        branches=_count(branch_hits),
        operands=_count(operand_hits),
        uncovered_lines=sorted(line for line, hits in line_hits.items() if hits == 0),
    )


def pct(count: Count) -> str:
    """Format a count as a percentage with one decimal.

    Args:
        count: The count to format.

    Returns:
        For example `"33.3%"`, or `"n/a"` when there is nothing to count.
    """
    if count.total == 0:
        return "n/a"
    return f"{100.0 * count.covered / count.total:.1f}%"


def line_ranges(lines: Sequence[int]) -> str:
    """Collapse sorted line numbers into ranges.

    Args:
        lines: Line numbers in ascending order.

    Returns:
        For example `"12-15, 40"`; empty when there are no lines.
    """
    parts: list[str] = []
    i = 0
    while i < len(lines):
        start = end = lines[i]
        while i + 1 < len(lines) and lines[i + 1] == end + 1:
            i += 1
            end = lines[i]
        parts.append(str(start) if start == end else f"{start}-{end}")
        i += 1
    return ", ".join(parts)


def _code_files(root: Path, pattern: str) -> list[Path]:
    """Find files under `packages/` matching a glob, skipping `node_modules`."""
    return sorted(
        p for p in (root / "packages").glob(pattern) if "node_modules" not in p.parts
    )


def diagnostic_coverage(root: Path) -> DiagnosticCoverage:
    """Work out which diagnostic codes the tests expect.

    A code is implemented if it is in the `DiagnosticCode` union in
    `packages/fan-core/src/ast.ts`. It counts as tested if any `*.test.ts` file under
    `packages/` names it, or any `.fan` fixture lists it on its `% expect:` line. Codes in the
    first column of the tables in `docs/implementation-plan.md` that the union lacks are
    reported as not implemented.

    Args:
        root: The repo root.

    Returns:
        The implemented, tested and not-implemented codes. Missing files give empty lists.

    Side effects:
        Reads source, test, fixture and spec files under `root`.
    """
    implemented: set[str] = set()
    ast = root / "packages/fan-core/src/ast.ts"
    if ast.exists():
        union = re.search(r"export type DiagnosticCode\s*=([^;]+);", ast.read_text("utf-8"))
        if union:
            implemented = set(re.findall(r'"(FAN-[^"]+)"', union.group(1)))

    named: set[str] = set()
    code_re = re.compile(r"FAN-[A-Za-z0-9]+")
    for test in _code_files(root, "**/*.test.ts"):
        named.update(code_re.findall(test.read_text("utf-8")))
    for fixture in _code_files(root, "**/*.fan"):
        for expect in re.findall(r"^% expect:(.*)$", fixture.read_text("utf-8"), re.M):
            named.update(code_re.findall(expect))

    specified: set[str] = set()
    spec = root / "docs/implementation-plan.md"
    if spec.exists():
        specified = set(re.findall(r"^\|\s*`(FAN-[^`]+)`", spec.read_text("utf-8"), re.M))

    return DiagnosticCoverage(
        implemented=sorted(implemented),
        tested=sorted(implemented & named),
        not_implemented=sorted(specified - implemented),
    )


def _fit(path: str, width: int) -> str:
    """Left-justify a path, cutting its start with `...` if it is too long."""
    if len(path) > width:
        path = "..." + path[-(width - 3) :]
    return path.ljust(width)


def _wrapped(text: str, indent: str) -> list[str]:
    """Wrap text to the report width with a hanging indent."""
    return textwrap.wrap(
        text, WIDTH, initial_indent=indent, subsequent_indent=indent, break_on_hyphens=False
    )


def render_report(
    files: Sequence[FileCoverage],
    codes: DiagnosticCoverage,
    *,
    tests_failed: bool,
    generated: str,
) -> str:
    """Lay out the coverage report as fixed-width ASCII text.

    Args:
        files: Coverage per source file, in any order; the report sorts by path.
        codes: Diagnostic-code coverage.
        tests_failed: Put a "TESTS FAILED" banner at the top when True.
        generated: Timestamp text for the header.

    Returns:
        The report, no line longer than 100 characters, ending with a newline.
    """
    files = sorted(files, key=lambda f: f.path)
    path_w = WIDTH - METRIC_COL * len(METRICS)
    rule = "-" * WIDTH
    out: list[str] = []

    if tests_failed:
        out += ["*** TESTS FAILED: the numbers below come from a failing test run ***", ""]
    out += [
        "FAN PLUGINS - TEST COVERAGE REPORT",
        f"Generated: {generated}",
        f"Source:    {COVERAGE_JSON.as_posix()} (Vitest, istanbul provider)",
        "",
        "SUMMARY (percent covered; n/a = nothing to count)",
        rule,
        "File".ljust(path_w) + "".join(h.rjust(METRIC_COL) for h in HEADINGS),
        rule,
    ]
    totals = {m: Count(0, 0) for m in METRICS}
    for f in files:
        counts = [getattr(f, m) for m in METRICS]
        out.append(_fit(f.path, path_w) + "".join(pct(c).rjust(METRIC_COL) for c in counts))
        for m, c in zip(METRICS, counts):
            totals[m] = totals[m] + c
    out += [rule, "TOTAL".ljust(path_w) + "".join(pct(totals[m]).rjust(METRIC_COL) for m in METRICS)]

    out += ["", "TOTALS (covered/total)"]
    names = ("Statements", "Lines", "Functions", "Branches", "Operands reached")
    for name, m in zip(names, METRICS):
        c = totals[m]
        out.append(f"  {name:<18}{f'{c.covered}/{c.total}':>12}{pct(c):>9}")

    out += ["", "UNCOVERED LINES", rule]
    gaps = [f for f in files if f.uncovered_lines]
    for f in gaps:
        out.append(f.path)
        out += _wrapped(line_ranges(f.uncovered_lines), "    ")
    if not gaps:
        out.append("  (none)")

    out += ["", "OPERANDS REACHED", rule]
    out += _wrapped(
        "Each operand of &&, || and ?? that was evaluated at least once. This shows which "
        "conditions ran, not whether each was seen both true and false, so it is not "
        "condition or MC/DC coverage.",
        "",
    )
    out.append("")
    with_ops = [f for f in files if f.operands.total]
    for f in with_ops:
        c = f.operands
        out.append(_fit(f.path, path_w) + f"{c.covered}/{c.total}".rjust(12) + pct(c).rjust(9))
    if not with_ops:
        out.append("  (no logical expressions)")

    out += ["", "DIAGNOSTIC CODES", rule]
    out += _wrapped(
        "A code is tested when a *.test.ts file names it or a fixture's '% expect:' line lists it.",
        "",
    )
    out.append("")
    for code in codes.implemented:
        out.append(f"  {code:<14}{'tested' if code in codes.tested else 'NOT TESTED'}")
    if not codes.implemented:
        out.append("  (no DiagnosticCode union found)")
    out.append(f"  {len(codes.tested)}/{len(codes.implemented)} implemented codes tested")
    if codes.not_implemented:
        out += _wrapped(
            "Specified, not implemented: " + ", ".join(codes.not_implemented), "  "
        )

    out += ["", "UNTESTED FILES (no statement ran)", rule]
    untested = [f for f in files if f.statements.total and not f.statements.covered]
    out += [f"  {f.path}" for f in untested] or ["  (none)"]

    return "\n".join(out) + "\n"


def _default_run(cmd: Sequence[str], cwd: Path) -> subprocess.CompletedProcess[Any]:
    """Run a command in `cwd`, letting its output through to the terminal."""
    return subprocess.run(list(cmd), cwd=cwd, check=False)


def main(argv: Optional[Sequence[str]] = None, run: Runner = _default_run) -> int:
    """Run the tests with coverage and write the report.

    Args:
        argv: Command-line arguments, without the program name. Defaults to `sys.argv[1:]`.
        run: Runs a command in a directory; replaced in tests.

    Returns:
        0 when the report is written and tests passed, 1 when it is written but tests failed,
        2 when no report could be made (no `npx`, or no coverage JSON).

    Side effects:
        Deletes and regenerates `coverage/coverage-final.json` unless `--skip-run` is given,
        writes the report file and prints errors to stderr.
    """
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--root", type=Path, default=REPO_ROOT, help="repo root")
    parser.add_argument(
        "--output", type=Path, help="report path (default: <root>/coverage-report.txt)"
    )
    parser.add_argument(
        "--skip-run", action="store_true", help="reuse the existing coverage JSON"
    )
    args = parser.parse_args(argv)
    root: Path = args.root.resolve()
    output: Path = args.output or root / "coverage-report.txt"
    json_path = root / COVERAGE_JSON

    tests_failed = False
    if not args.skip_run:
        # A stale file from an earlier run would otherwise pass for this run's results.
        json_path.unlink(missing_ok=True)
        try:
            tests_failed = run(VITEST_CMD, root).returncode != 0
        except FileNotFoundError:
            print("error: could not run npx; is Node.js installed and on PATH?", file=sys.stderr)
            return 2

    if not json_path.exists():
        print(f"error: {json_path} was not written; did Vitest crash?", file=sys.stderr)
        return 2

    data: dict[str, Any] = json.loads(json_path.read_text("utf-8"))
    files = [summarize_file(str(root), v) for v in data.values()]
    report = render_report(
        files,
        diagnostic_coverage(root),
        tests_failed=tests_failed,
        generated=datetime.now().strftime("%Y-%m-%d %H:%M"),
    )
    output.write_text(report, encoding="ascii")
    print(f"wrote {output}", file=sys.stderr)
    return 1 if tests_failed else 0


if __name__ == "__main__":
    sys.exit(main())
