// Copies the game catalogs from functions/ (the server's source of truth) into
// the web app, which bundles them so reading them costs no Firestore reads
// (docs/COSTS.md → static catalogs). A functions test fails if they drift.
import { copyFileSync, readdirSync } from "node:fs";

const from = new URL("../functions/src/catalog/", import.meta.url);
const to = new URL("../web/src/data/", import.meta.url);

for (const file of readdirSync(from).filter((f) => f.endsWith(".json"))) {
  copyFileSync(new URL(file, from), new URL(file, to));
  console.log(`synced ${file}`);
}
