import { createServer } from "node:http";
import { createYoga } from "graphql-yoga";
import { maskError } from "./errors.js";
import { schema } from "./schema.js";

const yoga = createYoga({ schema, maskedErrors: { maskError } });
const server = createServer(yoga);

server.listen(4000, () => {
  console.log("Visit http://localhost:4000/graphql");
});
