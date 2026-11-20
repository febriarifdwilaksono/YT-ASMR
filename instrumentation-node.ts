import { startupChecks } from "./lib/server/startup-checks";
import { ensureWorker } from "./lib/server/pipeline";
import { ensureScheduler } from "./lib/server/analytics";
startupChecks();
ensureWorker();
ensureScheduler();
