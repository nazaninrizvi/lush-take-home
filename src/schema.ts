import { builder } from "./builder.js";
import "./taskList/taskList.type.js";
import "./task/task.type.js";
import "./taskList/taskList.queries.js";
import "./task/task.queries.js";
import "./taskList/taskList.mutations.js";
import "./task/task.mutations.js";

export const schema = builder.toSchema();
