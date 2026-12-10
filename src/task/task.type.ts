import { builder } from "../builder.js";

builder.prismaObject("Task", {
  description: "A single task, within a TaskList.",
  fields: (t) => ({
    id: t.exposeID("id"),
    title: t.exposeString("title"),
    completed: t.exposeBoolean("completed"),
    position: t.exposeInt("position"),
    taskList: t.relation("taskList"),
  }),
});
