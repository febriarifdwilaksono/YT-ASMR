import { startupChecks } from "./lib/server/startup-checks";
import { migrateSecrets } from "./lib/server/db";
import { ensureWorker } from "./lib/server/pipeline";
import { ensureScheduler } from "./lib/server/analytics";
startupChecks();
migrateSecrets().catch((e) => console.error("[secrets] migration failed:", e.message));
ensureWorker();
ensureScheduler();
