import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { orNotFound } from "../errors.js";
import { idSchema } from "../validation.js";
import { deleteTask } from "./deleteTask.js";
import { moveTask } from "./moveTask.js";
import { lockTaskList } from "./positions.js";
import {
  AddTaskInput,
  addTaskSchema,
  MoveTaskInput,
  moveTaskSchema,
  UpdateTaskInput,
  updateTaskSchema,
} from "./task.inputs.js";

builder.mutationField("addTask", (t) =>
  t.prismaField({
    type: "Task",
    description: "Adds a task to the end of the list.",
    args: { input: t.arg({ type: AddTaskInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const { taskListId, title } = addTaskSchema.parse(input);
      return prisma.$transaction(async (tx) => {
        await lockTaskList(tx, taskListId);
        const last = await tx.task.aggregate({
          where: { taskListId },
          _max: { position: true },
        });
        const position = (last._max.position ?? -1) + 1;
        return tx.task.create({
          ...query,
          data: { taskListId, title, position },
        });
      });
    },
  }),
);

builder.mutationField("updateTask", (t) =>
  t.prismaField({
    type: "Task",
    description: "Partial update: only the fields you send are changed.",
    args: { input: t.arg({ type: UpdateTaskInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const { id, ...data } = updateTaskSchema.parse({
        id: input.id,
        title: input.title ?? undefined,
        completed: input.completed ?? undefined,
      });
      return orNotFound("Task", id, () =>
        prisma.task.update({ ...query, where: { id }, data }),
      );
    },
  }),
);

builder.mutationField("deleteTask", (t) =>
  t.field({
    type: "ID",
    description: "Deletes a task and closes the gap. Returns the deleted id.",
    args: {
      id: t.arg.id({ required: true, description: "The task to delete." }),
    },
    resolve: async (_root, args) => {
      const id = idSchema.parse(args.id);
      await prisma.$transaction((tx) => deleteTask(tx, id));
      return id;
    },
  }),
);

builder.mutationField("moveTask", (t) =>
  t.prismaField({
    type: "Task",
    description:
      "Moves a task within its list or into another list, keeping every list's positions 0 to n-1.",
    args: { input: t.arg({ type: MoveTaskInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const args = moveTaskSchema.parse({
        id: input.id,
        toPosition: input.toPosition,
        toTaskListId: input.toTaskListId ?? undefined,
      });
      return prisma.$transaction(async (tx) => {
        await moveTask(tx, args);
        return tx.task.findUniqueOrThrow({ ...query, where: { id: args.id } });
      });
    },
  }),
);
