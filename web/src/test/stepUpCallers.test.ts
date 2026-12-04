import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyActionExclusions,
  actionInventory,
  callerInventory,
  isProductionSource,
  productionAssertStepUpPasskeyCallers,
  productionListPasskeysCallers,
  productionStartStepUpPasskeyCallers,
  productionStepUpActions,
  productionStepUpDialogCallers,
  productionStepUpPasskeyCallers,
  productionStepUpProofCallers,
  productionStepUpProofCoreCallers,
  productionStepUpUses,
} from "./stepUpCallers";

import { openReferences, SRC, type ReferenceProject } from "./references";

const modules = {
  [resolve(SRC, "api/session.ts")]: "export function stepUp() {}",
  [resolve(SRC, "api/client.ts")]: 'export { stepUp } from "./session";',
  [resolve(SRC, "api/cluckwork/passkeys.ts")]: "export function listPasskeys() {} export function startStepUpPasskey() {}",
  [resolve(SRC, "api/cluckwork.ts")]: 'export * from "./cluckwork/passkeys";',
  [resolve(SRC, "auth/passkey.ts")]: "export function assertStepUpPasskey() {}",
  [resolve(SRC, "components/useStepUpProof.ts")]: "function useStepUpProofCore() {} export function useStepUpProof() {} export function useStepUpPasskey() {}",
  [resolve(SRC, "components/useStepUpDialog.ts")]: "export function useStepUpDialog<T>(_value?: T) {}",
};
function fixture<T>(files: Record<string, string>, check: (project: ReferenceProject) => T) {
  const project = openReferences({ ...modules, ...files });
  try { return check(project); } finally { project.close(); }
}

const callers = (target: Parameters<typeof callerInventory>[2]) => (source: string, file: string) =>
  fixture({ [file]: source }, (project) => callerInventory(project, [file], target));
const stepUpActions = (source: string, file: string) =>
  fixture({ [file]: source }, (project) => actionInventory(project, file));
const stepUpUses = callers("stepUp");
const assertStepUpPasskeyCallers = callers("assertStepUpPasskey");
const startStepUpPasskeyCallers = callers("startStepUpPasskey");
const stepUpDialogCallers = callers("useStepUpDialog");
const stepUpPasskeyCallers = callers("useStepUpPasskey");
const stepUpProofCallers = callers("useStepUpProof");
const stepUpProofCoreCallers = callers("useStepUpProofCore");
const listPasskeysCallers = callers("listPasskeys");

// #1279 — the walk's own behaviour, pinned against synthetic sources, so a
// caller written in a shape the real tree lacks today is still found, and any
// other use of the binding is reported.
const FILE = resolve(process.cwd(), "src/routes/users/useFake.ts");
const uses = (source: string) => stepUpUses(source, FILE);
const sites = (source: string) => uses(source).sites;
const flagged = (source: string) => uses(source).violations.length;

const DIRECT = 'import { stepUp } from "../../api/client";\n';
const NAMESPACE = 'import * as api from "../../api/client";\n';

describe("runtime and erased step-up references", () => {
  const dialogImport = 'import { useStepUpDialog } from "../../components/useStepUpDialog";';

  it("rejects a runtime instantiation used as a value", () => {
    const source = dialogImport + '\nexport const special = useStepUpDialog<{ kind: "reset" }>;';
    expect(stepUpDialogCallers(source, FILE).violations).toHaveLength(1);
  });

  it("finds the call evaluated by a class extends clause", () => {
    expect(uses(DIRECT + 'function make() { return class Extra extends (stepUp({ password: "" }), Object) {}; }'))
      .toEqual({ sites: ["make"], violations: [] });
  });

  it("allows a namespace type query", () => {
    expect(uses(NAMESPACE + "export type Api = typeof api;")).toEqual({ sites: [], violations: [] });
  });

  it("allows a type query on a destructured action", () => {
    const result = stepUpActions("function f(proof: { prove(): void }) { const { prove } = proof; type Action = typeof prove; }", FILE);
    expect(result).toEqual({ sites: [], assertPasskeySites: [], violations: [] });
  });

  it("allows a generic hook type query in a type argument", () => {
    expect(stepUpDialogCallers(dialogImport + "\nexport type Hook<T> = ReturnType<typeof useStepUpDialog<T>>;", FILE))
      .toEqual({ sites: [], violations: [] });
  });
});

