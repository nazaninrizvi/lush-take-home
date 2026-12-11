import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/db.js";
import { createList, errorCode, move, resetDb, titlesIn } from "./helpers.js";

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("moveTask within a list", () => {
  it("moves a task up", async () => {
    const list = await createList("L", ["A", "B", "C", "D", "E"]);
    const res = await move(list.ids.D, 1);
    expect(res.errors).toBeUndefined();
    expect(await titlesIn(list.id)).toEqual(["A", "D", "B", "C", "E"]);
  });

  it("moves a task down", async () => {
    const list = await createList("L", ["A", "B", "C", "D", "E"]);
    await move(list.ids.B, 3);
    expect(await titlesIn(list.id)).toEqual(["A", "C", "D", "B", "E"]);
  });

  it("moves a task to the first and last positions", async () => {
    const list = await createList("L", ["A", "B", "C"]);
    await move(list.ids.A, 2);
    expect(await titlesIn(list.id)).toEqual(["B", "C", "A"]);
    await move(list.ids.A, 0);
    expect(await titlesIn(list.id)).toEqual(["A", "B", "C"]);
  });

  it("leaves the list unchanged when moving to the current position", async () => {
    const list = await createList("L", ["A", "B", "C"]);
    const res = await move(list.ids.B, 1);
    expect(res.data?.moveTask.position).toBe(1);
    expect(await titlesIn(list.id)).toEqual(["A", "B", "C"]);
  });

  it("rejects a position past the end, changing nothing", async () => {
    const list = await createList("L", ["A", "B", "C"]);
    expect(errorCode(await move(list.ids.A, 3))).toBe("VALIDATION_ERROR");
    expect(await titlesIn(list.id)).toEqual(["A", "B", "C"]);
  });

  it("rejects a negative position", async () => {
    const list = await createList("L", ["A", "B"]);
    expect(errorCode(await move(list.ids.A, -1))).toBe("VALIDATION_ERROR");
  });
});

describe("moveTask across lists", () => {
  it("moves into the middle of another list and closes the gap behind it", async () => {
    const from = await createList("From", ["A", "B", "C"]);
    const to = await createList("To", ["X", "Y"]);
    await move(from.ids.B, 1, to.id);
    expect(await titlesIn(from.id)).toEqual(["A", "C"]);
    expect(await titlesIn(to.id)).toEqual(["X", "B", "Y"]);
  });

  it("appends to the end of another list", async () => {
    const from = await createList("From", ["A"]);
    const to = await createList("To", ["X", "Y"]);
    await move(from.ids.A, 2, to.id);
    expect(await titlesIn(from.id)).toEqual([]);
    expect(await titlesIn(to.id)).toEqual(["X", "Y", "A"]);
  });

  it("moves into an empty list", async () => {
    const from = await createList("From", ["A", "B"]);
    const empty = await createList("Empty", []);
    await move(from.ids.A, 0, empty.id);
    expect(await titlesIn(from.id)).toEqual(["B"]);
    expect(await titlesIn(empty.id)).toEqual(["A"]);
  });

  it("rejects a position past the end of the destination, changing nothing", async () => {
    const from = await createList("From", ["A"]);
    const to = await createList("To", ["X", "Y"]);
    expect(errorCode(await move(from.ids.A, 3, to.id))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await titlesIn(from.id)).toEqual(["A"]);
    expect(await titlesIn(to.id)).toEqual(["X", "Y"]);
  });

  it("returns NOT_FOUND for a missing destination list, changing nothing", async () => {
    const from = await createList("From", ["A", "B"]);
    expect(errorCode(await move(from.ids.A, 0, MISSING_ID))).toBe("NOT_FOUND");
    expect(await titlesIn(from.id)).toEqual(["A", "B"]);
  });

  it("returns NOT_FOUND for a missing task", async () => {
    expect(errorCode(await move(MISSING_ID, 0))).toBe("NOT_FOUND");
  });
});

describe("moveTask keeps order well-defined", () => {
  it("keeps every list contiguous over 200 random moves", async () => {
    const lists = [
      await createList("L1", ["a1", "a2", "a3", "a4"]),
      await createList("L2", ["b1", "b2", "b3"]),
      await createList("L3", ["c1", "c2"]),
    ];
    const allTitles = lists.flatMap((l) => Object.keys(l.ids)).sort();
    const allIds = lists.flatMap((l) => Object.values(l.ids));

    let seed = 42;
    const random = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % max;
    };

    for (let i = 0; i < 200; i++) {
      const taskId = allIds[random(allIds.length)];
      const dest = lists[random(lists.length)];
      const task = await prisma.task.findUniqueOrThrow({
        where: { id: taskId },
      });
      const destCount = await prisma.task.count({
        where: { taskListId: dest.id },
      });
      const max = task.taskListId === dest.id ? destCount - 1 : destCount;

      const res = await move(taskId, random(max + 1), dest.id);
      expect(res.errors).toBeUndefined();

      const titles = [];
      for (const l of lists) titles.push(...(await titlesIn(l.id)));
      expect(titles.sort()).toEqual(allTitles);
    }
  });
});

describe("moveTask under concurrency", () => {
  it("serialises concurrent moves in one list without errors or gaps", async () => {
    const titles = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const list = await createList("L", titles);

    const results = await Promise.all(
      titles.map((t, i) => move(list.ids[t], (i * 3) % titles.length)),
    );

    for (const r of results) expect(r.errors).toBeUndefined();
    expect((await titlesIn(list.id)).sort()).toEqual([...titles].sort());
  });

  it("lets one of two racing cross-list moves win and rejects or applies the other", async () => {
    const source = await createList("Source", ["T", "U"]);
    const dest1 = await createList("Dest1", ["X"]);
    const dest2 = await createList("Dest2", ["Y"]);

    const results = await Promise.all([
      move(source.ids.T, 0, dest1.id),
      move(source.ids.T, 0, dest2.id),
    ]);

    for (const r of results) {
      if (r.errors) expect(errorCode(r)).toBe("CONFLICT");
    }
    expect(results.some((r) => !r.errors)).toBe(true);

    const lists = [
      await titlesIn(source.id),
      await titlesIn(dest1.id),
      await titlesIn(dest2.id),
    ];
    expect(lists.flat().filter((t) => t === "T")).toHaveLength(1);
  });
});
