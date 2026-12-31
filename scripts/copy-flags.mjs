// Flags are served as plain files so a page only downloads the few it shows.
import { cpSync, existsSync } from "node:fs";

const from = "node_modules/flag-icons/flags/4x3";
if (existsSync(from)) cpSync(from, "public/flags", { recursive: true });
