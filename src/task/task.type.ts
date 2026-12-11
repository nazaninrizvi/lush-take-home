import { builder } from "../builder.js";

builder.prismaObject("Task", {
  description: "A single task within a task list.",
  fields: (t) => ({
    id: t.exposeID("id"),
    title: t.exposeString("title"),
    completed: t.exposeBoolean("completed", {
      description: "Whether the task is done.",
    }),
    position: t.exposeInt("position", {
      description:
        "Zero-based order within its list. Positions are always 0 to n-1 with no gaps.",
    }),
    taskList: t.relation("taskList", {
      description: "The list this task belongs to.",
    }),
  }),
});
