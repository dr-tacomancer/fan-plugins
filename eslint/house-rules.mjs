/**
 * Local ESLint plugin for documentation rules that no published plugin covers.
 *
 * Loaded by `eslint.config.mjs` as the `house` plugin. Each rule enforces one line of the code
 * documentation conventions in `~/.claude/CLAUDE.md`.
 */

/** Words that mark a comment as deferred work. */
const TODO_PATTERN = /\b(TODO|FIXME|XXX|HACK)\b/;

/** An issue reference: a URL, `#123`, `owner/repo#123`, or a tracker key like `FAN-12`. */
const ISSUE_PATTERN = /https?:\/\/\S+|(?:[\w.-]+\/[\w.-]+)?#\d+|\b[A-Z][A-Z0-9]+-\d+\b/;

/**
 * Require every module to open with a `/** ... *\/` docstring.
 *
 * @remarks
 * The docstring must be the first thing in the file (a shebang may precede it) and must not be
 * the docstring of the first declaration, so a blank line has to follow it unless an import or
 * other non-documented statement comes next.
 */
const moduleDocstring = {
  meta: {
    type: "suggestion",
    docs: { description: "Require a module docstring at the top of every file." },
    schema: [],
    messages: {
      missing: "Start the module with a /** ... */ docstring saying what it contains.",
      attached:
        "This comment documents the declaration below it. Add a separate module docstring above it.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program(program) {
        const first = sourceCode.getAllComments().find((c) => c.type !== "Shebang");
        const firstToken = sourceCode.getFirstToken(program);
        const isDocstring =
          first &&
          first.type === "Block" &&
          first.value.startsWith("*") &&
          (!firstToken || first.range[1] <= firstToken.range[0]);
        if (!isDocstring) {
          context.report({ loc: { line: 1, column: 0 }, messageId: "missing" });
          return;
        }
        // A docstring directly above the first declaration belongs to that declaration.
        const attachedToCode = firstToken && firstToken.loc.start.line === first.loc.end.line + 1;
        const firstIsDeclaration = program.body[0] && program.body[0].type !== "ImportDeclaration";
        if (attachedToCode && firstIsDeclaration) {
          context.report({ loc: first.loc, messageId: "attached" });
        }
      },
    };
  },
};

/** Forbid TODO/FIXME/XXX/HACK comments that don't link an issue. */
const todoIssueLink = {
  meta: {
    type: "suggestion",
    docs: { description: "Require an issue link on TODO-style comments." },
    schema: [],
    messages: {
      missing: "{{word}} comments must link an issue (URL, #123 or KEY-123).",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          const match = TODO_PATTERN.exec(comment.value);
          if (match && !ISSUE_PATTERN.test(comment.value)) {
            context.report({ loc: comment.loc, messageId: "missing", data: { word: match[1] } });
          }
        }
      },
    };
  },
};

/** The `house` plugin object for the ESLint flat config. */
export default {
  meta: { name: "house" },
  rules: {
    "module-docstring": moduleDocstring,
    "todo-issue-link": todoIssueLink,
  },
};
