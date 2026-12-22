// === STATE ===
let currentPage = 1;

// === UTILS ===
async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...opts.headers },
    credentials: 'include',
    ...opts
  });
  return res.json();
}

function toast(msg, error = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show' + (error ? ' error' : '');
  setTimeout(() => el.className = 'toast', 3000);
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString();
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function copyText(text) {
  navigator.clipboard.writeText(text);
  toast('Copied to clipboard');
}

// === AUTH ===
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('loginUser').value;
  const password = document.getElementById('loginPass').value;
  const err = document.getElementById('loginError');

  const data = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });

  if (data.success) {
    showDashboard(username);
  } else {
    err.textContent = data.error || 'Login failed';
  }
});

async function checkAuth() {
  const data = await api('/api/auth/check');
  if (data.authenticated) {
    showDashboard(data.username);
  }
}

function showDashboard(username) {
  document.getElementById('loginWrap').classList.add('hidden');
  document.getElementById('dashboard').classList.add('active');
  document.getElementById('adminName').textContent = username;
  loadStats();
  loadKeys();
  loadVersions();
}

async function logout() {
  await api('/api/auth/logout', { method: 'POST' });
  location.reload();
}

// === TABS ===
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');

    if (btn.dataset.tab === 'logs') loadLogs();
    if (btn.dataset.tab === 'lua') loadVersions();
  });
});

// === STATS ===
async function loadStats() {
  const data = await api('/api/keys/stats');
  const grid = document.getElementById('statsGrid');
  grid.innerHTML = [
    { num: data.total, label: 'Total Keys' },
    { num: data.active, label: 'Active' },
    { num: data.unused, label: 'Unused' },
    { num: data.revoked, label: 'Revoked' },
    { num: data.expired, label: 'Expired' },
    { num: data.lifetime, label: 'Lifetime' },
    { num: data.daily, label: 'Daily' },
    { num: data.monthly, label: 'Monthly' },
    { num: data.todayLogs, label: 'Today Logs' }
  ].map(s => `<div class="stat-card"><div class="num">${s.num}</div><div class="label">${s.label}</div></div>`).join('');
}

// === KEYS ===
async function loadKeys(page = 1) {
  currentPage = page;
  const search = document.getElementById('keySearch').value;
  const status = document.getElementById('filterStatus').value;
  const type = document.getElementById('filterType').value;

  let url = `/api/keys?page=${page}&limit=25`;
  if (search) url += `&search=${encodeURIComponent(search)}`;
  if (status) url += `&status=${status}`;
  if (type) url += `&type=${type}`;

  const data = await api(url);
  const tbody = document.getElementById('keysTable');

  if (!data.keys.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text2)">No keys found</td></tr>';
    document.getElementById('pagination').innerHTML = '';
    return;
  }

  tbody.innerHTML = data.keys.map(k => `
    <tr>
      <td><span class="key-text" onclick="copyText('${k.key}')" title="Click to copy">${k.key}</span></td>
      <td><span class="badge badge-${k.type}">${k.type}</span></td>
      <td><span class="badge badge-${k.status}">${k.status}</span></td>
      <td style="font-family:monospace;font-size:12px;color:var(--text2)">${k.macho_auth || '—'}</td>
      <td style="font-size:12px">${formatDate(k.activated_at)}</td>
      <td style="font-size:12px">${k.type === 'lifetime' ? 'Never' : formatDate(k.expires_at)}</td>
      <td style="font-size:12px">${formatDate(k.last_used)}</td>
      <td class="actions-cell">
        ${k.status === 'active' || k.status === 'unused' ?
          `<button class="btn btn-danger btn-sm" onclick="revokeKey(${k.id})">Revoke</button>` :
          k.status === 'revoked' ?
          `<button class="btn btn-blue btn-sm" onclick="reactivateKey(${k.id})">Reactivate</button>` : ''}
        ${k.macho_auth ? `<button class="btn btn-ghost btn-sm" onclick="unbindKey(${k.id})">Unbind</button>` : ''}
        <button class="btn btn-ghost btn-sm" onclick="deleteKey(${k.id})" style="color:var(--red)">Del</button>
      </td>
    </tr>
  `).join('');

  // Pagination
  const pag = document.getElementById('pagination');
  if (data.pages > 1) {
    let html = '';
    for (let i = 1; i <= data.pages; i++) {
      html += `<button class="btn btn-sm ${i === page ? 'btn-primary' : 'btn-ghost'}" onclick="loadKeys(${i})">${i}</button>`;
    }
    pag.innerHTML = html;
  } else {
    pag.innerHTML = '';
  }
}

// Key actions
async function revokeKey(id) {
  await api(`/api/keys/${id}/revoke`, { method: 'POST' });
  toast('Key revoked');
  loadKeys(currentPage);
  loadStats();
}

async function reactivateKey(id) {
  await api(`/api/keys/${id}/reactivate`, { method: 'POST' });
  toast('Key reactivated');
  loadKeys(currentPage);
  loadStats();
}

async function unbindKey(id) {
  await api(`/api/keys/${id}/unbind`, { method: 'POST' });
  toast('Key unbound');
  loadKeys(currentPage);
  loadStats();
}

