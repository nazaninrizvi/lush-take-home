import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { prisma } from "../src/db.js";
import {
  createList,
  errorCode,
  gql,
  MISSING_ID,
  move,
  resetDb,
  titlesIn,
} from "./helpers.js";

const DELETE = `
  mutation Delete($id: ID!) {
    deleteTask(id: $id)
  }
`;
const del = (id: string) =>
  gql(DELETE, z.object({ deleteTask: z.string() }), { id });

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("deleteTask", () => {
  it("deletes a middle task and closes the gap", async () => {
    const list = await createList("L", ["A", "B", "C", "D"]);
    const res = await del(list.ids.B);
    expect(res.data?.deleteTask).toBe(list.ids.B);
    expect(await titlesIn(list.id)).toEqual(["A", "C", "D"]);
  });

  it("returns NOT_FOUND for a missing task", async () => {
    expect(errorCode(await del(MISSING_ID))).toBe("NOT_FOUND");
  });

  it("stays consistent when racing a move to another list", async () => {
    const source = await createList("Source", ["T", "U", "V"]);
    const dest = await createList("Dest", ["X"]);

    const [moved, deleted] = await Promise.all([
      move(source.ids.T, 0, dest.id),
      del(source.ids.T),
    ]);

    for (const r of [moved, deleted]) {
      if (r.errors) expect(["CONFLICT", "NOT_FOUND"]).toContain(errorCode(r));
    }

    const all = [...(await titlesIn(source.id)), ...(await titlesIn(dest.id))];
    expect(all.filter((t) => t === "T").length).toBeLessThanOrEqual(1);
  });
});