describe("stepUpUses: calls", () => {
  it.each([
    ["an aliased import", 'import { stepUp as prove } from "../../api/client";\nexport function useFake() { async function onSave() { await prove({ password: "" }); } }'],
    ["odd spacing", `${DIRECT}export function useFake() { async function onSave() { await stepUp  (\n{ password: "" }); } }`],
    ["an optional call", `${DIRECT}export function useFake() { async function onSave() { await stepUp?.({ password: "" }); } }`],
    ["a dotted namespace call", `${NAMESPACE}export function useFake() { async function onSave() { await api.stepUp({ password: "" }); } }`],
    ["a computed namespace call", `${NAMESPACE}export function useFake() { async function onSave() { await api["stepUp"]({ password: "" }); } }`],
    ["an optional namespace member", `${NAMESPACE}export function useFake() { async function onSave() { await api?.stepUp({ password: "" }); } }`],
    ["an optional namespace call", `${NAMESPACE}export function useFake() { async function onSave() { await api.stepUp?.({ password: "" }); } }`],
    ["an import spelled with .ts", 'import { stepUp } from "../../api/session.ts";\nexport function useFake() { async function onSave() { await stepUp({ password: "" }); } }'],
    ["an import spelled with .js", 'import { stepUp } from "../../api/client.js";\nexport function useFake() { async function onSave() { await stepUp({ password: "" }); } }'],
    ["a function-valued const", `${DIRECT}export const useFake = () => { const onSave = async () => { await stepUp({ password: "" }); }; };`],
  ])("finds the call through %s", (_, source) => {
    expect(uses(source)).toEqual({ sites: ["useFake.onSave"], violations: [] });
  });

  it("reports two calls in one function twice", () => {
    expect(sites(`${DIRECT}export function useFake() { async function onSave() { await stepUp({ password: "" }); await stepUp({ password: "" }); } }`))
      .toEqual(["useFake.onSave", "useFake.onSave"]);
  });

  it("ignores a stepUp that is not the API's, and other members of the namespace", () => {
    expect(uses(`import { stepUp } from "./elsewhere";\n${NAMESPACE}export function useFake() { stepUp(); api.logout(); api.NO_PROOF; }`))
      .toEqual({ sites: [], violations: [] });
  });
});

