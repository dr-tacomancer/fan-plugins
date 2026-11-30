#!/usr/bin/env bash
# Print the Markdown body of the coverage PR comment to stdout.
#
# Usage: coverage-comment-body.sh REPORT SHA RUN_URL
#   REPORT   path to coverage-report.txt (plain ASCII)
#   SHA      commit the report was made from
#   RUN_URL  link to the workflow run, where the artifact can be downloaded
#
# The first line is the marker .github/workflows/coverage.yml uses to find and edit its own
# comment. GitHub rejects comments over 65,536 characters, so a long report is cut off with a
# note pointing to the artifact.
set -euo pipefail

report=$1
sha=$2
run_url=$3
# Leaves room for the header, footer and note under GitHub's 65,536-character limit.
max_report_chars=60000

echo "<!-- coverage-report -->"
echo "### Test coverage"
echo
echo "For commit ${sha}. Full report: \`coverage-report\` artifact on [this run](${run_url})."
echo
# Collapsed so the report doesn't fill the conversation. GitHub needs the blank line after
# </summary> to render the code block inside.
echo "<details><summary>Coverage report</summary>"
echo
echo '```text'
if [ "$(wc -c <"$report")" -gt "$max_report_chars" ]; then
  head -c "$max_report_chars" "$report"
  echo
  echo '```'
  echo
  echo "_Report cut off at ${max_report_chars} characters; download the artifact for the rest._"
else
  cat "$report"
  echo '```'
fi
echo
echo "</details>"
