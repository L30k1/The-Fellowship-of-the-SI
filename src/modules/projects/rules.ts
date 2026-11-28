export type ProjectRole = "leader" | "supervisor" | "member";
export type ApprovalMode = "leader" | "supervisor";

export function canApproveFinal(role: ProjectRole, mode: ApprovalMode) {
  return mode === "supervisor" ? role === "supervisor" : role === "leader";
}

export function canCompleteTask(input: {
  evidenceCount: number;
  siApproved: boolean;
  leaderApproved: boolean;
  supervisorApproved: boolean;
  approvalMode: ApprovalMode;
}) {
  return input.evidenceCount > 0 && input.siApproved && input.leaderApproved &&
    (input.approvalMode === "leader" || input.supervisorApproved);
}
