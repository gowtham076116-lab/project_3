import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  KeyRound,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { adminFetch, buildUserAvatarPath, extractFileExtension, fmtDate, uploadAdminFile } from './adminApi';

const DEFAULT_MODULES = [
  { key: 'dashboard', label: 'Dashboard', group: 'Overview' },
  { key: 'orders', label: 'Orders', group: 'Sales' },
  { key: 'products', label: 'Products', group: 'Catalog' },
  { key: 'blend_lab', label: 'Blend Lab', group: 'Catalog' },
  { key: 'inventory', label: 'Inventory', group: 'Catalog' },
  { key: 'raw_materials', label: 'Raw Materials', group: 'Catalog' },
  { key: 'customers', label: 'Customers & B2B', group: 'Customers' },
  { key: 'sales', label: 'Sales & Payments', group: 'Sales' },
  { key: 'analytics', label: 'Analytics', group: 'Insights' },
  { key: 'reports', label: 'Reports', group: 'Insights' },
  { key: 'recipes', label: 'Recipes & Creators', group: 'Catalog' },
  { key: 'production', label: 'Production & Quality', group: 'Catalog' },
  { key: 'notifications', label: 'Notifications & Support', group: 'System' },
  { key: 'settings', label: 'Settings & Content', group: 'System' },
  { key: 'staff_management', label: 'Staff Management', group: 'System' },
];

const DEFAULT_ACTIONS = ['view', 'create', 'edit', 'delete', 'export'];

function emptyMatrix(modules = DEFAULT_MODULES) {
  const out = {};
  for (const m of modules) {
    out[m.key] = { view: false, create: false, edit: false, delete: false, export: false };
  }
  return out;
}

function mergeMatrix(base = {}, override = {}, modules = DEFAULT_MODULES) {
  const out = emptyMatrix(modules);
  for (const m of modules) {
    out[m.key] = {
      ...out[m.key],
      ...(base?.[m.key] || {}),
      ...(override?.[m.key] || {}),
    };
  }
  return out;
}

function countEnabledModules(perms = {}) {
  return Object.values(perms).filter((m) => m && Object.values(m).some(Boolean)).length;
}

