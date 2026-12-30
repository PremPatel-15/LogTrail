import { useEffect, useState, type FormEvent } from "react";

type UserRow = { id: string; email: string | null; display_name: string | null; status: string; roles: string[] };
type RoleRow = { id: string; permissions: string[] };
type Data = { users: UserRow[]; roles: RoleRow[]; permissions: string[] };

export default function AccessControl({ call, safe, say, busy }: any) {
    const [data, setData] = useState<Data>({ users: [], roles: [], permissions: [] });
    const [selectedRole, setSelectedRole] = useState("entry");
    const [newRole, setNewRole] = useState("");
    const [email, setEmail] = useState("");
    const [draft, setDraft] = useState<Record<string, string[]>>({});
    const [roleDraft, setRoleDraft] = useState<string[]>([]);
    const [tab, setTab] = useState<"users" | "roles">("users");

    const load = async () => {
        const [users, roleData] = await Promise.all([call("/api/admin/users"), call("/api/admin/roles")]);
        setData({ users, roles: roleData.roles, permissions: roleData.permissions });
        setDraft(Object.fromEntries(users.map((u: UserRow) => [u.id, u.roles])));
        setRoleDraft(roleData.roles.find((r: RoleRow) => r.id === selectedRole)?.permissions ?? []);
    };
    useEffect(() => { void safe(load); }, []);
    useEffect(() => { setRoleDraft(data.roles.find(r => r.id === selectedRole)?.permissions ?? []); }, [selectedRole, data.roles]);

    const saveUser = (user: UserRow) => safe(async () => {
        await call(`/api/admin/users/${user.id}/roles`, { roleIds: draft[user.id] ?? [] }, "PUT");
        await load(); say("User roles updated.");
    });
    const toggle = (items: string[], value: string) => items.includes(value) ? items.filter(x => x !== value) : [...items, value];

    return <section className="panel access-panel">
        <div className="access-tabs">
            <button type="button" className={tab === "users" ? "" : "plain"} onClick={() => setTab("users")}>Users & role assignment</button>
            <button type="button" className={tab === "roles" ? "" : "plain"} onClick={() => setTab("roles")}>Roles & permissions</button>
        </div>
        {tab === "users" ? <>
            <h2>Invite a user</h2>
            <p className="muted">Invite a person by email, then assign one or more roles. Assigning the Admin role grants full administrative access.</p>
            <form className="grid access-invite" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void safe(async () => { await call("/api/admin/invitations", { email, roleIds: [selectedRole] }); setEmail(""); await load(); say("Invitation sent."); }); }}>
                <label>Email address<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="person@company.com" /></label>
                <label>Initial role<select value={selectedRole} onChange={e => setSelectedRole(e.target.value)}>{data.roles.map(r => <option key={r.id} value={r.id}>{r.id}</option>)}</select></label>
                <button disabled={busy}>Send invitation</button>
            </form>
            <h2>People and assigned roles</h2>
            <div className="scroll"><table className="cards"><thead><tr><th>User</th><th>Account</th><th>Roles</th><th>Access</th><th>Action</th></tr></thead><tbody>
                {data.users.map(user => <tr key={user.id}>
                    <td data-label="User">{user.display_name || user.email || user.id}<small className="access-email">{user.email}</small></td>
                    <td data-label="Account"><span className={user.status === "active" ? "badge" : "badge off"}>{user.status}</span></td>
                    <td data-label="Roles"><div className="access-checks">{data.roles.map(role => <label key={role.id}><input type="checkbox" checked={(draft[user.id] ?? user.roles).includes(role.id)} onChange={() => setDraft(old => ({ ...old, [user.id]: toggle(old[user.id] ?? user.roles, role.id) }))} />{role.id}</label>)}</div></td>
                    <td data-label="Action"><button type="button" className="plain" disabled={busy} onClick={() => saveUser(user)}>Save roles</button></td>
                </tr>)}
            </tbody></table></div>
            {!data.users.length && <p className="muted">No user profiles found.</p>}
        </> : <>
            <h2>Role permission matrix</h2>
            <p className="muted">Select a role to view its permissions. Changes affect every user assigned to that role. The built-in Admin role is protected and always retains full permissions.</p>
            <label>Role<select value={selectedRole} onChange={e => setSelectedRole(e.target.value)}>{data.roles.map(r => <option key={r.id} value={r.id}>{r.id}</option>)}</select></label>
            <div className="access-permissions">{data.permissions.map(permission => <label key={permission}><input type="checkbox" checked={roleDraft.includes(permission)} disabled={selectedRole === "admin"} onChange={() => setRoleDraft(old => toggle(old, permission))} />{permission}</label>)}</div>
            {selectedRole !== "admin" && <button disabled={busy} onClick={() => safe(async () => { await call(`/api/admin/roles/${selectedRole}/permissions`, { permissionKeys: roleDraft }, "PUT"); await load(); say("Role permissions updated."); })}>Save permissions</button>}
            <h2>Create a custom role</h2>
            <form className="grid" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void safe(async () => { await call("/api/admin/roles", { id: newRole.trim().toLowerCase().replace(/\s+/g, "-"), permissionKeys: [] }); setNewRole(""); await load(); say("Role created. Assign its permissions above."); }); }}>
                <label>Role ID<input required pattern="[a-z][a-z0-9_-]{1,39}" value={newRole} onChange={e => setNewRole(e.target.value)} placeholder="e.g. supervisor" /></label>
                <button disabled={busy}>Create role</button>
            </form>
        </>}
    </section>;
}
