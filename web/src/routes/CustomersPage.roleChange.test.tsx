import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { CustomersPage } from "./CustomersPage";
import { listCustomerBalances, listCustomers } from "../api/cluckwork";
import type { CustomerBalances } from "../api/cluckwork";
import { en } from "../i18n/en";

// #1593 — the balances read is admin-only, so a result that lands after the
// role dropped belongs to nobody. The role has to change while the read is
// pending for that to be observable, which the token-seeded AuthProvider
// cannot do, so this file mocks useAuth directly
// (StockPage.roleChange.test.tsx's technique).
const auth = vi.hoisted(() => ({ isAdmin: true }));
vi.mock("../auth/useAuth", () => ({
  useAuth: () => ({ isAdmin: auth.isAdmin, role: auth.isAdmin ? "Admin" : "Worker" }),
}));

vi.mock("../api/cluckwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/cluckwork")>()),
  listCustomers: vi.fn(),
  listCustomerBalances: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  auth.isAdmin = true;
  vi.mocked(listCustomers).mockResolvedValue([
    { id: "c1", name: "Acme Eggs", phone: "555-1", email: null, address: null, note: null, version: 0 },
  ]);
});

describe("CustomersPage balances read on demotion (#1593)", () => {
  it("does not report a balances failure that lands after the role dropped", async () => {
    let reject!: (err: Error) => void;
    vi.mocked(listCustomerBalances).mockReturnValue(new Promise((_, r) => { reject = r; }));
    const view = render(<MemoryRouter><CustomersPage /></MemoryRouter>);
    await screen.findByRole("row", { name: /Acme Eggs/ });

    auth.isAdmin = false; view.rerender(<MemoryRouter><CustomersPage /></MemoryRouter>); // demote
    await act(async () => { reject(new Error("boom")); });

    expect(screen.queryByText(en.customers.loadBalancesErrorMessage)).not.toBeInTheDocument();
  });

  it("keeps the newer balances when a read from before the demotion resolves late", async () => {
    const balances = (outstandingMinorUnits: number): CustomerBalances => ({
      items: [{ customerId: "c1", confirmedTotalMinorUnits: 1000, paidMinorUnits: 0, outstandingMinorUnits }],
      currencyCode: "KWD", currencyMinorUnit: 3,
    });
    let resolveOld!: (b: CustomerBalances) => void;
    vi.mocked(listCustomerBalances)
      .mockReturnValueOnce(new Promise((r) => { resolveOld = r; }))
      .mockResolvedValue(balances(700));
    const view = render(<MemoryRouter><CustomersPage /></MemoryRouter>);
    await screen.findByRole("row", { name: /Acme Eggs/ });

    auth.isAdmin = false; view.rerender(<MemoryRouter><CustomersPage /></MemoryRouter>); // demote
    auth.isAdmin = true; view.rerender(<MemoryRouter><CustomersPage /></MemoryRouter>); // re-promote: a second read
    await screen.findByText("KWD 0.700");
    await act(async () => { resolveOld(balances(500)); });

    expect(screen.getByText("KWD 0.700")).toBeInTheDocument();
    expect(screen.queryByText("KWD 0.500")).not.toBeInTheDocument();
  });

  it("clears prior balances on demotion so stale amounts do not reappear while re-promotion loads (#1606)", async () => {
    const balances = (outstandingMinorUnits: number): CustomerBalances => ({
      items: [{ customerId: "c1", confirmedTotalMinorUnits: 1000, paidMinorUnits: 0, outstandingMinorUnits }],
      currencyCode: "KWD", currencyMinorUnit: 3,
    });
    let resolveNext!: (b: CustomerBalances) => void;
    vi.mocked(listCustomerBalances)
      .mockResolvedValueOnce(balances(500))
      .mockReturnValueOnce(new Promise((r) => { resolveNext = r; }));

    const view = render(<MemoryRouter><CustomersPage /></MemoryRouter>);
    await screen.findByText("KWD 0.500");

    auth.isAdmin = false; view.rerender(<MemoryRouter><CustomersPage /></MemoryRouter>);
    auth.isAdmin = true; view.rerender(<MemoryRouter><CustomersPage /></MemoryRouter>);

    expect(screen.queryByText("KWD 0.500")).not.toBeInTheDocument();

    await act(async () => { resolveNext(balances(900)); });
    expect(await screen.findByText("KWD 0.900")).toBeInTheDocument();
  });

  it("does not retain prior balances if the post-re-promotion load fails (#1606)", async () => {
    const balances: CustomerBalances = {
      items: [{ customerId: "c1", confirmedTotalMinorUnits: 1000, paidMinorUnits: 0, outstandingMinorUnits: 500 }],
      currencyCode: "KWD", currencyMinorUnit: 3,
    };
    vi.mocked(listCustomerBalances)
      .mockResolvedValueOnce(balances)
      .mockRejectedValueOnce(new Error("offline"));

    const view = render(<MemoryRouter><CustomersPage /></MemoryRouter>);
    await screen.findByText("KWD 0.500");

    auth.isAdmin = false; view.rerender(<MemoryRouter><CustomersPage /></MemoryRouter>);
    auth.isAdmin = true; view.rerender(<MemoryRouter><CustomersPage /></MemoryRouter>);

    expect(await screen.findByText(en.customers.loadBalancesErrorMessage)).toBeInTheDocument();
    expect(screen.queryByText("KWD 0.500")).not.toBeInTheDocument();
  });
});
