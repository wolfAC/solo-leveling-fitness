import { setGlobalOptions } from "firebase-functions/v2";

// docs/COSTS.md → functions settings: one region near users, small instances,
// many requests per instance, no warm instances.
setGlobalOptions({
  region: "asia-south1",
  memory: "256MiB",
  concurrency: 80,
  minInstances: 0,
});
