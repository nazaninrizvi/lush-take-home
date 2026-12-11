import { createServer } from "node:http";
import { yoga } from "./app.js";

const server = createServer(yoga);
server.listen(4000, () => {
  console.log("Visit http://localhost:4000/graphql");
});
