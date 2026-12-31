import Image from "next/image";
import Link from "next/link";
import type { Department, DirectoryMember } from "../../lib/hub/reports";
import { requireHubOwner } from "../../lib/hub/tasks";
import { Workspace } from "../components/workspace";
import { DepartmentForm, MemberSectorForm } from "./forms";

export const dynamic = "force-dynamic";

export default async function Team({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ supabase, membership }, { status }] = await Promise.all([requireHubOwner(), searchParams]);
  const [people, departments] = await Promise.all([
    supabase.rpc("hub_team_sectors", { p_org: membership.organization_id, p_avatars: true }),
    supabase.from("hub_departments").select("id,name,description").eq("organization_id", membership.organization_id)
      .order("name").returns<Department[]>(),
  ]);
  const directory = (people.data ?? []) as DirectoryMember[];
  const active = directory.filter((person) => person.is_active);
  const sectors = departments.data ?? [];
  const sectorOptions = sectors.map(({ id, name }) => ({ id, name }));
  return <Workspace page="team" name={membership.display_name} owner>
    <header className="workspace-hero">
      <div><h1>Equipe e setores</h1><p>Organize a equipe e acompanhe a distribuição por setor.</p></div>
      <Link href="/relatorios" className="primary-link">Relatórios</Link>
    </header>
    {status === "setor" && <p className="notice" role="status">Setor salvo.</p>}
    {status === "integrante" && <p className="notice" role="status">Setores atualizados.</p>}
    <dl className="metrics team-totals">
      <div className="metric"><dt>Integrantes ativos</dt><dd>{people.error ? "—" : active.length}</dd></div>
      <div className="metric"><dt>Colaboradores</dt><dd>{people.error ? "—" : active.filter((person) => person.role === "collaborator").length}</dd></div>
      <div className="metric"><dt>Setores</dt><dd>{departments.error ? "—" : sectors.length}</dd></div>
    </dl>
    <section className="demand-panel task-content marketing-clients">
      <h2>Setores</h2>
      {departments.error ? <p role="alert">Não foi possível carregar os setores.</p> : <>
        <details><summary>Novo setor</summary><DepartmentForm /></details>
        {sectors.map((department) => <details key={department.id}>
          <summary>{department.name} · {active.filter((person) => person.sectors.some((sector) => sector.id === department.id)).length} ativos</summary>
          <DepartmentForm key={`${department.id}:${department.name}:${department.description}`} department={department} />
        </details>)}
      </>}
    </section>
    <section className="demand-panel" aria-labelledby="team-list">
      <div className="demand-panel-header"><h2 id="team-list">Integrantes</h2></div>
      {people.error ? <p className="task" role="alert">Não foi possível carregar a equipe.</p> : !directory.length ?
        <p className="task">Nenhum integrante encontrado.</p> :
        <ul className="tasks">{directory.map((person) => <li className="task" key={person.user_id}>
          <div className="team-identity">
            {person.avatar ? <Image width={44} height={44} src={person.avatar} alt="" unoptimized /> :
              <span className="account-avatar" aria-hidden="true">{person.display_name.trim().charAt(0).toLocaleUpperCase("pt-BR")}</span>}
            <div><strong>{person.display_name}</strong><p>
            {person.role === "owner" ? "Gestão" : "Colaboração"} · {person.is_active ? "Ativo" : "Inativo"} · {(person.sectors.map((sector) => sector.name).join(", ") || "Sem setor")}
          </p></div></div>
          {person.is_active && !departments.error && sectors.length > 0 && <MemberSectorForm key={`${person.user_id}:${person.sectors.map(({ id }) => id).join(",")}`} person={{ user_id: person.user_id, display_name: person.display_name, sectors: person.sectors }} departments={sectorOptions} />}
        </li>)}</ul>}
    </section>
  </Workspace>;
}