function PermissionMatrixEditor({ modules, actions, value, onChange }) {
  const toggleCell = (modKey, act) => {
    const next = {
      ...value,
      [modKey]: {
        ...(value[modKey] || {}),
        [act]: !value?.[modKey]?.[act],
      },
    };
    // Auto-enable 'view' if enabling create/edit/delete/export; clear dependent actions if disabling 'view'
    if (act !== 'view' && next[modKey][act]) {
      next[modKey].view = true;
    } else if (act === 'view' && !next[modKey].view) {
      for (const a of actions) next[modKey][a] = false;
    }
    onChange(next);
  };

  const toggleRow = (modKey) => {
    const row = value[modKey] || {};
    const allOn = actions.every((a) => Boolean(row[a]));
    const nextRow = {};
    for (const a of actions) nextRow[a] = !allOn;
    onChange({ ...value, [modKey]: nextRow });
  };

  const setAllView = () => {
    const next = { ...value };
    for (const m of modules) {
      next[m.key] = { ...(next[m.key] || {}), view: true };
    }
    onChange(next);
  };

  const clearAll = () => onChange(emptyMatrix(modules));

  return (
    <div style={{ border: '1px solid var(--admin-border)', borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: '#faf7f2', borderBottom: '1px solid var(--admin-border)', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#2b1d14' }}>
          Granular Module Permissions ({modules.length} Modules × {actions.length} Actions)
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="admin-btn sm" onClick={setAllView}>All View Only</button>
          <button type="button" className="admin-btn sm" onClick={clearAll}>Clear All</button>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="admin-table" style={{ margin: 0 }}>
          <thead>
            <tr>
              <th style={{ minWidth: 180 }}>Module</th>
              {actions.map((a) => (
                <th key={a} style={{ textAlign: 'center', textTransform: 'capitalize', width: 76 }}>{a}</th>
              ))}
              <th style={{ textAlign: 'center', width: 72 }}>All</th>
            </tr>
          </thead>
          <tbody>
            {modules.map((m) => {
              const row = value?.[m.key] || {};
              const allOn = actions.every((a) => Boolean(row[a]));
              return (
                <tr key={m.key}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{m.label}</div>
                    <div style={{ fontSize: 11, color: 'var(--admin-muted)' }}>{m.group}</div>
                  </td>
                  {actions.map((a) => (
                    <td key={a} style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        aria-label={`${m.key}-${a}`}
                        checked={Boolean(row[a])}
                        onChange={() => toggleCell(m.key, a)}
                        style={{ width: 16, height: 16, accentColor: '#9e331f', cursor: 'pointer' }}
                      />
                    </td>
                  ))}
                  <td style={{ textAlign: 'center' }}>
                    <button
                      type="button"
                      className="admin-btn sm"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={() => toggleRow(m.key)}
                    >
                      {allOn ? 'None' : 'Full'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminStaffManagement({ toast, currentAdmin, onRefreshAdmin }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('directory');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');

  // Modals
  const [staffModal, setStaffModal] = useState(null); // { mode: 'create'|'edit', form }
  const [roleModal, setRoleModal] = useState(null); // { mode: 'create'|'edit', form }
  const [profileDetail, setProfileDetail] = useState(null); // loaded detail payload
  const [resetModal, setResetModal] = useState(null); // { staff, newPassword }
  const [taskForm, setTaskForm] = useState({ title: '', priority: 'Medium', dueDate: '', notes: '' });
  const [saving, setSaving] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await adminFetch('/api/admin/staff/overview');
      setData(res);
    } catch (e) {
      toast?.(e.message || 'Failed to load staff management data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const modules = data?.modules || DEFAULT_MODULES;
  const actions = data?.actions || DEFAULT_ACTIONS;
  const departments = data?.departments || ['Operations', 'Order Fulfilment', 'Inventory & Sourcing', 'Blend Lab & Production', 'Customer Care'];
  const roles = data?.roles || [];

  const filteredStaff = useMemo(() => {
    const list = (data?.staff || []).filter((s) => {
      if (deptFilter !== 'ALL' && s.department !== deptFilter) return false;
      if (statusFilter === 'ACTIVE' && !s.active) return false;
      if (statusFilter === 'INACTIVE' && s.active) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${s.name} ${s.email} ${s.employeeId} ${s.department} ${s.designation} ${s.roleName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...list];
    if (sortBy === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === 'employeeId') sorted.sort((a, b) => (a.employeeId || '').localeCompare(b.employeeId || ''));
    else if (sortBy === 'department') sorted.sort((a, b) => (a.department || '').localeCompare(b.department || ''));
    return sorted;
  }, [data, search, deptFilter, statusFilter, sortBy]);

  const openCreateStaff = () => {
    setStaffModal({
      mode: 'create',
      form: {
        name: '',
        email: '',
        password: '',
        employeeId: data?.nextEmployeeId || '',
        phone: '',
        avatar: '',
        department: departments[0] || 'Operations',
        designation: 'Executive',
        joiningDate: new Date().toISOString().slice(0, 10),
        roleId: '',
        permissions: emptyMatrix(modules),
      },
    });
  };

  const openEditStaff = (s) => {
    setStaffModal({
      mode: 'edit',
      id: s.id,
      form: {
        name: s.name || '',
        email: s.email || '',
        employeeId: s.employeeId || '',
        phone: s.phone || '',
        avatar: s.avatar || '',
        department: s.department || 'Operations',
        designation: s.designation || 'Executive',
        joiningDate: s.joiningDate || '',
        roleId: s.roleId ? String(s.roleId) : '',
        active: s.active,
        permissions: mergeMatrix({}, s.permissions || {}, modules),
      },
    });
  };

  const handleRoleSelectInStaffForm = (roleIdStr) => {
    const selectedRole = roles.find((r) => String(r.id) === String(roleIdStr));
    setStaffModal((prev) => ({
      ...prev,
      form: {
        ...prev.form,
        roleId: roleIdStr,
        permissions: selectedRole ? mergeMatrix(selectedRole.permissions, {}, modules) : prev.form.permissions,
      },
    }));
  };

  const handleAvatarUpload = async (file) => {
    if (!file) return;
    try {
      const userKey = staffModal.form.employeeId || staffModal.form.email || 'staff';
      const res = await uploadAdminFile(file, {
        bucket: 'product-images',
        folder: 'staff',
        path: buildUserAvatarPath(userKey, extractFileExtension(file, 'png')),
      });
      setStaffModal((prev) => ({ ...prev, form: { ...prev.form, avatar: res.url } }));
      toast?.('Profile image uploaded.');
    } catch (err) {
      toast?.(err.message || 'Image upload failed.');
    }
  };

  const saveStaff = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const f = staffModal.form;
      if (staffModal.mode === 'create') {
        await adminFetch('/api/admin/staff', {
          method: 'POST',
          body: {
            name: f.name,
            email: f.email,
            password: f.password,
            employeeId: f.employeeId,
            phone: f.phone,
            avatar: f.avatar,
            department: f.department,
            designation: f.designation,
            joiningDate: f.joiningDate,
            roleId: f.roleId ? Number(f.roleId) : null,
            permissions: f.permissions,
          },
        });
        toast?.('Staff account created successfully.');
      } else {
        await adminFetch(`/api/admin/staff/${staffModal.id}`, {
          method: 'PATCH',
          body: {
            name: f.name,
            email: f.email,
            employeeId: f.employeeId,
            phone: f.phone,
            avatar: f.avatar,
            department: f.department,
            designation: f.designation,
            joiningDate: f.joiningDate,
            roleId: f.roleId ? Number(f.roleId) : null,
            active: f.active,
            permissions: f.permissions,
          },
        });
        toast?.('Staff profile & permissions updated immediately.');
      }
      setStaffModal(null);
      await loadOverview();
      if (staffModal.mode === 'edit' && currentAdmin?.id && String(staffModal.id) === String(currentAdmin.id)) {
        await onRefreshAdmin?.();
      }
    } catch (err) {
      toast?.(err.message || 'Failed to save staff account.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStaffStatus = async (s) => {
    try {
      await adminFetch(`/api/admin/staff/${s.id}`, {
        method: 'PATCH',
        body: { active: !s.active },
      });
      toast?.(s.active ? `${s.name} deactivated & sessions revoked immediately.` : `${s.name} reactivated.`);
      await loadOverview();
    } catch (err) {
      toast?.(err.message || 'Could not update status.');
    }
  };

  const deleteStaff = async (s) => {
    if (!window.confirm(`Permanently delete staff account for ${s.name} (${s.employeeId || s.email})? This cannot be undone.`)) {
      return;
    }
    try {
      await adminFetch(`/api/admin/staff/${s.id}`, { method: 'DELETE' });
      toast?.(`Deleted staff account ${s.name}.`);
      await loadOverview();
    } catch (err) {
      toast?.(err.message || 'Could not delete staff account.');
    }
  };

  const submitResetPassword = async (e) => {
    e.preventDefault();
    if (!resetModal) return;
    setSaving(true);
    try {
      await adminFetch(`/api/admin/staff/${resetModal.staff.id}/reset-password`, {
        method: 'POST',
        body: { newPassword: resetModal.newPassword },
      });
      toast?.(`Password reset for ${resetModal.staff.name}. Active sessions revoked.`);
      setResetModal(null);
    } catch (err) {
      toast?.(err.message || 'Password reset failed.');
    } finally {
      setSaving(false);
    }
  };

  const openProfile = async (s) => {
    try {
      const detail = await adminFetch(`/api/admin/staff/${s.id}`);
      setProfileDetail(detail);
      setTaskForm({ title: '', priority: 'Medium', dueDate: '', notes: '' });
    } catch (err) {
      toast?.(err.message || 'Could not load staff profile.');
    }
  };

  const assignTask = async (e) => {
    e.preventDefault();
    if (!profileDetail || !taskForm.title.trim()) return;
    setSaving(true);
    try {
      await adminFetch(`/api/admin/staff/${profileDetail.profile.id}/tasks`, {
        method: 'POST',
        body: taskForm,
      });
      toast?.('Task assigned to employee.');
      const refreshed = await adminFetch(`/api/admin/staff/${profileDetail.profile.id}`);
      setProfileDetail(refreshed);
      setTaskForm({ title: '', priority: 'Medium', dueDate: '', notes: '' });
      loadOverview();
    } catch (err) {
      toast?.(err.message || 'Could not assign task.');
    } finally {
      setSaving(false);
    }
  };

  const openCreateRole = () => {
    setRoleModal({
      mode: 'create',
      form: { name: '', description: '', permissions: emptyMatrix(modules) },
    });
  };

  const openEditRole = (r) => {
    setRoleModal({
      mode: 'edit',
      id: r.id,
      form: {
        name: r.name,
        description: r.description || '',
        permissions: mergeMatrix(r.permissions, {}, modules),
      },
    });
  };

  const saveRole = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (roleModal.mode === 'create') {
        await adminFetch('/api/admin/staff/roles', {
          method: 'POST',
          body: roleModal.form,
        });
        toast?.('Custom role created.');
      } else {
        await adminFetch(`/api/admin/staff/roles/${roleModal.id}`, {
          method: 'PATCH',
          body: roleModal.form,
        });
        toast?.('Role permissions updated immediately.');
      }
      setRoleModal(null);
      await loadOverview();
    } catch (err) {
      toast?.(err.message || 'Could not save role.');
    } finally {
      setSaving(false);
    }
  };

  const deleteRole = async (r) => {
    if (!window.confirm(`Delete custom role "${r.name}"?`)) return;
    try {
      await adminFetch(`/api/admin/staff/roles/${r.id}`, { method: 'DELETE' });
      toast?.(`Deleted role "${r.name}".`);
      await loadOverview();
    } catch (err) {
      toast?.(err.message || 'Could not delete role.');
    }
  };

  if (loading && !data) {
    return <div className="admin-card" style={{ padding: 32, textAlign: 'center', color: 'var(--admin-muted)' }}>Loading Staff Management & RBAC workspace...</div>;
  }

  const stats = data?.stats || { totalStaff: 0, activeStaff: 0, inactiveStaff: 0, departmentsCount: 0, byDepartment: {} };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Header & Primary Action */}
      <div className="admin-page-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <span className="admin-eyebrow">ACCESS CONTROL & TEAM</span>
          <h1 className="admin-page-title">Staff Management & RBAC</h1>
          <p className="admin-page-sub">
            Create employee accounts, assign granular 15-module permissions, audit login history, and revoke access instantly.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="admin-btn" onClick={openCreateRole}>
            <Shield size={15} /> Create Custom Role
          </button>
          <button type="button" className="admin-btn primary" onClick={openCreateStaff}>
            <UserPlus size={15} /> Add Staff Member
          </button>
        </div>
      </div>

      {/* Staff Overview KPIs */}
      <div className="admin-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <div className="admin-kpi">
          <div className="admin-kpi-label"><Users size={14} /> Total Staff</div>
          <div className="admin-kpi-val">{stats.totalStaff}</div>
          <div className="admin-kpi-sub">+{stats.totalAdmins || 1} Super Admin</div>
        </div>
        <div className="admin-kpi">
          <div className="admin-kpi-label"><UserCheck size={14} /> Active Accounts</div>
          <div className="admin-kpi-val" style={{ color: '#1f6f4a' }}>{stats.activeStaff}</div>
          <div className="admin-kpi-sub">Verified server-side</div>
        </div>
        <div className="admin-kpi">
          <div className="admin-kpi-label"><UserX size={14} /> Inactive / Revoked</div>
          <div className="admin-kpi-val" style={{ color: stats.inactiveStaff > 0 ? '#a62b1c' : 'inherit' }}>{stats.inactiveStaff}</div>
          <div className="admin-kpi-sub">Immediate session kill</div>
        </div>
        <div className="admin-kpi">
          <div className="admin-kpi-label"><ShieldCheck size={14} /> Custom Roles</div>
          <div className="admin-kpi-val">{roles.length}</div>
          <div className="admin-kpi-sub">15 modules × 5 actions</div>
        </div>
        <div className="admin-kpi">
          <div className="admin-kpi-label"><Activity size={14} /> Departments</div>
          <div className="admin-kpi-val">{stats.departmentsCount}</div>
          <div className="admin-kpi-sub">Active operational units</div>
        </div>
      </div>

      {/* Department distribution pills */}
      {Object.keys(stats.byDepartment || {}).length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--admin-muted)', marginRight: 4 }}>Department headcount:</span>
          {Object.entries(stats.byDepartment).map(([dept, count]) => (
            <button
              key={dept}
              type="button"
              onClick={() => { setDeptFilter(deptFilter === dept ? 'ALL' : dept); setTab('directory'); }}
              className="admin-badge"
              style={{
                cursor: 'pointer',
                background: deptFilter === dept ? '#9e331f' : '#f4eee6',
                color: deptFilter === dept ? '#fff' : '#3a281c',
                border: '1px solid #e6dccf',
              }}
            >
              {dept}: {count}
            </button>
          ))}
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="admin-tabs">
        <button type="button" className={`admin-tab ${tab === 'directory' ? 'active' : ''}`} onClick={() => setTab('directory')}>
          Staff Directory ({data?.staff?.length || 0})
        </button>
        <button type="button" className={`admin-tab ${tab === 'roles' ? 'active' : ''}`} onClick={() => setTab('roles')}>
          Roles & Permission Matrix ({roles.length})
        </button>
        <button type="button" className={`admin-tab ${tab === 'activity' ? 'active' : ''}`} onClick={() => setTab('activity')}>
          Login History & Audit Trail
        </button>
      </div>

      {/* TAB 1: STAFF DIRECTORY */}
      {tab === 'directory' && (
        <div className="admin-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--admin-muted)' }} />
              <input
                className="admin-input"
                style={{ paddingLeft: 34, width: '100%' }}
                placeholder="Search by name, Employee ID, email, or designation..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select className="admin-input" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} style={{ minWidth: 160 }}>
              <option value="ALL">All Departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select className="admin-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ minWidth: 130 }}>
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
            <select className="admin-input" value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ minWidth: 140 }}>
              <option value="newest">Sort: Newest</option>
              <option value="name">Sort: Name A–Z</option>
              <option value="employeeId">Sort: Employee ID</option>
              <option value="department">Sort: Department</option>
            </select>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Employee ID</th>
                  <th>Department & Designation</th>
                  <th>Role & Access</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {s.avatar ? (
                          <img src={s.avatar} alt={s.name} style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover', border: '1px solid #e6dccf' }} />
                        ) : (
                          <div style={{ width: 36, height: 36, borderRadius: '50%', background: s.isSuperAdmin ? '#2b1d14' : '#f3e5d8', color: s.isSuperAdmin ? '#fff' : '#9e331f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13 }}>
                            {(s.name || 'S').slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div style={{ fontWeight: 600, color: '#2b1d14' }}>{s.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--admin-muted)' }}>{s.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <code style={{ fontSize: 12, background: '#faf6f0', padding: '3px 7px', borderRadius: 6, border: '1px solid #e9dfd2', whiteSpace: 'nowrap', display: 'inline-block' }}>
                        {s.employeeId || '—'}
                      </code>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{s.department}</div>
                      <div style={{ fontSize: 12, color: 'var(--admin-muted)' }}>{s.designation}</div>
                    </td>
                    <td>
                      <span className="admin-badge" style={{ background: s.isSuperAdmin ? '#2b1d14' : '#fdf1e8', color: s.isSuperAdmin ? '#fff' : '#9e331f', whiteSpace: 'nowrap' }}>
                        {s.roleName}
                      </span>
                      <div style={{ fontSize: 11.5, color: 'var(--admin-muted)', marginTop: 3 }}>
                        {s.isSuperAdmin ? 'All 15 modules (Full)' : `${countEnabledModules(s.permissions)} / ${modules.length} modules`}
                      </div>
                    </td>
                    <td>
                      <span className={`admin-badge ${s.active ? 'success' : 'danger'}`}>
                        {s.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--admin-muted)' }}>
                      {s.lastLoginAt ? fmtDate(s.lastLoginAt) : 'Never'}
                    </td>
                    <td>
                      <div style={{ display: 'inline-flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
                        <button type="button" className="admin-btn sm" title="View Employee Profile" onClick={() => openProfile(s)}>
                          <Eye size={13} /> Profile
                        </button>
                        {!s.isSuperAdmin && (
                          <>
                            <button type="button" className="admin-btn sm" title="Edit Profile & Permissions" onClick={() => openEditStaff(s)}>
                              <Edit3 size={13} /> Edit
                            </button>
                            <button type="button" className="admin-btn sm" title="Reset Password" onClick={() => setResetModal({ staff: s, newPassword: '' })}>
                              <KeyRound size={13} />
                            </button>
                            <button
                              type="button"
                              className="admin-btn sm"
                              title={s.active ? 'Deactivate Account' : 'Reactivate Account'}
                              onClick={() => toggleStaffStatus(s)}
                              style={{ color: s.active ? '#a62b1c' : '#1f6f4a' }}
                            >
                              {s.active ? <UserX size={13} /> : <UserCheck size={13} />}
                            </button>
                            {s.id !== currentAdmin?.id && (
                              <button type="button" className="admin-btn sm" title="Delete Staff" onClick={() => deleteStaff(s)} style={{ color: '#a62b1c' }}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredStaff.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--admin-muted)' }}>
                      No staff members match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ROLES & PERMISSIONS */}
      {tab === 'roles' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 16 }}>
          {roles.map((r) => {
            const enabled = modules.filter((m) => r.permissions?.[m.key]?.view);
            return (
              <div key={r.id} className="admin-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16, color: '#2b1d14' }}>{r.name}</h3>
                    <div style={{ fontSize: 12, color: 'var(--admin-muted)', marginTop: 4 }}>{r.description || 'Custom staff role'}</div>
                  </div>
                  <span className="admin-badge">{r.staffCount} staff</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {enabled.slice(0, 8).map((m) => (
                    <span key={m.key} style={{ fontSize: 11, background: '#faf5ee', border: '1px solid #eadfd1', color: '#4a3222', padding: '2px 8px', borderRadius: 999 }}>
                      {m.label}
                    </span>
                  ))}
                  {enabled.length > 8 && (
                    <span style={{ fontSize: 11, color: 'var(--admin-muted)', padding: '2px 6px' }}>+{enabled.length - 8} more</span>
                  )}
                  {enabled.length === 0 && <span style={{ fontSize: 12, color: 'var(--admin-muted)' }}>No module access configured</span>}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 6 }}>
                  <button type="button" className="admin-btn sm" onClick={() => openEditRole(r)}>
                    <Edit3 size={13} /> Edit Permissions
                  </button>
                  <button type="button" className="admin-btn sm" style={{ color: '#a62b1c' }} onClick={() => deleteRole(r)}>
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: LOGIN HISTORY & AUDIT TRAIL */}
      {tab === 'activity' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 18 }}>
          <div className="admin-card" style={{ padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Recent Staff Login History</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Status</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.recentLogins || []).map((h) => (
                    <tr key={h.id}>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{h.staff_name || h.email}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--admin-muted)' }}>{h.employee_id || h.email}</div>
                      </td>
                      <td>
                        <span className={`admin-badge ${h.status === 'success' ? 'success' : 'danger'}`}>
                          {h.status}
                        </span>
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--admin-muted)' }}>{fmtDate(h.created_at)}</td>
                    </tr>
                  ))}
                  {(data?.recentLogins || []).length === 0 && (
                    <tr><td colSpan={3} style={{ textAlign: 'center', padding: 20, color: 'var(--admin-muted)' }}>No login records yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="admin-card" style={{ padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Staff & Admin Audit Activity</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.recentActivity || []).map((a) => (
                    <tr key={a.id}>
                      <td style={{ fontSize: 12.5, fontWeight: 500 }}>{a.admin_email}</td>
                      <td>
                        <code style={{ fontSize: 11.5, background: '#faf6f0', padding: '2px 6px', borderRadius: 4 }}>{a.action}</code>
                        <div style={{ fontSize: 11, color: 'var(--admin-muted)' }}>{a.entity_type} #{a.entity_id}</div>
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--admin-muted)' }}>{fmtDate(a.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT STAFF */}
      {staffModal && (
        <div className="admin-modal-backdrop" onClick={() => setStaffModal(null)}>
          <div className="admin-modal" style={{ maxWidth: 820, maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>
                {staffModal.mode === 'create' ? 'Add New Staff Account' : `Edit Staff — ${staffModal.form.name}`}
              </h2>
              <button type="button" className="admin-icon-btn" onClick={() => setStaffModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={saveStaff} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                <div className="admin-field">
                  <label>Full Name *</label>
                  <input
                    required
                    value={staffModal.form.name}
                    onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, name: e.target.value } }))}
                    placeholder="e.g. Aarav Sharma"
                  />
                </div>
                <div className="admin-field">
                  <label>Employee ID</label>
                  <input
                    value={staffModal.form.employeeId}
                    onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, employeeId: e.target.value } }))}
                    placeholder="EMP-2026-001"
                  />
                </div>
                <div className="admin-field">
                  <label>Email Address *</label>
                  <input
                    type="email"
                    required
                    value={staffModal.form.email}
                    onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, email: e.target.value } }))}
                    placeholder="aarav@blendsy.in"
                  />
                </div>
                {staffModal.mode === 'create' && (
                  <div className="admin-field">
                    <label>Initial Password (8+ chars) *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={staffModal.form.password}
                      onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, password: e.target.value } }))}
                      placeholder="Secure password"
                    />
                  </div>
                )}
                <div className="admin-field">
                  <label>Phone</label>
                  <input
                    value={staffModal.form.phone}
                    onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, phone: e.target.value } }))}
                    placeholder="+91 98765 43210"
                  />
                </div>
                <div className="admin-field">
                  <label>Department</label>
                  <select
                    value={staffModal.form.department}
                    onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, department: e.target.value } }))}
                  >
                    {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="admin-field">
                  <label>Designation</label>
                  <input
                    value={staffModal.form.designation}
                    onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, designation: e.target.value } }))}
                    placeholder="e.g. Fulfilment Lead"
                  />
                </div>
                <div className="admin-field">
                  <label>Joining Date</label>
                  <input
                    type="date"
                    value={staffModal.form.joiningDate}
                    onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, joiningDate: e.target.value } }))}
                  />
                </div>
                <div className="admin-field">
                  <label>Assigned Role Template</label>
                  <select
                    value={staffModal.form.roleId}
                    onChange={(e) => handleRoleSelectInStaffForm(e.target.value)}
                  >
                    <option value="">Custom Permissions Only</option>
                    {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
                <div className="admin-field">
                  <label>Profile Image</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      value={staffModal.form.avatar}
                      onChange={(e) => setStaffModal((p) => ({ ...p, form: { ...p.form, avatar: e.target.value } }))}
                      placeholder="/uploads/... or URL"
                      style={{ flex: 1 }}
                    />
                    <label className="admin-btn sm" style={{ cursor: 'pointer', margin: 0 }}>
                      <Upload size={13} />
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleAvatarUpload(e.target.files?.[0])} />
                    </label>
                  </div>
                </div>
              </div>

              <PermissionMatrixEditor
                modules={modules}
                actions={actions}
                value={staffModal.form.permissions}
                onChange={(perms) => setStaffModal((p) => ({ ...p, form: { ...p.form, permissions: perms } }))}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6 }}>
                <button type="button" className="admin-btn" onClick={() => setStaffModal(null)}>Cancel</button>
                <button type="submit" className="admin-btn primary" disabled={saving}>
                  {saving ? 'Saving...' : staffModal.mode === 'create' ? 'Create Staff Account' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT ROLE */}
      {roleModal && (
        <div className="admin-modal-backdrop" onClick={() => setRoleModal(null)}>
          <div className="admin-modal" style={{ maxWidth: 800, maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>{roleModal.mode === 'create' ? 'Create Custom Role' : `Edit Role — ${roleModal.form.name}`}</h2>
              <button type="button" className="admin-icon-btn" onClick={() => setRoleModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={saveRole} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
                <div className="admin-field">
                  <label>Role Name *</label>
                  <input
                    required
                    value={roleModal.form.name}
                    onChange={(e) => setRoleModal((p) => ({ ...p, form: { ...p.form, name: e.target.value } }))}
                    placeholder="e.g. Warehouse Supervisor"
                  />
                </div>
                <div className="admin-field">
                  <label>Description</label>
                  <input
                    value={roleModal.form.description}
                    onChange={(e) => setRoleModal((p) => ({ ...p, form: { ...p.form, description: e.target.value } }))}
                    placeholder="Brief scope of responsibilities"
                  />
                </div>
              </div>
              <PermissionMatrixEditor
                modules={modules}
                actions={actions}
                value={roleModal.form.permissions}
                onChange={(perms) => setRoleModal((p) => ({ ...p, form: { ...p.form, permissions: perms } }))}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="admin-btn" onClick={() => setRoleModal(null)}>Cancel</button>
                <button type="submit" className="admin-btn primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EMPLOYEE DETAIL PROFILE */}
      {profileDetail && (
        <div className="admin-modal-backdrop" onClick={() => setProfileDetail(null)}>
          <div className="admin-modal" style={{ maxWidth: 780, maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                {profileDetail.profile.avatar ? (
                  <img src={profileDetail.profile.avatar} alt={profileDetail.profile.name} style={{ width: 54, height: 54, borderRadius: '50%', objectFit: 'cover' }} />
                ) : (
                  <div style={{ width: 54, height: 54, borderRadius: '50%', background: '#f3e5d8', color: '#9e331f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 18 }}>
                    {(profileDetail.profile.name || 'S').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 style={{ margin: 0, fontSize: 20 }}>{profileDetail.profile.name}</h2>
                  <div style={{ fontSize: 13, color: 'var(--admin-muted)' }}>
                    {profileDetail.profile.designation} · {profileDetail.profile.department} · <code>{profileDetail.profile.employeeId || 'ADMIN'}</code>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--admin-muted)', marginTop: 2 }}>
                    {profileDetail.profile.email} {profileDetail.profile.phone ? `· ${profileDetail.profile.phone}` : ''} {profileDetail.profile.joiningDate ? `· Joined ${profileDetail.profile.joiningDate}` : ''}
                  </div>
                </div>
              </div>
              <button type="button" className="admin-icon-btn" onClick={() => setProfileDetail(null)}><X size={18} /></button>
            </div>

            {/* Assigned Tasks + Quick Assign */}
            <div className="admin-card" style={{ padding: 14, marginBottom: 14, background: '#fcfaf7' }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ClipboardList size={15} /> Assigned Tasks ({profileDetail.tasks.length})
              </h4>
              <form onSubmit={assignTask} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <input
                  className="admin-input"
                  style={{ flex: '1 1 200px' }}
                  placeholder="New task title (e.g. Verify Malabar Pepper batch COA)..."
                  value={taskForm.title}
                  onChange={(e) => setTaskForm((t) => ({ ...t, title: e.target.value }))}
                  required
                />
                <select className="admin-input" value={taskForm.priority} onChange={(e) => setTaskForm((t) => ({ ...t, priority: e.target.value }))}>
                  <option value="High">High Priority</option>
                  <option value="Medium">Medium Priority</option>
                  <option value="Low">Low Priority</option>
                </select>
                <input
                  type="date"
                  className="admin-input"
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm((t) => ({ ...t, dueDate: e.target.value }))}
                />
                <button type="submit" className="admin-btn primary sm" disabled={saving}>
                  <Plus size={13} /> Assign Task
                </button>
              </form>
              {profileDetail.tasks.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--admin-muted)' }}>No tasks assigned yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {profileDetail.tasks.map((t) => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: '#fff', border: '1px solid #ece3d6', borderRadius: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{t.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--admin-muted)' }}>Priority: {t.priority} {t.due_date ? `· Due ${t.due_date}` : ''}</div>
                      </div>
                      <span className={`admin-badge ${t.status === 'Completed' ? 'success' : t.status === 'In Progress' ? 'warning' : ''}`}>{t.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Login History & Recent Activity */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
              <div className="admin-card" style={{ padding: 14 }}>
                <h4 style={{ margin: '0 0 8px', fontSize: 14 }}>Login History</h4>
                {profileDetail.loginHistory.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--admin-muted)' }}>No logins recorded.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {profileDetail.loginHistory.slice(0, 6).map((h) => (
                      <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, borderBottom: '1px solid #f2ebe1', paddingBottom: 5 }}>
                        <span className={`admin-badge ${h.status === 'success' ? 'success' : 'danger'}`}>{h.status}</span>
                        <span style={{ color: 'var(--admin-muted)' }}>{fmtDate(h.created_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="admin-card" style={{ padding: 14 }}>
                <h4 style={{ margin: '0 0 8px', fontSize: 14 }}>Recent Activity</h4>
                {profileDetail.activity.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--admin-muted)' }}>No activity recorded yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {profileDetail.activity.slice(0, 6).map((a) => (
                      <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, borderBottom: '1px solid #f2ebe1', paddingBottom: 5 }}>
                        <code>{a.action}</code>
                        <span style={{ color: 'var(--admin-muted)' }}>{fmtDate(a.created_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD */}
      {resetModal && (
        <div className="admin-modal-backdrop" onClick={() => setResetModal(null)}>
          <div className="admin-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px' }}>Reset Password — {resetModal.staff.name}</h3>
            <p style={{ fontSize: 12.5, color: 'var(--admin-muted)', marginTop: 0 }}>
              Setting a new password immediately revokes all active sessions for {resetModal.staff.employeeId || resetModal.staff.email}.
            </p>
            <form onSubmit={submitResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="admin-field">
                <label>New Password (8+ characters)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetModal.newPassword}
                  onChange={(e) => setResetModal((p) => ({ ...p, newPassword: e.target.value }))}
                  placeholder="Enter new secure password"
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="admin-btn" onClick={() => setResetModal(null)}>Cancel</button>
                <button type="submit" className="admin-btn primary" disabled={saving}>
                  <CheckCircle2 size={14} /> {saving ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
