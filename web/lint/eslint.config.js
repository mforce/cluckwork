import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Reports each { selector, message } option, as no-restricted-syntax does, under a local rule name, so that each
// check keeps its own count in eslint-suppressions.json: under the shared name, a new hit in a file with a frozen
// no-restricted-syntax count could take the place of a fixed one.
const restrictedSyntax = {
  meta: {
    type: 'problem',
    schema: { type: 'array', minItems: 1, items: { type: 'object', required: ['selector', 'message'], additionalProperties: false,
      properties: { selector: { type: 'string', minLength: 1 }, message: { type: 'string', minLength: 1 } } } },
  },
  create(context) {
    if (new Set(context.options.map((o) => o.selector)).size < context.options.length) throw new Error(`${context.id}: a selector is listed twice`);
    return Object.fromEntries(context.options.map(({ selector, message }) => [selector, (node) => context.report({ node, message })]));
  },
};

const inEffect = 'CallExpression:matches([callee.name="useEffect"], [callee.property.name="useEffect"])';
const rawAsyncEffect = 'Load data with useLatestLoad or usePagedList (web/src/components/). '
  + 'A raw async effect lets a superseded response overwrite newer state (#467, #703, #918).';
// The function an effect returns: `return () => …` in its body but not in a function nested there, or the body of
// `() => () => …`.
const clearsFlag = 'AssignmentExpression[left.property.name="current"][right.value=false]';
const ownReturn = `ReturnStatement:not(${inEffect} > :function :function ReturnStatement)`;
const mountedFlagCleanup = [
  `${inEffect} > :function > BlockStatement ${ownReturn} > :function ${clearsFlag}`,
  `${inEffect} > ArrowFunctionExpression > :function ${clearsFlag}`,
].map((selector) => ({
  selector,
  message: 'Clear a flag that async continuations read in a useLayoutEffect cleanup. A useEffect cleanup can '
    + 'run a task after the commit that removes the screen, so a continuation in between still acts (#1395).',
}));

// Test code as FileSizeLimitTests reads it: *.test/*.spec files and anything in a test/ or tests/ folder.
const testFiles = ['src/**/*.{test,spec}.{ts,tsx}', 'src/**/test/**/*.{ts,tsx}', 'src/**/tests/**/*.{ts,tsx}'];
// The per-locale message catalogs, as FileSizeLimitTests reads them.
const localeCatalogs = ['src/i18n/[a-z][a-z].ts'];
const noDisable = ' Do not silence this with an eslint-disable comment (web/AGENTS.md).';
// An optional .ts/.js-style ending, then the end of the specifier.
const leaf = '(?:\\.[cm]?[jt]sx?)?$';
// A file or folder name, dots inside it allowed (shared.types); never `.` or `..`.
const name = '[\\w-]+(?:\\.[\\w-]+)*';
// An endpoint module under api/cluckwork/ may import ../client, a sibling, or a helper under ../../lib/. Any other
// relative path fails, including one that walks through `..` to reach an allowed name.
const endpointImports = {
  regex: `^\\.(?!\\./client${leaf}|/${name}${leaf}|\\./\\.\\./lib/${name}(?:/${name})*${leaf})`,
  message: 'An endpoint module reaches the transport only through ../client; it may also import ./<sibling> and '
    + '../../lib/<helper>. Export what it needs from api/client.ts (#1482).' + noDisable,
};
// The API entry modules beside client.ts (oauth.ts, errorReport.ts and the cluckwork.ts barrel) may import ./client,
// ./cluckwork/<module> and a helper under ../lib/.
const entryImports = {
  regex: `^\\.(?!/client${leaf}|/cluckwork/${name}${leaf}|\\./lib/${name}(?:/${name})*${leaf})`,
  message: 'An API entry module reaches the transport only through ./client; it may also import ./cluckwork/<module> '
    + 'and ../lib/<helper>. Export what it needs from api/client.ts (#1482).' + noDisable,
};
// Outside web/src/api, the API layer's public surface is these four modules. Any other relative or root-relative path
// through an api/ folder fails, a deep import into api/cluckwork/<file> included; a package path is not looked at.
const apiSurface = {
  regex: `^\\.{0,2}/(?:.*/)?api/(?!(?:client|cluckwork|oauth|errorReport)${leaf})`,
  message: 'Import API code from api/client, or from the endpoint modules api/cluckwork, api/oauth and '
    + 'api/errorReport. Re-export what you need from api/client.ts (#1482).' + noDisable,
};
// The rules leave test code out, so product code placed in a test/ or tests/ folder would escape them. Product code
// outside src/api imports nothing from such a folder.
const testFolderImports = {
  regex: '^\\.{0,2}/(?:.*/)?tests?/',
  message: 'Product code imports nothing from a test/ or tests/ folder: the structure rules do not read code there. '
    + 'Move the code out of that folder.' + noDisable,
};

