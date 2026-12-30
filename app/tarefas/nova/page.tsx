import { randomUUID } from "node:crypto";
import { requireHubOwner } from "../../../lib/hub/tasks";
import { Workspace } from "../../components/workspace";
import { TaskForm } from "../task-forms";

export const dynamic = "force-dynamic";

export default async function NewTask() {
  const { supabase, membership } = await requireHubOwner();
  const { data: assignees, error } = await supabase.rpc("hub_active_assignees", { p_org: membership.organization_id });

  return (
    <Workspace page="dashboard" name={membership.display_name} owner>
      <header className="workspace-hero"><div><h1>Nova tarefa</h1><p>Defina o trabalho, o responsável e o prazo.</p></div></header>
      <div className="demand-panel task-content">
        {error ? <p role="alert" className="notice">Não foi possível carregar a equipe. Tente novamente.</p> :
          <TaskForm id={randomUUID()} version={null} initial={{ title: "", brief: "", assignee: "", due: "" }}
            assignees={assignees ?? []} />}
      </div>
    </Workspace>
  );
}
