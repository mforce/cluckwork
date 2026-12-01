import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isProductionSource,
  productionStepUpActions,
  productionStepUpDialogCallers,
  productionStepUpPasskeyCallers,
  productionStepUpProofCallers,
  productionStepUpUses,
  stepUpActions,
  stepUpDialogCallers,
  stepUpPasskeyCallers,
  stepUpProofCallers,
  stepUpUses,
} from "./stepUpCallers";

// #1279 — the walk's own behaviour, pinned against synthetic sources, so a
// caller written in a shape the real tree lacks today is still found, and any
// other use of the binding is reported.
const FILE = resolve(process.cwd(), "src/routes/users/useFake.ts");
const uses = (source: string) => stepUpUses(source, FILE);
const sites = (source: string) => uses(source).sites;
const flagged = (source: string) => uses(source).violations.length;

const DIRECT = 'import { stepUp } from "../../api/client";\n';
const NAMESPACE = 'import * as api from "../../api/client";\n';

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
  it.each(["routes/a.ts", "routes/a.tsx", "routes/a.mts", "routes/a.cts", "routes/a.js", "routes/a.jsx", "vite-env.d.ts"])("reads %s", (path) => {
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
  });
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

  it("pins every production useStepUpProof, useStepUpPasskey, and useStepUpDialog caller with no violations", () => {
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
  });

  it("walks every .prove( and .assertPasskey( action by name regardless of receiver, and fails closed on aliases or computed accesses", () => {
    const propPassed = stepUpActions(
      "export function CreateUserDialog({ proof }: { proof: any }) { async function onSneak() { await proof.prove(); } }",
      CALLER_FILE,
    );
    expect(propPassed).toEqual({ sites: ["CreateUserDialog.onSneak"], assertPasskeySites: [], violations: [] });

    const returnedHandle = stepUpActions(
      "export function UsersPage() { return () => void create.proof.prove(); }",
      CALLER_FILE,
    );
    expect(returnedHandle).toEqual({ sites: ["UsersPage"], assertPasskeySites: [], violations: [] });

    const assertCall = stepUpActions(
      "export function useChangeRole() { async function onSneak() { await proof.assertPasskey(); } }",
      CALLER_FILE,
    );
    expect(assertCall).toEqual({
      sites: ["useChangeRole.onSneak"],
      assertPasskeySites: ["useChangeRole.onSneak"],
      violations: [],
    });

    const destructured = stepUpActions(
      "export function useFake() { const { prove: runProof } = d; async function onGo() { await runProof(); } }",
      CALLER_FILE,
    );
    expect(destructured).toEqual({ sites: ["useFake.onGo"], assertPasskeySites: [], violations: [] });

    const staticComputed = stepUpActions(
      'export function useFake() { async function onGo() { await p["prove"](); await p[`assertPasskey`](); } }',
      CALLER_FILE,
    );
    expect(staticComputed).toEqual({
      sites: ["useFake.onGo", "useFake.onGo"],
      assertPasskeySites: ["useFake.onGo"],
      violations: [],
    });

    // Aliased read, dynamic computed call, and computed destructuring all fail closed.
    expect(stepUpActions("export function f(p: any) { const fn = p.prove; return fn(); }", CALLER_FILE).violations.length).toBeGreaterThan(0);
    expect(stepUpActions('export function f(p: any) { const m = "prove"; return p[m](); }', CALLER_FILE).violations.length).toBeGreaterThan(0);
    expect(stepUpActions('export function f(p: any) { const k = "prove"; const { [k]: fn } = p; return fn(); }', CALLER_FILE).violations.length).toBeGreaterThan(0);

    const prod = productionStepUpActions();
    expect(prod.violations).toEqual([]);
    expect(prod.sites.length).toBeGreaterThanOrEqual(13);
    expect(new Set(prod.sites).size).toBeGreaterThanOrEqual(12);
    expect(prod.assertPasskeySites).toEqual(["ChangePasswordSection.onSubmit"]);
  });
});
