export const repairBookingErrors: Record<string, string> = {
  invalid: "Check the repair details and try again.",
  "photo-type": "Choose a JPG, PNG, or WebP photo.",
  "photo-size": "That photo is too large. Use an image under 5 MB.",
  unavailable: "The repair request could not be saved. Please try again.",
};

export const repairDecisionErrors: Record<string, string> = {
  "decision-unavailable": "This repair is not waiting for approval.",
  "estimate-required": "This repair does not have an estimate to approve.",
  unavailable: "The repair could not be updated. Please try again.",
};
