import { builder } from "../builder.js";
import { prisma } from "../db.js";

builder.prismaObject("TaskList", {
  description: "A named, ordered list of tasks.",
  fields: (t) => ({
    id: t.exposeID("id"),
    title: t.exposeString("title"),
    createdAt: t.string({
      description: "When the list was created (ISO 8601).",
      resolve: (list) => list.createdAt.toISOString(),
    }),
    tasks: t.relation("tasks", {
      description: "Tasks in user-defined order.",
      query: { orderBy: { position: "asc" } },
    }),
  }),
});

builder.queryField("taskLists", (t) =>
  t.prismaField({
    type: ["TaskList"],
    description: "All task lists, oldest first",
    resolve: (query) =>
      prisma.taskList.findMany({ ...query, orderBy: { createdAt: "asc" } }),
  }),
);
