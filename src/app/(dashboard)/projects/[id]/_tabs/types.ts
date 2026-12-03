import type { AuthContext } from "@/lib/auth";
import type { getProject } from "@/lib/dal/projects";

export type ProjectDetail = Awaited<ReturnType<typeof getProject>>;

export interface TabProps {
  ctx: AuthContext;
  project: ProjectDetail;
}
