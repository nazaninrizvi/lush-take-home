import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { prisma } from "../src/db.js";
import {
  createList,
  errorCode,
  gql,
  MISSING_ID,
  resetDb,
  titlesIn,
} from "./helpers.js";

const DELETE_LIST = `
  mutation DeleteList($id: ID!) {
    deleteTaskList(id: $id)
  }
`;
const deleteList = (id: string) =>
  gql(DELETE_LIST, z.object({ deleteTaskList: z.string() }), { id });

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("deleteTaskList", () => {
  it("deletes the list and all of its tasks, leaving other lists alone", async () => {
    const doomed = await createList("Doomed", ["A", "B", "C"]);
    const other = await createList("Other", ["X"]);

    const res = await deleteList(doomed.id);
    expect(res.data?.deleteTaskList).toBe(doomed.id);

    const list = await prisma.taskList.findUnique({ where: { id: doomed.id } });
    expect(list).toBeNull();
    const leftover = await prisma.task.count({
      where: { id: { in: Object.values(doomed.ids) } },
    });
    expect(leftover).toBe(0);
    expect(await titlesIn(other.id)).toEqual(["X"]);
  });

  it("returns NOT_FOUND for a missing list", async () => {
    expect(errorCode(await deleteList(MISSING_ID))).toBe("NOT_FOUND");
  });
});
