import { builder } from "../builder.js";
import { prisma } from "../db.js";

builder.queryField("taskLists", (t) =>
  t.prismaField({
    type: ["TaskList"],
    description: "All task lists, oldest first.",
    resolve: (query) =>
      prisma.taskList.findMany({ ...query, orderBy: { createdAt: "asc" } }),
  }),
);