export default tseslint.config(
  { ignores: ['dist/', 'dev-dist/', 'coverage/', 'lint/'] },
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    files: ['src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname + '/..' },
    },
    plugins: {
      'react-hooks': reactHooks,
      cluckwork: {
        rules: { 'no-bare-use-translation': restrictedSyntax, 'no-credentials-superseded-literal': restrictedSyntax },
      },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/refs': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      // tsc's noUnusedLocals/noUnusedParameters already own this.
      '@typescript-eslint/no-unused-vars': 'off',
      // Style, not correctness.
      'prefer-const': 'off',
      'preserve-caught-error': 'off',
      'no-restricted-syntax': ['error', ...mountedFlagCleanup],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: testFiles,
    rules: {
      'cluckwork/no-bare-use-translation': ['error', {
        selector: 'ExpressionStatement > CallExpression:matches([callee.name="useTranslation"], [callee.property.name="useTranslation"])',
        message: 'Use the t that useTranslation returns (const { t } = useTranslation()), not the global i18n.t '
          + 'beside a bare call (#1482).' + noDisable,
      }],
    },
  },
  {
    files: ['src/routes/**/*.{ts,tsx}', 'src/components/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: `${inEffect} AwaitExpression`, message: rawAsyncEffect },
        { selector: `${inEffect} CallExpression[callee.property.name="then"]`, message: rawAsyncEffect },
        // Repeated: this block's no-restricted-syntax replaces the one above for these files.
        ...mountedFlagCleanup,
      ],
    },
  },
  {
    files: ['src/api/cluckwork/**/*.{ts,tsx}'],
    ignores: testFiles,
    rules: { 'no-restricted-imports': ['error', { patterns: [endpointImports] }] },
  },
  {
    files: ['src/api/oauth.ts', 'src/api/errorReport.ts', 'src/api/cluckwork.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [entryImports] }] },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/api/**', ...testFiles],
    rules: { 'no-restricted-imports': ['error', { patterns: [apiSurface, testFolderImports] }] },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/api/errors.ts', ...localeCatalogs, ...testFiles],
    rules: {
      'cluckwork/no-credentials-superseded-literal': ['error', ...[
        'Literal[value="Auth.CredentialsSuperseded"]',
        'TemplateLiteral[expressions.length=0] > TemplateElement[value.cooked="Auth.CredentialsSuperseded"]',
      ].map((selector) => ({
        selector,
        message: 'Import CREDENTIALS_SUPERSEDED or isCredentialsSuperseded instead of spelling the error code: from '
          + 'api/client, or from ./errors inside src/api/, where api/client would make an import cycle (#1482).' + noDisable,
      }))],
    },
  },
  // FileSizeLimitTests' limits, met at lint time. The legacy test files over 1,500 lines are suppressed here, while
  // FileSizeLimitTests holds each one to its cap.
  { files: ['src/**/*.{ts,tsx}'], ignores: [...testFiles, ...localeCatalogs], rules: { 'max-lines': ['error', { max: 500 }] } },
  { files: testFiles, rules: { 'max-lines': ['error', { max: 1500 }] } },
);
