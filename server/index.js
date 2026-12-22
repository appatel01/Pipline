import app from "./server.js";
import { PORT, GEMINI_MODEL } from "./config/env.js";
import { isSupabaseConfigured } from "./config/supabase.js";

app.listen(PORT, () => {
    console.log("-----------------------------------");
    console.log("PIPLINE BACKEND STARTED");
    console.log(`Model: ${GEMINI_MODEL}`);
    console.log(`Supabase configured: ${isSupabaseConfigured}`);
    console.log("Opportunity search: ENABLED");
    console.log("Sources: Remotive, Arbeitnow, Remote OK, Seed");
    console.log(`Server: http://localhost:${PORT}`);
    console.log("-----------------------------------");
});