async function deleteKey(id) {
  if (!confirm('Delete this key permanently?')) return;
  await api(`/api/keys/${id}`, { method: 'DELETE' });
  toast('Key deleted');
  loadKeys(currentPage);
  loadStats();
}

// Filters
document.getElementById('keySearch').addEventListener('input', () => loadKeys(1));
document.getElementById('filterStatus').addEventListener('change', () => loadKeys(1));
document.getElementById('filterType').addEventListener('change', () => loadKeys(1));

// === GENERATE ===
async function generateKeys() {
  const type = document.getElementById('genType').value;
  const count = parseInt(document.getElementById('genCount').value);
  const note = document.getElementById('genNote').value;

  const data = await api('/api/keys/generate', {
    method: 'POST',
    body: JSON.stringify({ type, count, note })
  });

  if (data.success) {
    toast(`Generated ${data.keys.length} key(s)`);

    const display = document.getElementById('generatedDisplay');
    display.innerHTML = `
      <div class="generated-keys">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <span style="color:var(--text2);font-size:12px">${data.keys.length} key(s) generated — ${type}</span>
          <button class="btn btn-ghost btn-sm" onclick="copyText('${data.keys.map(k => k.key).join('\\n')}')">Copy All</button>
        </div>
        ${data.keys.map(k => `
          <div class="gk-item">
            <span>${k.key}</span>
            <button class="btn btn-ghost btn-sm" onclick="copyText('${k.key}')">Copy</button>
          </div>
        `).join('')}
      </div>
    `;

    loadStats();
    loadKeys(1);
  } else {
    toast(data.error, true);
  }
}

// === LUA MANAGER ===
const uploadZone = document.getElementById('uploadZone');
const luaFile = document.getElementById('luaFile');

uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('dragover'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  if (e.dataTransfer.files.length) {
    luaFile.files = e.dataTransfer.files;
    uploadZone.querySelector('p').textContent = e.dataTransfer.files[0].name;
  }
});

luaFile.addEventListener('change', () => {
  if (luaFile.files.length) {
    uploadZone.querySelector('p').textContent = luaFile.files[0].name;
  }
});

async function uploadLua() {
  const file = luaFile.files[0];
  const version = document.getElementById('luaVersion').value;
  const changelog = document.getElementById('luaChangelog').value;

  if (!file) return toast('Select a .lua file', true);
  if (!version) return toast('Enter a version string', true);

  const form = new FormData();
  form.append('lua_file', file);
  form.append('version', version);
  form.append('changelog', changelog);

  const res = await fetch('/api/lua/upload', {
    method: 'POST',
    credentials: 'include',
    body: form
  });

  const data = await res.json();

  if (data.success) {
    toast(`Uploaded v${data.version} (${formatSize(data.size)})`);
    document.getElementById('luaVersion').value = '';
    document.getElementById('luaChangelog').value = '';
    luaFile.value = '';
    uploadZone.querySelector('p').textContent = 'Click or drag a .lua file here';
    loadVersions();
  } else {
    toast(data.error, true);
  }
}

async function loadVersions() {
  const data = await api('/api/lua/versions');
  const tbody = document.getElementById('versionsTable');

  if (!data.versions.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text2)">No versions uploaded</td></tr>';
    return;
  }

  tbody.innerHTML = data.versions.map(v => `
    <tr>
      <td style="font-weight:600">${v.version}</td>
      <td>${v.filename}</td>
      <td>${formatSize(v.file_size)}</td>
      <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis">${v.changelog || '—'}</td>
      <td style="font-size:12px">${formatDate(v.uploaded_at)}</td>
      <td>${v.is_active ? '<span class="badge version-active">ACTIVE</span>' : '<span class="badge badge-unused">inactive</span>'}</td>
      <td class="actions-cell">
        ${!v.is_active ? `<button class="btn btn-blue btn-sm" onclick="activateVersion(${v.id})">Activate</button>` : ''}
        <button class="btn btn-ghost btn-sm" onclick="deleteVersion(${v.id})" style="color:var(--red)">Del</button>
      </td>
    </tr>
  `).join('');
}

async function activateVersion(id) {
  await api(`/api/lua/${id}/activate`, { method: 'POST' });
  toast('Version activated');
  loadVersions();
}

async function deleteVersion(id) {
  if (!confirm('Delete this version?')) return;
  await api(`/api/lua/${id}`, { method: 'DELETE' });
  toast('Version deleted');
  loadVersions();
}

// === LOGS ===
async function loadLogs() {
  const data = await api('/api/keys/logs');
  const container = document.getElementById('logsContainer');

  if (!data.logs.length) {
    container.innerHTML = '<p style="color:var(--text2);text-align:center">No logs yet</p>';
    return;
  }

  container.innerHTML = data.logs.map(log => `
    <div class="log-entry">
      <span class="log-time">${formatDate(log.created_at)}</span>
      <span class="log-action ${log.success ? 'log-success' : 'log-fail'}">${log.action}</span>
      <span style="font-family:monospace;font-size:12px">${log.license_key}</span>
      <span style="color:var(--text2);font-size:12px">${log.macho_auth || ''}</span>
      <span style="color:var(--text2);font-size:12px">${log.ip || ''}</span>
      <span style="font-size:12px">${log.reason || ''}</span>
    </div>
  `).join('');
}

// === INIT ===
checkAuth();