describe("stepUpUses: every other use is a violation", () => {
  it.each([
    ["a local re-export", `${DIRECT}export { stepUp };`],
    ["an aliased local re-export", `${DIRECT}export { stepUp as prove };`],
    ["a default export", `${DIRECT}export default stepUp;`],
    ["a const alias", `${DIRECT}export const prove = stepUp;`],
    ["a value in an object", `${DIRECT}export const api = { stepUp };`],
    ["an argument", `${DIRECT}run(stepUp);`],
    ["stepUp.call", `${DIRECT}stepUp.call(null, { password: "" });`],
    ["a non-null call", `${DIRECT}stepUp!({ password: "" });`],
    ["a sequence call", `${DIRECT}(0, stepUp)({ password: "" });`],
    ["a namespace destructured", `${NAMESPACE}const { stepUp } = api;`],
    ["an import-equals namespace passed on", 'import api = require("../../api/client"); run(api);'],
    ["a namespace passed on", `${NAMESPACE}run(api);`],
    ["a computed namespace member", `${NAMESPACE}const name = "stepUp";\napi[name]({ password: "" });`],
    ["a namespace member read, not called", `${NAMESPACE}export const prove = api.stepUp;`],
    ["a dynamic import", 'export async function useFake() { const api = await import("../../api/client"); }'],
    ["a named re-export", 'export { stepUp } from "../../api/client";'],
    ["a re-export spelled with .js", 'export { stepUp as prove } from "../../api/session.js";'],
    ["export *", 'export * from "../../api/client";'],
    ["export * as", 'export * as api from "../../api/client";'],
    ["a local that shadows the import (fails closed)", `${DIRECT}function f(stepUp: () => void) { stepUp(); }`],
    ["import = of the namespace's stepUp", `${NAMESPACE}import prove = api.stepUp;`],
    ["import = of the direct binding", `${DIRECT}import prove = stepUp;`],
    ["export = of the direct binding", `${DIRECT}export = stepUp;`],
    ["a dynamic import with a template specifier", 'export async function f() { await import(`../../api/${"client"}`); }'],
    ["a dynamic import with a cast specifier", 'export async function f() { await import(("../../api/client" as string)); }'],
    ["a dynamic import with a variable specifier", 'const where = "../../api/client";\nexport async function f() { await import(where); }'],
    ["a dynamic import of the API through a plain template", "export async function f() { await import(`../../api/client`); }"],
    ["a raw /auth/step-up URL bypassing stepUp()", 'import { apiPost } from "../../api/client";\nexport async function f() { await apiPost("/auth/step-up", { password: "" }); }'],
    ["a raw /auth/step-up/passkey-options URL bypassing startStepUpPasskey()", 'import { apiFetch } from "../../api/client";\nexport async function f() { await apiFetch("/auth/step-up/passkey-options", { method: "POST", body: "{}" }); }'],
  ])("reports %s", (_, source) => {
    expect(flagged(source)).toBeGreaterThan(0);
  });

  it("reads a plain template specifier like a string", () => {
    expect(uses("export async function f() { await import(`./elsewhere`); }").violations).toEqual([]);
  });

  it("does not exempt a module beside api/ whose name starts with api", () => {
    expect(stepUpUses('export async function f() { await import("./api/client"); }', resolve(process.cwd(), "src/apiStepUp.ts")).violations)
      .toHaveLength(1);
  });

  it.each([
    ["a renamed re-export", 'export { stepUp as prove } from "./session";'],
    ["a namespace re-export", 'export * as session from "./session";'],
  ])("reports %s of stepUp in api/client.ts", (_, source) => {
    expect(stepUpUses(source, resolve(process.cwd(), "src/api/client.ts")).violations).toHaveLength(1);
  });

  it("allows api/client.ts, which is the API's public face", () => {
    expect(stepUpUses('export { stepUp } from "./session";', resolve(process.cwd(), "src/api/client.ts")))
      .toEqual({ sites: [], violations: [] });
  });
});

describe("isProductionSource", () => {
  it.each(["routes/a.ts", "routes/a.tsx", "routes/a.mts", "routes/a.cts", "routes/a.js", "routes/a.jsx", "vite-env.d.ts", "routes/sneak.test.helpers.ts"])("reads %s", (path) => {
    expect(isProductionSource(path)).toBe(true);
  });

  it.each(["routes/a.test.ts", "routes/a.test.tsx", "test/codes.ts", "styles.css", "routes/a.json"])("skips %s", (path) => {
    expect(isProductionSource(path)).toBe(false);
  });
});

describe("productionStepUpUses", () => {
  // #1443 — one production stepUp() call site in the entire SPA.
  it("has useStepUpProof.prove as the single production stepUp() call site and no violations", () => {
    const { sites: found, violations } = productionStepUpUses();

    expect(violations).toEqual([]);
    expect(found).toEqual(["useStepUpProof.prove"]);
  }, 20_000);
});

