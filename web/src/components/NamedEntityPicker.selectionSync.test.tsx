import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import { FlockPicker } from "./FlockPicker";
import { listFlocks, getFlock } from "../api/cluckwork";
import type { Flock } from "../api/cluckwork";
import { NO_RECORD_HISTORY } from "../test/fixtures";

vi.mock("../api/cluckwork", () => ({
  listFlocks: vi.fn(),
  getFlock: vi.fn(),
}));

const mockListFlocks = vi.mocked(listFlocks);
const mockGetFlock = vi.mocked(getFlock);

const F = (id: string, name: string, status: Flock["status"] = "Active"): Flock => ({
  ...NO_RECORD_HISTORY,
  id, farmId: "farm1", houseId: "h1", name, breed: "ISA",
  placementDate: "2026-01-01", initialCount: 100, currentBirds: 98, status, version: 0,
});

beforeEach(() => {
  vi.resetAllMocks();
  mockListFlocks.mockResolvedValue([F("f1", "Flock 01"), F("f2", "Flock 02")]);
  mockGetFlock.mockImplementation(async (id: string) => F(id, `Exact ${id}`, "Archived"));
});

describe("NamedEntityPicker unified selection sync (#1605)", () => {
  it("runs fetchExact after a controlled reset clears the old discovery window even if the requested id was in that window", async () => {
    const f1 = F("f1", "Flock 01");
    const f2Exact = F("f2", "Exact Flock 02");
    mockListFlocks.mockResolvedValue([f1, F("f2", "Flock 02")]);
    mockGetFlock.mockResolvedValueOnce(f2Exact);
    const onSnapshot = vi.fn();

    const view = (props: { controlled: Flock | null; gen: number; reqId: string | null }) => (
      <FlockPicker label="Pick" eligibility="all" required open
        controlledCommitted={props.controlled}
        controlledGeneration={props.gen}
        requestedId={props.reqId}
        onSnapshot={onSnapshot} />
    );

    const r = render(view({ controlled: f1, gen: 1, reqId: null }));
    await screen.findByRole("option", { name: "Flock 02" });
    expect(mockGetFlock).not.toHaveBeenCalled();

    r.rerender(view({ controlled: null, gen: 2, reqId: "f2" }));
    await waitFor(() => expect(mockGetFlock).toHaveBeenCalledWith("f2"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(f2Exact));
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("committed");
  });

  it("runs fetchExact when a controlled reset to null re-requests the formerly committed id", async () => {
    const fxOld = F("fx", "Old Coop", "Archived");
    const fxFresh = F("fx", "Old Coop Refreshed", "Archived");
    mockGetFlock.mockResolvedValueOnce(fxFresh);
    const onSnapshot = vi.fn();

    const view = (props: { controlled: Flock | null; gen: number; reqId: string | null }) => (
      <FlockPicker label="Pick" eligibility="all" required open={false}
        controlledCommitted={props.controlled}
        controlledGeneration={props.gen}
        requestedId={props.reqId}
        onSnapshot={onSnapshot}
        trigger={<button type="button">trigger</button>} />
    );

    const r = render(view({ controlled: fxOld, gen: 1, reqId: null }));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(fxOld));
    expect(mockGetFlock).not.toHaveBeenCalled();

    r.rerender(view({ controlled: null, gen: 2, reqId: "fx" }));
    await waitFor(() => expect(mockGetFlock).toHaveBeenCalledWith("fx"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(fxFresh));
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("committed");
  });

  it.each(["resolving", "unavailable"] as const)(
    "clearing requestedId while %s resets to blank and invalidates the read even when controlledCommitted holds that id",
    async (phase) => {
      let resolveExact!: (flock: Flock) => void;
      if (phase === "resolving") {
        mockGetFlock.mockReturnValueOnce(new Promise((r) => { resolveExact = r; }));
      } else {
        mockGetFlock.mockRejectedValueOnce(new Error("not found"));
      }
      const stale = F("f-req", "Stale Name", "Archived");
      const onSnapshot = vi.fn();

      const view = (reqId: string | null) => (
        <FlockPicker label="Pick" eligibility="all" open={false}
          controlledCommitted={stale}
          requestedId={reqId}
          onSnapshot={onSnapshot}
          trigger={<button type="button">trigger</button>} />
      );

      const r = render(view("f-req"));
      await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe(phase));

      r.rerender(view(null));
      await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("blank"));
      expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBeNull();

      if (phase === "resolving") {
        await act(async () => { resolveExact(F("f-req", "Late Resolve", "Archived")); });
        expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("blank");
        expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBeNull();
      }
    },
  );

  it.each(["resolving", "unavailable"] as const)(
    "clearing requestedId while %s resets to blank when controlledCommitted holds an older entity",
    async (phase) => {
      let resolveExact!: (flock: Flock) => void;
      if (phase === "resolving") {
        mockGetFlock.mockReturnValueOnce(new Promise((r) => { resolveExact = r; }));
      } else {
        mockGetFlock.mockRejectedValueOnce(new Error("not found"));
      }
      const oldEntity = F("f-old", "Old Flock");
      const onSnapshot = vi.fn();

      const view = (reqId: string | null) => (
        <FlockPicker label="Pick" eligibility="all" open={false}
          controlledCommitted={oldEntity}
          controlledGeneration={1}
          requestedId={reqId}
          onSnapshot={onSnapshot}
          trigger={<button type="button">trigger</button>} />
      );

      const r = render(view(null));
      await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(oldEntity));

      r.rerender(view("f-next"));
      await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe(phase));

      r.rerender(view(null));
      await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("blank"));
      expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBeNull();

      if (phase === "resolving") {
        await act(async () => { resolveExact(F("f-next", "Late Next", "Archived")); });
        expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("blank");
        expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBeNull();
      }
    },
  );

  it("preserves the loaded discovery window options on a same-entity controlled generation bump", async () => {
    const f1 = F("f1", "Flock 01");
    mockListFlocks.mockResolvedValue([f1, F("f2", "Flock 02")]);
    const view = (gen: number) => (
      <FlockPicker label="Pick" eligibility="all" required open
        controlledCommitted={f1}
        controlledGeneration={gen} />
    );

    const r = render(view(1));
    await screen.findByRole("option", { name: "Flock 02" });
    expect(mockListFlocks).toHaveBeenCalledTimes(1);

    r.rerender(view(2));
    await act(async () => {});

    expect(screen.queryAllByRole("option").map((el) => el.textContent)).toEqual(["Flock 01", "Flock 02"]);
    expect(mockListFlocks).toHaveBeenCalledTimes(1);
  });

  it("invalidates a pending exact read and commits the in-window entity on Back navigation (#1606)", async () => {
    const f1 = F("f1", "Flock 01");
    const f2 = F("f2", "Flock 02");
    mockListFlocks.mockResolvedValue([f1, f2]);
    let resolveOfflist!: (flock: Flock) => void;
    mockGetFlock.mockReturnValueOnce(new Promise((r) => { resolveOfflist = r; }));
    const onSnapshot = vi.fn();

    const view = (reqId: string | null) => (
      <FlockPicker label="Pick" eligibility="all" open
        requestedId={reqId}
        onSnapshot={onSnapshot} />
    );

    const r = render(view(null));
    await screen.findByRole("option", { name: "Flock 01" });

    r.rerender(view("f-off"));
    await waitFor(() => expect(mockGetFlock).toHaveBeenCalledWith("f-off"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("resolving"));

    r.rerender(view("f1"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(f1));
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("committed");
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.canSubmit).toBe(true);
    expect(screen.getByRole("combobox")).toHaveValue("Flock 01");
    expect(screen.queryAllByRole("option").map((el) => el.textContent)).toEqual(["Flock 01", "Flock 02"]);
    expect(mockGetFlock).toHaveBeenCalledTimes(1);

    await act(async () => { resolveOfflist(F("f-off", "Late Offlist", "Archived")); });

    expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(f1);
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("committed");
    expect(screen.getByRole("combobox")).toHaveValue("Flock 01");
  });

  it("commits the in-window entity without a new exact GET on Back navigation from unavailable (#1606)", async () => {
    const f1 = F("f1", "Flock 01");
    const f2 = F("f2", "Flock 02");
    mockListFlocks.mockResolvedValue([f1, f2]);
    mockGetFlock.mockRejectedValueOnce(new Error("not found"));
    const onSnapshot = vi.fn();

    const view = (reqId: string | null) => (
      <FlockPicker label="Pick" eligibility="all" open
        requestedId={reqId}
        onSnapshot={onSnapshot} />
    );

    const r = render(view(null));
    await screen.findByRole("option", { name: "Flock 01" });

    r.rerender(view("f-off"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("unavailable"));
    expect(mockGetFlock).toHaveBeenCalledTimes(1);

    r.rerender(view("f1"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(f1));
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("committed");
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.canSubmit).toBe(true);
    expect(screen.getByRole("combobox")).toHaveValue("Flock 01");
    expect(screen.queryAllByRole("option").map((el) => el.textContent)).toEqual(["Flock 01", "Flock 02"]);
    expect(mockGetFlock).toHaveBeenCalledTimes(1);
  });

  it("drops a late exact rejection after Back navigation to an in-window entity (#1606)", async () => {
    const f1 = F("f1", "Flock 01");
    mockListFlocks.mockResolvedValue([f1, F("f2", "Flock 02")]);
    let rejectOfflist!: (err: Error) => void;
    mockGetFlock.mockReturnValueOnce(new Promise((_, rej) => { rejectOfflist = rej; }));
    const onSnapshot = vi.fn();

    const view = (reqId: string | null) => (
      <FlockPicker label="Pick" eligibility="all" open
        requestedId={reqId}
        onSnapshot={onSnapshot} />
    );

    const r = render(view(null));
    await screen.findByRole("option", { name: "Flock 01" });

    r.rerender(view("f-off"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("resolving"));

    r.rerender(view("f1"));
    await waitFor(() => expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(f1));

    await act(async () => { rejectOfflist(new Error("404")); });

    expect(onSnapshot.mock.calls.at(-1)?.[0]?.committed).toBe(f1);
    expect(onSnapshot.mock.calls.at(-1)?.[0]?.selectionPhase).toBe("committed");
  });
});
