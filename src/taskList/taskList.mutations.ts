import { z } from "zod";
import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { orNotFound } from "../errors.js";
import { idSchema, titleSchema } from "../validation.js";

const addTaskListSchema = z.object({ title: titleSchema });

const AddTaskListInput = builder.inputType("AddTaskListInput", {
  description: "A new, empty task list.",
  fields: (t) => ({
    title: t.string({
      required: true,
      description: "List title, 1 to 200 characters (trimmed).",
    }),
  }),
});

builder.mutationField("addTaskList", (t) =>
  t.prismaField({
    type: "TaskList",
    description: "Creates an empty list for tasks to be added to.",
    args: { input: t.arg({ type: AddTaskListInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const { title } = addTaskListSchema.parse(input);
      return prisma.taskList.create({ ...query, data: { title } });
    },
  }),
);

builder.mutationField("deleteTaskList", (t) =>
  t.field({
    type: "ID",
    description:
      "Deletes the list and all of its tasks. Returns the deleted id.",
    args: {
      id: t.arg.id({ required: true, description: "The list to delete." }),
    },
    resolve: async (_root, args) => {
      const id = idSchema.parse(args.id);
      await orNotFound("TaskList", id, () =>
        prisma.taskList.delete({ where: { id } }),
      );
      return id;
    },
  }),
);