describe("stepUpProofCallers", () => {
  const CALLER_FILE = resolve(process.cwd(), "src/routes/users/useFake.ts");

  it("finds direct and aliased calls to useStepUpProof", () => {
    expect(stepUpProofCallers(
      'import { useStepUpProof as useProof } from "../../components/useStepUpProof";\nexport function useFake() { return useProof(); }',
      CALLER_FILE,
    )).toEqual({ sites: ["useFake"], violations: [] });
  });

  it("reports re-exporting or passing useStepUpProof as a value", () => {
    expect(stepUpProofCallers(
      'import { useStepUpProof } from "../../components/useStepUpProof";\nexport const p = useStepUpProof;',
      CALLER_FILE,
    ).violations).toHaveLength(1);
  });

  it("catches an intra-module wrapper inside useStepUpProof.ts, useStepUpDialog.ts, or session.ts", () => {
    expect(stepUpProofCallers(
      "export function useStepUpProof() { return {}; }\nexport function useBypass() { return useStepUpProof(); }",
      resolve(process.cwd(), "src/components/useStepUpProof.ts"),
    )).toEqual({ sites: ["useBypass"], violations: [] });
    expect(stepUpDialogCallers(
      "export function useStepUpDialog() { return {}; }\nexport function useBypass() { return useStepUpDialog(); }",
      resolve(process.cwd(), "src/components/useStepUpDialog.ts"),
    )).toEqual({ sites: ["useBypass"], violations: [] });
    expect(stepUpUses(
      "export function stepUp() {}\nexport function sneak() { return stepUp(); }",
      resolve(process.cwd(), "src/api/session.ts"),
    )).toEqual({ sites: ["sneak"], violations: [] });
  });

  it("pins every production step-up hook and low-level passkey caller with no violations", () => {
    const startPasskey = productionStartStepUpPasskeyCallers();
    expect(startPasskey.violations).toEqual([]);
    expect(startPasskey.sites).toEqual(["assertStepUpPasskey"]);

    const assertPasskey = productionAssertStepUpPasskeyCallers();
    expect(assertPasskey.violations).toEqual([]);
    expect(assertPasskey.sites).toEqual(["useStepUpProofCore.runAssertPasskey"]);

    const core = productionStepUpProofCoreCallers();
    expect(core.violations).toEqual([]);
    expect(core.sites.sort()).toEqual(["useStepUpPasskey", "useStepUpProof"]);

    const proof = productionStepUpProofCallers();
    expect(proof.violations).toEqual([]);
    expect(proof.sites.sort()).toEqual([
      "ConnectPage",
      "useChangeEmail",
      "useChangeRole",
      "useCreateUser",
      "useDisableEnable",
      "useFlockAccess",
      "useSetPassword",
      "useStepUpDialog",
    ]);

    const passkey = productionStepUpPasskeyCallers();
    expect(passkey.violations).toEqual([]);
    expect(passkey.sites).toEqual(["ChangePasswordSection"]);

    const dialogs = productionStepUpDialogCallers();
    expect(dialogs.violations).toEqual([]);
    expect(dialogs.sites.sort()).toEqual(["useFactorReset", "usePasskeys", "useTwoFactor"]);

    expect(stepUpPasskeyCallers(
      "export function useStepUpPasskey() { return {}; }\nexport function useBypass() { return useStepUpPasskey(); }",
      resolve(process.cwd(), "src/components/useStepUpProof.ts"),
    )).toEqual({ sites: ["useBypass"], violations: [] });
    expect(stepUpProofCoreCallers(
      "function useStepUpProofCore() { return {}; }\nexport function useSneak() { return useStepUpProofCore(); }",
      resolve(process.cwd(), "src/components/useStepUpProof.ts"),
    )).toEqual({ sites: ["useSneak"], violations: [] });
    expect(assertStepUpPasskeyCallers(
      'import { assertStepUpPasskey } from "../auth/passkey";\nexport function DirectAssertPage() { return assertStepUpPasskey(); }',
      resolve(process.cwd(), "src/routes/DirectAssertPage.tsx"),
    )).toEqual({ sites: ["DirectAssertPage"], violations: [] });
    expect(startStepUpPasskeyCallers(
      'import { startStepUpPasskey } from "../api/cluckwork";\nexport function DirectStartPage() { return startStepUpPasskey(); }',
      resolve(process.cwd(), "src/routes/DirectStartPage.tsx"),
    )).toEqual({ sites: ["DirectStartPage"], violations: [] });
  }, 20_000);

  it.each([
    "({ prove: run } = proof)",
    "({ nested: { assertPasskey: run } } = proof)",
    "({ [key]: run } = proof)",
    "for ({ prove: run } of proofs) run()",
  ])("refuses assigning an action to an existing variable through %s", (assignment) => {
    const { violations } = stepUpActions(`function f() { let run; ${assignment}; }`, CALLER_FILE);
    expect(violations).toHaveLength(1);
  });

  it("walks every .prove( and .assertPasskey( action keyed by file:function, supports EXCLUDED, and pins the exact production list", () => {
    const relFake = "routes/users/useFake.ts";
    const propPassed = stepUpActions(
      "export function CreateUserDialog({ proof }: { proof: any }) { async function onSneak() { await proof.prove(); } }",
      CALLER_FILE,
    );
    expect(propPassed).toEqual({ sites: [`${relFake}:CreateUserDialog.onSneak`], assertPasskeySites: [], violations: [] });

    const returnedHandle = stepUpActions(
      "export function UsersPage() { return () => void create.proof.prove(); }",
      CALLER_FILE,
    );
    expect(returnedHandle).toEqual({ sites: [`${relFake}:UsersPage`], assertPasskeySites: [], violations: [] });

    const assertCall = stepUpActions(
      "export function useChangeRole() { async function onSneak() { await proof.assertPasskey(); } }",
      CALLER_FILE,
    );
    expect(assertCall).toEqual({
      sites: [`${relFake}:useChangeRole.onSneak`],
      assertPasskeySites: [`${relFake}:useChangeRole.onSneak`],
      violations: [],
    });

    const destructured = stepUpActions(
      "export function useFake() { const { prove: runProof } = d; async function onGo() { await runProof(); } }",
      CALLER_FILE,
    );
    expect(destructured).toEqual({ sites: [`${relFake}:useFake.onGo`], assertPasskeySites: [], violations: [] });

    const staticComputed = stepUpActions(
      'export function useFake() { async function onGo() { await p["prove"](); await p[`assertPasskey`](); } }',
      CALLER_FILE,
    );
    expect(staticComputed).toEqual({
      sites: [`${relFake}:useFake.onGo`, `${relFake}:useFake.onGo`],
      assertPasskeySites: [`${relFake}:useFake.onGo`],
      violations: [],
    });

    // Aliased read, dynamic computed call, and computed destructuring all fail closed.
    expect(stepUpActions("export function f(p: any) { const fn = p.prove; return fn(); }", CALLER_FILE).violations.length).toBeGreaterThan(0);
    expect(stepUpActions('export function f(p: any) { const m = "prove"; return p[m](); }', CALLER_FILE).violations.length).toBeGreaterThan(0);
    expect(stepUpActions('export function f(p: any) { const k = "prove"; const { [k]: fn } = p; return fn(); }', CALLER_FILE).violations.length).toBeGreaterThan(0);

    // EXCLUDED subtracts at most one site per key and flags stale keys and blank reasons.
    const unrelated = stepUpActions(
      "export function checked(v: { prove: () => boolean }) { return v.prove(); }",
      resolve(process.cwd(), "src/lib/verifier.ts"),
    );
    expect(unrelated.sites).toEqual(["lib/verifier.ts:checked"]);
    expect(applyActionExclusions(unrelated, { "lib/verifier.ts:checked": "unrelated math helper" })).toEqual({
      sites: [],
      assertPasskeySites: [],
      violations: [],
    });
    expect(applyActionExclusions(unrelated, { "lib/gone.ts:old": "stale" }).violations).toEqual([
      "EXCLUDED:lib/gone.ts:old: stale exclusion (site not found by walk)",
    ]);
    expect(applyActionExclusions(unrelated, { "lib/verifier.ts:checked": "" }).violations).toEqual([
      "EXCLUDED:lib/verifier.ts:checked: exclusion requires a non-empty reason",
    ]);
    expect(applyActionExclusions(unrelated, { "lib/verifier.ts:checked": "   \t " }).violations).toEqual([
      "EXCLUDED:lib/verifier.ts:checked: exclusion requires a non-empty reason",
    ]);

    const twoInOne = stepUpActions(
      "export function checked(v: any, proof: any) { v.prove(); return proof.prove(); }",
      resolve(process.cwd(), "src/lib/verifier.ts"),
    );
    expect(applyActionExclusions(twoInOne, { "lib/verifier.ts:checked": "unrelated v.prove()" })).toEqual({
      sites: ["lib/verifier.ts:checked"],
      assertPasskeySites: [],
      violations: [],
    });

    const proveAndAssert = stepUpActions(
      "export function checked(v: any, proof: any) { v.prove(); return proof.assertPasskey(); }",
      resolve(process.cwd(), "src/lib/verifier.ts"),
    );
    expect(applyActionExclusions(proveAndAssert, { "lib/verifier.ts:checked": "unrelated v.prove()" })).toEqual({
      sites: ["lib/verifier.ts:checked"],
      assertPasskeySites: ["lib/verifier.ts:checked"],
      violations: [],
    });

    const singleAssert = stepUpActions(
      "export function checked(v: any) { return v.assertPasskey(); }",
      resolve(process.cwd(), "src/lib/verifier.ts"),
    );
    expect(applyActionExclusions(singleAssert, { "lib/verifier.ts:checked": "unrelated v.assertPasskey()" })).toEqual({
      sites: [],
      assertPasskeySites: [],
      violations: [],
    });

    const prod = productionStepUpActions();
    expect(prod.violations).toEqual([]);
    expect([...prod.sites].sort()).toEqual([
      "routes/ConnectPage.tsx:ConnectPage.allow",
      "routes/account/ChangePasswordSection.tsx:ChangePasswordSection.onSubmit",
      "routes/account/usePasskeys.ts:usePasskeys.onStepUp",
      "routes/account/useTwoFactor.ts:useTwoFactor.onProof",
      "routes/account/useTwoFactor.ts:useTwoFactor.onProof",
      "routes/users/useChangeEmail.ts:useChangeEmail.onChangeEmail",
      "routes/users/useChangeRole.ts:useChangeRole.onChangeRole",
      "routes/users/useCreateUser.ts:useCreateUser.onCreate",
      "routes/users/useDisableEnable.ts:useDisableEnable.onSubmitStepUp",
      "routes/users/useFactorReset.ts:useFactorReset.onReset",
      "routes/users/useFlockAccess.ts:useFlockAccess.onAssign",
      "routes/users/useFlockAccess.ts:useFlockAccess.onUnassign",
      "routes/users/useSetPassword.ts:useSetPassword.onSetPassword",
    ]);
    expect(prod.assertPasskeySites).toEqual([
      "routes/account/ChangePasswordSection.tsx:ChangePasswordSection.onSubmit",
    ]);
  }, 20_000);

  // #1443 — one production reader of GET /api/v1/auth/passkeys in the entire SPA.
  it("pins listPasskeys to PasskeysAvailabilityProvider with no second reader or raw URL bypass", () => {
    const prod = productionListPasskeysCallers();
    expect(prod.violations).toEqual([]);
    expect(prod.sites).toEqual(["PasskeysAvailabilityProvider.startEntry"]);

    expect(listPasskeysCallers(
      'import { listPasskeys } from "../api/cluckwork";\nexport function SneakPage() { return listPasskeys(); }',
      resolve(process.cwd(), "src/routes/SneakPage.tsx"),
    )).toEqual({ sites: ["SneakPage"], violations: [] });
    expect(listPasskeysCallers(
      'import { apiGet } from "../api/client";\nexport function SneakPage() { return apiGet("/auth/passkeys"); }',
      resolve(process.cwd(), "src/routes/SneakPage.tsx"),
    ).violations).toHaveLength(1);
  }, 20_000);
});

