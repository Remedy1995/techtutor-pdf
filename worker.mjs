import "dotenv/config";
import { startWorker } from "./lib/worker.mjs";

startWorker({ pollMs: Number(process.env.WORKER_POLL_MS || 750) });
console.log("TechTutor worker running");
