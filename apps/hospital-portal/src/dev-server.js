import app from "./portal.js";
import { backend } from "./store.js";

const PORT = process.env.PORT || 4100;
app.listen(PORT, () => console.log(`Sunrise MyRecords sandbox on http://localhost:${PORT} (storage: ${backend})`));
