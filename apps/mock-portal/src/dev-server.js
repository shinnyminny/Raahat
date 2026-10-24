import app from "./portal.js";
import { backend } from "./store.js";

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Kavach sandbox portal on http://localhost:${PORT} (storage: ${backend})`));
