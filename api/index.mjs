// Vercel entry: every /api request is handled by the Raahat Express app, bundled into
// apps/server/dist by `npm run build:vercel`. TinyFish work continues after the response
// through waitUntil (see apps/server/src/tinyfish/runs.ts), up to maxDuration in vercel.json.
import { app } from "../apps/server/dist/app.mjs";

export default app;