describe("references across modules", () => {
  it.each([
    ["import-equals", 'import * as api from "../../api/session"; import x = api.stepUp; function actual() { x(); }'],
    ["import-equals of a direct binding", 'import { stepUp } from "../../api/session"; import x = stepUp; function actual() { x(); }'],
    ["namespace import-equals", 'import api = require("../../api/session"); function actual() { api.stepUp(); }'],
    ["renamed barrel", 'import { s } from "./barrel"; function actual() { s(); }'],
    ["explicit .js edge", 'import { stepUp } from "../../api/session.js"; function actual() { stepUp(); }'],
  ])("finds the downstream call through %s", (_, source) => {
    const files = {
      [FILE]: source + '\nimport { stepUp as unrelated } from "./decoy"; function other() { unrelated(); }',
      [resolve(SRC, "routes/users/barrel.ts")]: 'export { stepUp as s } from "../../api/session";',
      [resolve(SRC, "routes/users/decoy.ts")]: "export function stepUp() {}",
    };
    expect(fixture(files, (project) => callerInventory(project, [FILE], "stepUp")).sites).toEqual(["actual"]);
  });

  it("reports only the tracked static template import", () => {
    const result = uses("async function f() { await import(`./elsewhere`);\n await import(`../../api/session.js`); }");
    expect(result.violations).toEqual(["routes/users/useFake.ts:2: dynamic import of a possible tracked module"]);
  });
});
