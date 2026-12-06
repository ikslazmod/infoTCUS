const SECRET_KEY = 'tcus-admin-secret';

const $ = (sel) => document.querySelector(sel);

function getSecret() {
  return sessionStorage.getItem(SECRET_KEY) || '';
}

function toast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast${isError ? ' error' : ''}`;
  setTimeout(() => el.classList.add('hidden'), 4000);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Organizer-Secret': getSecret(),
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      logout();
      throw new Error('Sekret odrzucony — zaloguj się ponownie.');
    }
    throw new Error(data.error || `Błąd serwera (${res.status})`);
  }
  return data;
}

function fmtDate(d) {
  const [dd, mm, yyyy] = String(d || '').split('/');
  return yyyy ? `${dd}.${mm}.${yyyy}` : d;
}

function statusBadge(status) {
  const labels = { confirmed: 'potwierdzony', reserve: 'rezerwowy', cancelled: 'anulowany' };
  return `<span class="badge small status-${esc(status)}">${labels[status] || esc(status)}</span>`;
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function logout() {
  sessionStorage.removeItem(SECRET_KEY);
  $('#panel-view').classList.add('hidden');
  $('#login-view').classList.remove('hidden');
  $('#logout').classList.add('hidden');
}

function login() {
  $('#login-view').classList.add('hidden');
  $('#panel-view').classList.remove('hidden');
  $('#logout').classList.remove('hidden');
  refreshAll();
}

let state = { events: [], registrations: [] };

async function refreshAll() {
  await Promise.all([loadEvents(), loadRegistrations(), loadBackups()]);
}

async function loadEvents() {
  try {
    const data = await api('/api/events');
    state.events = data.events;
    renderEvents();
    renderEventSelect();
  } catch (err) {
    toast(err.message, true);
  }
}

function renderEvents() {
  const tbody = $('#events-table tbody');
  if (state.events.length === 0) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="6">Brak wydarzeń</td></tr>';
    return;
  }
  tbody.innerHTML = state.events.map((e) => `
    <tr>
      <td><strong>${esc(e.title)}</strong><br><span class="muted">${esc(e.audience)}</span></td>
      <td>${fmtDate(e.date)}<br><span class="muted">${esc(e.time)}</span></td>
      <td>${esc(e.location)}</td>
      <td>${e.capacity}<br><span class="muted">zajęte: ${e.seatsTaken}</span></td>
      <td>${e.registrationOpen === false
        ? '<span class="badge small status-cancelled">zamknięte</span>'
        : '<span class="badge small status-confirmed">otwarte</span>'}</td>
      <td>
        <div class="row-actions">
          <button class="btn secondary" data-ev-edit="${esc(e.id)}">Edytuj</button>
          <button class="btn ${e.registrationOpen === false ? 'secondary' : 'danger'}" data-ev-toggle="${esc(e.id)}">
            ${e.registrationOpen === false ? 'Otwórz zapisy' : 'Zamknij zapisy'}
          </button>
          <button class="btn danger" data-ev-delete="${esc(e.id)}">Usuń</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderEventSelect() {
  $('#m-event').innerHTML = state.events
    .map((e) => `<option value="${esc(e.id)}">${esc(e.title)} (${fmtDate(e.date)})</option>`)
    .join('');
}

async function loadRegistrations() {
  try {
    const data = await api('/api/admin/registrations');
    state.registrations = data.registrations;
    renderRegistrations();
  } catch (err) {
    toast(err.message, true);
  }
}

function renderRegistrations() {
  const filter = $('#regs-filter').value;
  const rows = state.registrations
    .filter((r) => !filter || r.status === filter)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const tbody = $('#regs-table tbody');
  if (rows.length === 0) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="7">Brak zapisów</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map((r) => `
    <tr>
      <td class="muted">${esc(r.id)}</td>
      <td>${esc(r.eventTitle)}<br><span class="muted">${fmtDate(r.eventDate)}</span></td>
      <td><strong>${esc(r.name)}</strong>${r.notes ? `<br><span class="muted">${esc(r.notes)}</span>` : ''}</td>
      <td>${esc(r.email || '—')}${r.phone ? `<br><span class="muted">${esc(r.phone)}</span>` : ''}</td>
      <td>${r.seats}</td>
      <td>${statusBadge(r.status)}</td>
      <td class="muted">${esc(r.source || '')}</td>
    </tr>
  `).join('');
}

async function loadBackups() {
  try {
    const files = await api('/api/admin/backups');
    const el = $('#backup-list');
    if (files.length === 0) {
      el.textContent = 'Brak kopii — utwórz pierwszą przyciskiem powyżej.';
      return;
    }
    el.innerHTML = '<table><thead><tr><th>Nazwa</th><th>Data</th><th>Link</th></tr></thead><tbody>' +
      files.map((f) => `
        <tr>
          <td>${esc(f.name)}</td>
          <td>${new Date(f.createdTime).toLocaleString('pl-PL')}</td>
          <td><a class="backup-link" href="${esc(f.webViewLink)}" target="_blank" rel="noopener">otwórz w Dysku Google</a></td>
        </tr>
      `).join('') + '</tbody></table>';
  } catch (err) {
    $('#backup-list').textContent = 'Nie udało się pobrać listy kopii: ' + err.message;
  }
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  sessionStorage.setItem(SECRET_KEY, $('#secret').value.trim());
  $('#login-error').classList.add('hidden');
  try {
    await api('/api/health');
    login();
  } catch (err) {
    $('#login-error').textContent = err.message;
    $('#login-error').classList.remove('hidden');
  }
});

