import type { Viewer } from "@/lib/types";
import type { AgentIdentity } from "../agent/types";

export type ApiEnv = {
  Variables: {
    viewer: Viewer;
    agent?: AgentIdentity;
  };
};
