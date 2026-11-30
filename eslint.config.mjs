/**
 * ESLint flat config for the monorepo.
 *
 * Today it only enforces the TSDoc docstring conventions from CLAUDE.md on
 * `packages/**\/*.ts`; milestone M0 adds the Obsidian plugin rules on top.
 */
import jsdoc from "eslint-plugin-jsdoc";
import tsdoc from "eslint-plugin-tsdoc";
import tseslint from "typescript-eslint";
import house from "./eslint/house-rules.mjs";

// Exported declarations and public members of exported classes. Only these need full
// `@param`/`@returns` detail; private helpers may get away with a one-line summary.
// Function nodes (not their wrappers) so that rules which inspect the body, like require-throws,
// see it.
const publicMember = "[accessibility!='private'][key.type!='PrivateIdentifier']";
const publicApi = [
  "ExportNamedDeclaration > FunctionDeclaration",
  "ExportDefaultDeclaration > FunctionDeclaration",
  "ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > ArrowFunctionExpression",
  `ExportNamedDeclaration > ClassDeclaration MethodDefinition${publicMember} > FunctionExpression`,
  `ExportDefaultDeclaration > ClassDeclaration MethodDefinition${publicMember} > FunctionExpression`,
  `ExportNamedDeclaration > ClassDeclaration PropertyDefinition${publicMember} > ArrowFunctionExpression`,
  `ExportDefaultDeclaration > ClassDeclaration PropertyDefinition${publicMember} > ArrowFunctionExpression`,
];

export default tseslint.config(
  { ignores: ["node_modules/", "design/", "**/dist/", "**/main.js"] },
  {
    files: ["packages/**/*.ts"],
    languageOptions: { parser: tseslint.parser },
    plugins: { jsdoc, tsdoc, house },
    settings: { jsdoc: { mode: "typescript" } },
    rules: {
      // TSDoc syntax (`@param name - text`, `{@link}`, balanced tags).
      "tsdoc/syntax": "error",

      // Every module, function, class and method gets a docstring (private helpers included,
      // whether written with `function` or as an arrow); so does every exported constant and
      // every interface, type alias, enum and property.
      "house/module-docstring": "error",
      "jsdoc/require-jsdoc": [
        "error",
        {
          require: {
            FunctionDeclaration: true,
            ClassDeclaration: true,
            MethodDefinition: true,
            ArrowFunctionExpression: false,
            FunctionExpression: false,
          },
          contexts: [
            "ExportNamedDeclaration > VariableDeclaration",
            "Program > VariableDeclaration[declarations.0.init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]",
            "PropertyDefinition[value.type=/^(ArrowFunctionExpression|FunctionExpression)$/]",
            "TSInterfaceDeclaration",
            "TSTypeAliasDeclaration",
            "TSEnumDeclaration",
            "TSPropertySignature",
            "TSMethodSignature",
          ],
          checkConstructors: false,
        },
      ],
      "jsdoc/require-description": ["error", { contexts: ["any"] }],

      // Full detail on the public API: every parameter and the return value.
      "jsdoc/require-param": ["error", { contexts: publicApi, checkDestructured: false }],
      "jsdoc/require-param-description": "error",
      "jsdoc/require-returns": ["error", { contexts: publicApi }],
      "jsdoc/require-returns-description": "error",
      // ...and the errors it raises.
      "jsdoc/require-throws": ["error", { contexts: publicApi }],
      "jsdoc/check-param-names": ["error", { checkDestructured: false }],

      // Types live in the signature, not the comment.
      "jsdoc/no-types": "error",
      "jsdoc/require-hyphen-before-param-description": ["error", "always"],

      // Tag order: summary, @remarks, @param, @returns, @throws, @example, @deprecated.
      "jsdoc/check-tag-names": [
        "error",
        {
          definedTags: [
            "remarks",
            "typeParam",
            "defaultValue",
            "privateRemarks",
            "packageDocumentation",
          ],
        },
      ],
      "jsdoc/sort-tags": [
        "error",
        {
          // The house example keeps @param/@returns/@throws together without blank lines.
          reportTagGroupSpacing: false,
          tagSequence: [
            { tags: ["packageDocumentation", "remarks", "privateRemarks"] },
            { tags: ["typeParam", "param"] },
            { tags: ["returns"] },
            { tags: ["throws"] },
            { tags: ["defaultValue"] },
            { tags: ["example"] },
            { tags: ["deprecated"] },
          ],
        },
      ],
      "jsdoc/require-example": "off",

      // No TODO without an issue link.
      "house/todo-issue-link": "error",
    },
  },
);
