import "dotenv/config";
import { validateProductionConfig } from "../lib/config.mjs";

const result = validateProductionConfig(process.env);
for (const warning of result.warnings) console.warn(`WARNING ${warning}`);
for (const error of result.errors) console.error(`ERROR ${error}`);
if (!result.valid) process.exit(1);
console.log("Production configuration is complete.");
