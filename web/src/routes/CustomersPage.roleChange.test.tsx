import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { CustomersPage } from "./CustomersPage";
import { listCustomerBalances, listCustomers } from "../api/cluckwork";

// #1593 — the balances read is admin-only, so a result that lands after the
// role dropped belongs to nobody. The role has to flip MID-RENDER for that to
// be observable, which the token-seeded AuthProvider cannot do, so this file
// mocks useAuth directly (StockPage.roleChange.test.tsx's technique).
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

    expect(screen.queryByText("Could not load customer balances.")).not.toBeInTheDocument();
  });
});
