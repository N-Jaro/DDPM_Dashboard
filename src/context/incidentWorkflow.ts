import { createContext } from "react";
import type { IncidentWorkflowContextValue } from "../types/IncidentWorkflow";

export const IncidentWorkflowContext =
  createContext<IncidentWorkflowContextValue | null>(null);
