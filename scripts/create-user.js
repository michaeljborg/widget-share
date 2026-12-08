// Creates a user and prints their personal token.
// Usage: npm run user:create -- --name "Riley" [--group main]
import { parseArgs } from "node:util";
import { closeSql, getSql } from "../lib/db.js";
import { createUser } from "../lib/users.js";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    group: { type: "string", default: "main" },
  },
});

if (!values.name) {
  console.error('Usage: npm run user:create -- --name "Riley" [--group main]');
  process.exit(1);
}

try {
  const { user, token } = await createUser(getSql(), {
    name: values.name,
    groupName: values.group,
  });
  console.log(`Created ${user.name} (id ${user.id}) in group "${values.group}".`);
  console.log("");
  console.log(`Token: ${token}`);
  console.log("");
  console.log("Give this token to them privately. It is shown only once.");
  console.log("They paste it into Scriptable the first time they run send-mission.");
} finally {
  await closeSql();
}
