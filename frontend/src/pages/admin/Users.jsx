/**
 * User administration (Module 1) - administrators only.
 */
import { useEffect, useState } from 'react';
import { adminApi } from '../../api/endpoints';
import { useAuth } from '../../context/AuthContext';
import { Alert, Button, EmptyState, PageHeader, Pagination, Select, Spinner, StatusPill, TextInput } from '../../components/ui';
import { formatDate, timeAgo } from '../../lib/format';

export default function Users() {
  const { user: me } = useAuth();
  const [filters, setFilters] = useState({ search: '', role: '', status: '', page: 1 });
  const [data, setData] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    adminApi
      .users({ ...filters, pageSize: 20 })
      .then((r) => !cancelled && setData(r.data))
      .catch((e) => !cancelled && setError(e.message));
    adminApi.userStats().then((r) => !cancelled && setStats(r.data.usersByRole)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [filters, reload]);

  async function act(user, action) {
    setBusyId(user.id);
    setNotice(null);
    try {
      const res = await action();
      setNotice({ tone: 'success', text: `${user.fullName}: ${res.message}` });
      setReload((r) => r + 1);
    } catch (e) {
      setNotice({ tone: 'error', text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Users"
        description="Change roles or suspend accounts. Changes log the user out immediately, so the new permissions apply on their next login."
      />

      {stats && (
        <p className="mb-6 text-sm text-ink-soft">
          {stats.customer} customers, {stats.seller} sellers and {stats.admin} administrators.
        </p>
      )}

      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="u-search" className="sr-only">Search by name or email</label>
        <TextInput id="u-search" placeholder="Search by name or email" className="h-9 w-64" value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })} />
        <label htmlFor="u-role" className="sr-only">Role</label>
        <Select id="u-role" className="h-9 w-auto" value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value, page: 1 })}>
          <option value="">All roles</option>
          <option value="customer">Customers</option>
          <option value="seller">Sellers</option>
          <option value="admin">Administrators</option>
        </Select>
        <label htmlFor="u-status" className="sr-only">Status</label>
        <Select id="u-status" className="h-9 w-auto" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </Select>
      </form>

      {notice && <Alert tone={notice.tone} className="mb-4">{notice.text}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {!data && !error && <div className="flex justify-center py-12 text-muted"><Spinner /></div>}
      {data && data.users.length === 0 && <EmptyState title="No users match these filters" />}

      {data && data.users.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[50rem] text-left text-sm">
              <caption className="sr-only">Registered users</caption>
              <thead className="border-b border-line text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">User</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Role</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Last login</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Joined</th>
                  <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.users.map((u) => {
                  const self = u.id === me.id;
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{u.fullName}{self && <span className="font-normal text-muted"> (you)</span>}</p>
                        <p className="text-xs text-muted">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <label className="sr-only" htmlFor={`role-${u.id}`}>Role for {u.fullName}</label>
                        <Select
                          id={`role-${u.id}`}
                          className="h-8 w-36 text-sm"
                          value={u.role}
                          disabled={self || busyId === u.id}
                          onChange={(e) => act(u, () => adminApi.setRole(u.id, e.target.value))}
                        >
                          <option value="customer">Customer</option>
                          <option value="seller">Seller</option>
                          <option value="admin">Administrator</option>
                        </Select>
                      </td>
                      <td className="px-4 py-3"><StatusPill status={u.accountStatus} /></td>
                      <td className="px-4 py-3 text-ink-soft">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'Never'}</td>
                      <td className="px-4 py-3 text-ink-soft">{formatDate(u.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        {!self && (
                          <Button
                            size="sm"
                            variant={u.accountStatus === 'active' ? 'danger' : 'secondary'}
                            loading={busyId === u.id}
                            onClick={() => act(u, () => adminApi.setStatus(u.id, u.accountStatus === 'active' ? 'suspended' : 'active'))}
                          >
                            {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Pagination page={data.pagination.page} totalPages={data.pagination.totalPages} onChange={(page) => setFilters({ ...filters, page })} />
          </div>
        </>
      )}
    </div>
  );
}
