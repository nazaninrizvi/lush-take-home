import { builder } from "../builder.js";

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
