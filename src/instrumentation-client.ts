import { installActionTimeLimit } from "@/lib/action-time-limit";
import { installBackGuard } from "@/lib/back-guard";

// Runs before the router starts; both files explain why that matters.
installBackGuard();
installActionTimeLimit();
