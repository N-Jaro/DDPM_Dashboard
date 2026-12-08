import { useContext } from "react";
import { IncidentWorkflowContext } from "./incidentWorkflow";

export function useIncidentWorkflow() {
  const value = useContext(IncidentWorkflowContext);
  if (!value) {
    throw new Error(
      "useIncidentWorkflow must be used within IncidentWorkflowProvider.",
    );
  }
  return value;
}
