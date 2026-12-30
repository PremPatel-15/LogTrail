import { useEffect, useState, type FormEvent } from "react";
import AppSelect from "../../../components/AppSelect";

type UserRow = {
    id: string;
    email: string | null;
    display_name: string | null;
    status: "active" | "inactive";
    roles: string[];
};

type RoleRow = { id: string; permissions: string[] };
type AccessData = { users: UserRow[]; roles: RoleRow[]; permissions: string[] };

type Props = {
    call: (path: string, body?: object, method?: string) => Promise<any>;
    safe: (work: () => Promise<unknown>) => Promise<void>;
    say: (message: string) => void;
    busy: boolean;
};

const toggleValue = (values: string[], value: string) =>
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

export default function AccessControl({ call, safe, say, busy }: Props) {
    const [data, setData] = useState<AccessData>({ users: [], roles: [], permissions: [] });
    const [selectedRole, setSelectedRole] = useState("entry");
    const [newRole, setNewRole] = useState("");
    const [email, setEmail] = useState("");
    const [draftRoles, setDraftRoles] = useState<Record<string, string[]>>({});
    const [roleDraft, setRoleDraft] = useState<string[]>([]);
    const [tab, setTab] = useState<"users" | "roles">("users");

    const load = async () => {
        const [users, roleData] = await Promise.all([
            call("/api/admin/users"),
            call("/api/admin/roles"),
        ]);
        const roles: RoleRow[] = roleData.roles ?? [];
        setData({ users, roles, permissions: roleData.permissions ?? [] });
        setDraftRoles(Object.fromEntries(users.map((user: UserRow) => [user.id, user.roles])));
        if (!roles.some((role) => role.id === selectedRole) && roles.length) {
            setSelectedRole(roles[0].id);
        }
        setRoleDraft(roles.find((role) => role.id === selectedRole)?.permissions ?? []);
    };

    useEffect(() => {
        void safe(load);
    }, []);

    useEffect(() => {
        setRoleDraft(data.roles.find((role) => role.id === selectedRole)?.permissions ?? []);
    }, [selectedRole, data.roles]);

    const saveUserRoles = (user: UserRow) => safe(async () => {
        await call(`/api/admin/users/${user.id}/roles`, {
            roleIds: draftRoles[user.id] ?? user.roles,
        }, "PUT");
        await load();
        say(`Roles updated for ${user.email ?? user.display_name ?? "user"}.`);
    });

    const setUserStatus = (user: UserRow) => safe(async () => {
        const nextStatus = user.status === "active" ? "inactive" : "active";
        await call(`/api/admin/users/${user.id}/status`, { status: nextStatus }, "PATCH");
        await load();
        say(`Account ${nextStatus === "active" ? "activated" : "deactivated"}.`);
    });

    const invite = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        safe(async () => {
            await call("/api/admin/invitations", { email: email.trim(), roleIds: [selectedRole] });
            setEmail("");
            await load();
            say("Invitation sent. The user will receive an email to complete sign-up.");
        });
    };

    const savePermissions = () => safe(async () => {
        await call(`/api/admin/roles/${selectedRole}/permissions`, {
            permissionKeys: roleDraft,
        }, "PUT");
        await load();
        say("Role permissions updated.");
    });

    const createRole = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const id = newRole.trim().toLowerCase().replace(/\s+/g, "-");
        safe(async () => {
            await call("/api/admin/roles", { id, permissionKeys: [] });
            setNewRole("");
            await load();
            setSelectedRole(id);
            setTab("roles");
            say("Custom role created. Assign its permissions below.");
        });
    };

    return (
        <section className="panel access-panel">
            <header className="access-heading">
                <div>
                    <h2>Access control</h2>
                    <p className="muted">Manage accounts, assign roles and control what each role can do.</p>
                </div>
                <div className="access-tabs" role="tablist" aria-label="Access control sections">
                    <button type="button" role="tab" aria-selected={tab === "users"} className={tab === "users" ? "" : "plain"} onClick={() => setTab("users")}>Users</button>
                    <button type="button" role="tab" aria-selected={tab === "roles"} className={tab === "roles" ? "" : "plain"} onClick={() => setTab("roles")}>Roles & permissions</button>
                </div>
            </header>

            {tab === "users" ? (
                <>
                    <div className="access-section-heading">
                        <h3>Invite a user</h3>
                        <p className="muted">Choose an initial role. You can assign more roles after the person accepts the invitation.</p>
                    </div>
                    <form className="grid access-invite" onSubmit={invite}>
                        <label>
                            Email address
                            <input type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="person@company.com" />
                        </label>
                        <label>
                            Initial role
                            <AppSelect
                                value={selectedRole}
                                onChange={setSelectedRole}
                                ariaLabel="Initial role"
                                options={data.roles.map((role) => ({ value: role.id, label: role.id }))}
                            />
                        </label>
                        <button type="submit" disabled={busy || !data.roles.length}>Send invitation</button>
                    </form>

                    <div className="access-section-heading">
                        <h3>Users and role assignment</h3>
                        <p className="muted">A user can have multiple roles. Their effective permissions are combined from all assigned roles.</p>
                    </div>
                    <div className="scroll">
                        <table className="cards access-users-table">
                            <thead><tr><th>User</th><th>Account status</th><th>Assigned roles</th><th>Actions</th></tr></thead>
                            <tbody>
                                {data.users.map((user) => (
                                    <tr key={user.id}>
                                        <td data-label="User">
                                            {user.display_name || user.email || user.id}
                                            <small className="access-email">{user.email}</small>
                                        </td>
                                        <td data-label="Account status">
                                            <span className={user.status === "active" ? "badge" : "badge off"}>{user.status}</span>
                                        </td>
                                        <td data-label="Assigned roles">
                                            <div className="access-checks">
                                                {data.roles.map((role) => (
                                                    <label key={role.id}>
                                                        <input
                                                            type="checkbox"
                                                            checked={(draftRoles[user.id] ?? user.roles).includes(role.id)}
                                                            onChange={() => setDraftRoles((current) => ({
                                                                ...current,
                                                                [user.id]: toggleValue(current[user.id] ?? user.roles, role.id),
                                                            }))}
                                                        />
                                                        {role.id}
                                                    </label>
                                                ))}
                                            </div>
                                        </td>
                                        <td data-label="Actions">
                                            <div className="access-actions">
                                                <button type="button" className="plain" disabled={busy} onClick={() => saveUserRoles(user)}>Save roles</button>
                                                <button type="button" className="plain" disabled={busy} onClick={() => setUserStatus(user)}>
                                                    {user.status === "active" ? "Deactivate" : "Activate"}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {!data.users.length && <p className="muted">No user profiles found.</p>}
                    <p className="access-note">The API prevents removing or deactivating the last active administrator. A denied change leaves the account unchanged.</p>
                </>
            ) : (
                <>
                    <div className="access-section-heading">
                        <h3>Role permission matrix</h3>
                        <p className="muted">Changes apply to every user assigned to the selected role. The built-in Admin role cannot be edited.</p>
                    </div>
                    <label className="access-role-select">
                        Role
                        <AppSelect
                            value={selectedRole}
                            onChange={setSelectedRole}
                            ariaLabel="Role"
                            options={data.roles.map((role) => ({ value: role.id, label: role.id }))}
                        />
                    </label>
                    <div className="access-permissions">
                        {data.permissions.map((permission) => (
                            <label key={permission}>
                                <input
                                    type="checkbox"
                                    checked={roleDraft.includes(permission)}
                                    disabled={selectedRole === "admin"}
                                    onChange={() => setRoleDraft((current) => toggleValue(current, permission))}
                                />
                                <span>{permission}</span>
                            </label>
                        ))}
                    </div>
                    {selectedRole === "admin" ? (
                        <p className="access-note">Admin permissions are protected and cannot be reduced from this screen.</p>
                    ) : (
                        <button type="button" disabled={busy || !selectedRole} onClick={savePermissions}>Save permissions</button>
                    )}

                    <div className="access-section-heading">
                        <h3>Create a custom role</h3>
                        <p className="muted">For example, create a Supervisor role and grant only the permissions it needs.</p>
                    </div>
                    <form className="grid access-create-role" onSubmit={createRole}>
                        <label>
                            Role ID
                            <input required minLength={2} maxLength={40} pattern="[a-z][a-z0-9_-]{1,39}" value={newRole} onChange={(event) => setNewRole(event.target.value)} placeholder="e.g. supervisor" />
                        </label>
                        <button type="submit" disabled={busy}>Create role</button>
                    </form>
                </>
            )}
        </section>
    );
}