$('#logout').addEventListener('click', logout);

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab').forEach((t) => t.classList.add('hidden'));
    $(`#tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

$('#event-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('#e-id').value;
  const payload = {
    title: $('#e-title').value.trim(),
    date: $('#e-date').value.trim(),
    time: $('#e-time').value.trim() || '12:00',
    location: $('#e-location').value.trim(),
    audience: $('#e-audience').value.trim(),
    capacity: parseInt($('#e-capacity').value, 10) || 20,
    description: $('#e-description').value.trim()
  };
  try {
    if (id) {
      await api(`/api/admin/events/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) });
      toast('Wydarzenie zaktualizowane (także w Kalendarzu Google).');
    } else {
      payload.notifySubscribers = $('#e-notify').checked;
      await api('/api/admin/events', { method: 'POST', body: JSON.stringify(payload) });
      toast(payload.notifySubscribers
        ? 'Wydarzenie utworzone — powiadomienie wysłane do zapisanych osób.'
        : 'Wydarzenie utworzone w Kalendarzu Google i arkuszu.');
    }
    resetEventForm();
    await loadEvents();
  } catch (err) {
    toast(err.message, true);
  }
});

$('#event-form-reset').addEventListener('click', resetEventForm);

function resetEventForm() {
  $('#e-id').value = '';
  $('#event-form').reset();
  $('#e-capacity').value = 20;
  $('#e-time').value = '17:00';
  $('#e-location').value = 'TCUS, ul. Konopnickiej 13/1';
  $('#e-audience').value = 'Wszyscy';
  $('#event-form-title').textContent = 'Nowe wydarzenie';
}

$('#events-table').addEventListener('click', async (e) => {
  const edit = e.target.closest('[data-ev-edit]');
  const toggle = e.target.closest('[data-ev-toggle]');
  const del = e.target.closest('[data-ev-delete]');
  const id = (edit || toggle || del)?.dataset.evEdit || (edit || toggle || del)?.dataset.evToggle || (edit || toggle || del)?.dataset.evDelete;
  if (!id) return;
  const ev = state.events.find((x) => x.id === id);

  if (edit) {
    $('#e-id').value = ev.id;
    $('#e-title').value = ev.title;
    $('#e-date').value = ev.date;
    $('#e-time').value = ev.time;
    $('#e-location').value = ev.location || '';
    $('#e-audience').value = ev.audience || '';
    $('#e-capacity').value = ev.capacity;
    $('#e-description').value = ev.description || '';
    $('#event-form-title').textContent = 'Edycja wydarzenia';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (toggle) {
    try {
      await api(`/api/admin/events/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ registrationOpen: ev.registrationOpen === false })
      });
      toast(ev.registrationOpen === false ? 'Zapisy otwarte.' : 'Zapisy zamknięte.');
      await loadEvents();
    } catch (err) {
      toast(err.message, true);
    }
    return;
  }
  if (del && confirm(`Usunąć wydarzenie „${ev.title}"? Zostanie też usunięte z Kalendarza Google.`)) {
    try {
      await api(`/api/admin/events/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast('Wydarzenie usunięte.');
      await loadEvents();
    } catch (err) {
      toast(err.message, true);
    }
  }
});

$('#manual-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const data = await api('/api/admin/registrations/manual', {
      method: 'POST',
      body: JSON.stringify({
        eventId: $('#m-event').value,
        name: $('#m-name').value.trim(),
        email: $('#m-email').value.trim(),
        phone: $('#m-phone').value.trim(),
        seats: parseInt($('#m-seats').value, 10) || 1,
        toReserve: $('#m-reserve').checked
      })
    });
    toast(`Dopisano: ${data.registration.name} (status: ${data.registration.status === 'confirmed' ? 'potwierdzony' : 'rezerwowy'}).`);
    $('#manual-form').reset();
    $('#m-seats').value = 1;
    await loadRegistrations();
  } catch (err) {
    toast(err.message, true);
  }
});

$('#regs-filter').addEventListener('change', renderRegistrations);

$('#sheet-load').addEventListener('click', async () => {
  const which = $('#sheet-select').value;
  const el = $('#sheet-preview');
  el.textContent = 'Ładowanie…';
  try {
    const data = await api(`/api/admin/sheets/preview/${which}`);
    if (data.rows.length === 0) {
      el.textContent = 'Arkusz jest pusty.';
      return;
    }
    el.innerHTML = '<table><thead><tr>' + data.rows[0].map((h) => `<th>${esc(h)}</th>`).join('') + '</tr></thead><tbody>' +
      data.rows.slice(1).map((row) => '<tr>' + row.map((c) => `<td>${esc(c)}</td>`).join('') + '</tr>').join('') +
      '</tbody></table>';
  } catch (err) {
    el.textContent = 'Błąd: ' + err.message;
  }
});

$('#backup-now').addEventListener('click', async () => {
  try {
    const data = await api('/api/admin/sheets/backup');
    toast(`Kopia utworzona: ${data.backup.name}`);
    await loadBackups();
  } catch (err) {
    toast(err.message, true);
  }
});

if (getSecret()) {
  api('/api/health').then(login).catch(() => logout());
}
