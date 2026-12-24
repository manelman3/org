// Organizador Pessoal - PWA State & Logic
const STORAGE_KEY = 'organizador_pessoal_v1';

const defaultState = {
  theme: 'dark',
  shortcutName: 'Criar Alarme',
  selectedDate: getTodayISO(),
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  activeTab: 'rotinas',
  tasks: [],
  routines: [],
  projects: [],
  notes: [],
  workouts: [],
  finances: [],
  specialDates: [],
  historySnapshots: {},
  monthlyAlarmsTriggered: {}
};

let state = loadState();

function getTodayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCycleKey(item, dateISO = getTodayISO()) {
  if (item && item.repeatType === 'yearly') {
    return `${item.id}_${dateISO.slice(0, 4)}`;
  }
  return `${item.id}_${dateISO.slice(0, 7)}`;
}

function formatDateBR(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function formatDayMonthBR(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaultState };
    const parsed = JSON.parse(raw);
    return {
      ...defaultState,
      ...parsed,
      historySnapshots: parsed.historySnapshots || {},
      monthlyAlarmsTriggered: parsed.monthlyAlarmsTriggered || {}
    };
  } catch (e) {
    console.error('Erro ao carregar dados:', e);
    return { ...defaultState };
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelectorAll('[data-set-theme]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.setTheme === theme);
  });
  saveState();
}

function getTimeWindowStatus(startTime, endTime, isCompleted, isPaused) {
  if (isPaused) return { label: 'Pausada', css: 'pill-status-paused' };
  if (isCompleted) return { label: 'Concluída', css: 'pill-status-done' };
  if (!startTime && !endTime) return null;

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const parseMin = (t) => {
    if (!t) return null;
    const [hh, mm] = t.split(':').map(Number);
    return hh * 60 + mm;
  };

  const startMin = parseMin(startTime);
  const endMin = parseMin(endTime);

  if (startMin !== null && nowMinutes < startMin) return { label: 'Preparação', css: 'pill-status-prep' };
  if (endMin !== null && nowMinutes > endMin) return { label: 'Encerrado', css: 'pill-status-ended' };
  if ((startMin !== null && nowMinutes >= startMin) || (endMin !== null && nowMinutes <= endMin)) {
    return { label: 'Em andamento', css: 'pill-status-active' };
  }
  return null;
}

function doesRoutineApplyToDate(routine, dateISO) {
  if (routine.startDate && dateISO < routine.startDate) return false;
  if (routine.endDate && dateISO > routine.endDate) return false;

  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = dt.getDay();

  if (routine.repeatType === 'daily') return true;
  if (routine.repeatType === 'monthly') {
    const refDay = routine.startDate ? Number(routine.startDate.split('-')[2]) : 1;
    return d === refDay;
  }
  if (routine.repeatType === 'yearly') {
    if (!routine.startDate) return false;
    const [, refMonth, refDay] = routine.startDate.split('-').map(Number);
    return m === refMonth && d === refDay;
  }
  return (routine.weekdays || []).includes(weekday);
}

function isItemCompletedOnDate(item, dateISO) {
  if (item.completedDates && Array.isArray(item.completedDates)) {
    return item.completedDates.includes(dateISO);
  }
  return !!item.completed;
}

function updateDaySnapshot(dateISO) {
  const today = getTodayISO();
  const existing = state.historySnapshots[dateISO];
  if (dateISO < today && existing && existing.is100) return;

  const dayTasks = state.tasks.filter(t => t.date === dateISO);
  const dayRoutines = state.routines.filter(r => !r.paused && doesRoutineApplyToDate(r, dateISO));
  const total = dayTasks.length + dayRoutines.length;
  const done = dayTasks.filter(t => isItemCompletedOnDate(t, dateISO)).length +
               dayRoutines.filter(r => isItemCompletedOnDate(r, dateISO)).length;

  state.historySnapshots[dateISO] = { total, done, is100: total > 0 && done === total };
}

function triggerIOSAlarm(item, dateISO = state.selectedDate) {
  if (!item.alarmTime) return;
  const shortcut = (state.shortcutName || 'Criar Alarme').trim();
  const payload = `${item.alarmTime}|${item.title}`;
  const cycleKey = getCycleKey(item, dateISO);
  state.monthlyAlarmsTriggered[cycleKey] = true;
  saveState();
  renderAll();
  const url = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcut)}&input=text&text=${encodeURIComponent(payload)}`;
  window.location.href = url;
}

function renderAlarmInfoPanel() {
  const panel = document.getElementById('alarm-info-panel');
  const listEl = document.getElementById('alarm-info-list');
  const countEl = document.getElementById('alarm-info-count');
  const pendingAlarms = [];

  state.routines.forEach(r => {
    if (r.paused || !r.alarmTime) return;
    if (!isItemCompletedOnDate(r, state.selectedDate) && !state.monthlyAlarmsTriggered[getCycleKey(r, state.selectedDate)]) {
      const freqMap = {
        yearly: `Anual (${r.startDate ? formatDayMonthBR(r.startDate) : ''})`,
        monthly: 'Mensal',
        daily: 'Diária',
        weekly: 'Semanal'
      };
      pendingAlarms.push({ id: r.id, kind: 'routine', title: r.title, alarmTime: r.alarmTime, freq: freqMap[r.repeatType] || 'Semanal', item: r });
    }
  });

  state.tasks.forEach(t => {
    if (t.date !== state.selectedDate || !t.alarmTime) return;
    if (!isItemCompletedOnDate(t, state.selectedDate) && !state.monthlyAlarmsTriggered[getCycleKey(t, state.selectedDate)]) {
      pendingAlarms.push({ id: t.id, kind: 'task', title: t.title, alarmTime: t.alarmTime, freq: formatDateBR(t.date), item: t });
    }
  });

  if (pendingAlarms.length === 0) {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');
  countEl.textContent = pendingAlarms.length;
  listEl.innerHTML = '';
  pendingAlarms.forEach(entry => {
    const row = document.createElement('div');
    row.className = 'info-banner-item';
    row.innerHTML = `
      <div class="info-banner-item-meta">
        <strong>${escapeHtml(entry.title)}</strong>
        <span class="pill">${entry.freq}</span>
        <span class="pill">Alarme ${entry.alarmTime}</span>
      </div>
      <button type="button" class="btn-alarm">Ativar ${entry.alarmTime}</button>
    `;
    row.querySelector('button').addEventListener('click', () => triggerIOSAlarm(entry.item, state.selectedDate));
    listEl.appendChild(row);
  });
}

const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function renderCalendar() {
  const calWrapper = document.getElementById('calendar-wrapper');
  if (state.activeTab !== 'diario' && state.activeTab !== 'rotinas') {
    calWrapper.classList.add('hidden');
    return;
  }
  calWrapper.classList.remove('hidden');
  document.getElementById('cal-month-label').textContent = `${MONTH_NAMES[state.calMonth]} ${state.calYear}`;
  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';

  const firstDay = new Date(state.calYear, state.calMonth, 1).getDay();
  const daysInMonth = new Date(state.calYear, state.calMonth + 1, 0).getDate();
  const todayISO = getTodayISO();

  for (let i = 0; i < firstDay; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-day empty';
    grid.appendChild(empty);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateISO = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cal-day';
    if (dateISO === state.selectedDate) btn.classList.add('selected');

    const snap = state.historySnapshots[dateISO];
    const dayTasks = state.tasks.filter(t => t.date === dateISO);
    const dayRoutines = state.routines.filter(r => !r.paused && doesRoutineApplyToDate(r, dateISO));
    const activeCount = dayTasks.length + dayRoutines.length;

    let is100 = false;
    if (dateISO < todayISO && snap && snap.is100) {
      is100 = true;
    } else if (activeCount > 0) {
      const doneCount = dayTasks.filter(t => isItemCompletedOnDate(t, dateISO)).length +
                        dayRoutines.filter(r => isItemCompletedOnDate(r, dateISO)).length;
      is100 = doneCount === activeCount;
    }

    if (is100) btn.classList.add('status-done');
    else if (activeCount > 0) btn.classList.add(dateISO < todayISO ? 'status-late' : 'status-pending');

    const specials = state.specialDates.filter(s => s.date === dateISO);
    const dotsHtml = specials.map(s => `<i class="dot ${s.type === 'holiday' ? 'dot-holiday' : 'dot-special'}"></i>`).join('');

    btn.innerHTML = `
      <span>${d}</span>
      ${activeCount > 0 ? `<span class="day-badge">${activeCount}</span>` : ''}
      ${dotsHtml ? `<div class="day-dots">${dotsHtml}</div>` : ''}
    `;
    btn.addEventListener('click', () => {
      state.selectedDate = dateISO;
      saveState();
      renderAll();
    });
    grid.appendChild(btn);
  }
}

function moveItem(listName, id, direction) {
  const arr = state[listName];
  const idx = arr.findIndex(x => x.id === id);
  if (idx === -1) return;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= arr.length) return;
  [arr[idx], arr[targetIdx]] = [arr[targetIdx], arr[idx]];
  saveState();
  renderAll();
}

function duplicateItem(listName, id) {
  const arr = state[listName];
  const orig = arr.find(x => x.id === id);
  if (!orig) return;
  const copy = JSON.parse(JSON.stringify(orig));
  copy.id = 'id_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  copy.title = orig.title + ' (Cópia)';
  copy.updatedAt = Date.now();
  arr.unshift(copy);
  saveState();
  renderAll();
}

function deleteItem(listName, id) {
  state[listName] = state[listName].filter(x => x.id !== id);
  updateDaySnapshot(state.selectedDate);
  saveState();
  renderAll();
}

function toggleCompletion(listName, id) {
  const item = state[listName].find(x => x.id === id);
  if (!item) return;
  const dateISO = state.selectedDate;
  if (!Array.isArray(item.completedDates)) item.completedDates = [];
  if (item.completedDates.includes(dateISO)) item.completedDates = item.completedDates.filter(d => d !== dateISO);
  else item.completedDates.push(dateISO);
  updateDaySnapshot(dateISO);
  saveState();
  renderAll();
}

function populateCategoryFilters() {
  const fillSelect = (id, cats) => {
    const sel = document.getElementById(id);
    const current = sel.value;
    sel.innerHTML = '<option value="">Todas categorias</option>' + cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    sel.value = current;
  };
  fillSelect('filter-task-category', [...new Set(state.tasks.map(t => t.category).filter(Boolean))]);
  fillSelect('filter-routine-category', [...new Set(state.routines.map(r => r.category).filter(Boolean))]);
}

function buildCardElement(item, listName, index, totalCount) {
  const dateISO = state.selectedDate;
  const isDone = isItemCompletedOnDate(item, dateISO);
  const isPaused = !!item.paused;
  const timeStatus = getTimeWindowStatus(item.startTime, item.endTime, isDone, isPaused);

  const card = document.createElement('article');
  card.className = 'item-card';
  if (isPaused) card.classList.add('is-paused');
  if (isDone) card.classList.add('is-done');
  card.style.borderLeftColor = item.color || '#3b82f6';

  const pills = [];
  if (timeStatus) pills.push(`<span class="pill ${timeStatus.css}">${timeStatus.label}</span>`);
  if (listName === 'routines') {
    if (item.repeatType === 'yearly') pills.push(`<span class="pill">Todo ano${item.startDate ? ` (${formatDayMonthBR(item.startDate)})` : ''}</span>`);
    else if (item.repeatType === 'monthly') pills.push('<span class="pill">Todo mês</span>');
    else if (item.repeatType === 'daily') pills.push('<span class="pill">Todos os dias</span>');
    else if (item.weekdays && item.weekdays.length) {
      const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
      pills.push(`<span class="pill">${item.weekdays.map(d => names[d]).join(', ')}</span>`);
    }
  } else if (item.date) {
    pills.push(`<span class="pill">${formatDateBR(item.date)}</span>`);
  }

  if (item.startTime && item.endTime) pills.push(`<span class="pill">${item.startTime} às ${item.endTime}</span>`);
  else if (item.startTime) pills.push(`<span class="pill">Início ${item.startTime}</span>`);
  else if (item.endTime) pills.push(`<span class="pill">Fim ${item.endTime}</span>`);
  if (item.alarmTime) pills.push(`<span class="pill">Alarme ${item.alarmTime}</span>`);
  if (listName === 'routines') {
    if (item.startDate) pills.push(`<span class="pill">Desde ${formatDateBR(item.startDate)}</span>`);
    if (item.endDate) pills.push(`<span class="pill">Até ${formatDateBR(item.endDate)}</span>`);
  }
  if (item.category) pills.push(`<span class="pill">${escapeHtml(item.category)}</span>`);

  const alarmTriggered = !!state.monthlyAlarmsTriggered[getCycleKey(item, dateISO)];

  card.innerHTML = `
    <div class="card-top-row">
      <div class="card-title-group">
        <label class="switch" title="Marcar como concluída">
          <input type="checkbox" ${isDone ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
        <span class="item-title-text">${escapeHtml(item.title)}</span>
      </div>
    </div>
    <div class="card-pills-row">${pills.join('')}</div>
    <div class="card-actions-row">
      <div class="alarm-btn-group">
        ${item.alarmTime ? `<button type="button" class="btn-alarm ${alarmTriggered ? 'alarm-sent' : ''}" data-action="alarm">${alarmTriggered ? 'Alarme ativado' : 'Alarme'} ${item.alarmTime}</button>` : ''}
      </div>
      <div class="icon-actions">
        <button type="button" class="btn-icon" data-action="up" title="Subir" ${index === 0 ? 'disabled' : ''}>&uarr;</button>
        <button type="button" class="btn-icon" data-action="down" title="Descer" ${index === totalCount - 1 ? 'disabled' : ''}>&darr;</button>
        <button type="button" class="btn-icon" data-action="duplicate" title="Duplicar">&#10697;</button>
        <button type="button" class="btn-icon" data-action="edit" title="Editar">&#9998;</button>
        <button type="button" class="btn-icon btn-danger" data-action="delete" title="Excluir">&#128465;</button>
      </div>
    </div>
  `;

  card.querySelector('input[type="checkbox"]').addEventListener('change', () => toggleCompletion(listName, item.id));
  const alarmBtn = card.querySelector('[data-action="alarm"]');
  if (alarmBtn) alarmBtn.addEventListener('click', () => triggerIOSAlarm(item, dateISO));
  card.querySelector('[data-action="up"]').addEventListener('click', () => moveItem(listName, item.id, -1));
  card.querySelector('[data-action="down"]').addEventListener('click', () => moveItem(listName, item.id, 1));
  card.querySelector('[data-action="duplicate"]').addEventListener('click', () => duplicateItem(listName, item.id));
  card.querySelector('[data-action="edit"]').addEventListener('click', () => openItemModal(listName === 'routines' ? 'routine' : 'task', item));
  card.querySelector('[data-action="delete"]').addEventListener('click', () => {
    if (confirm(`Excluir "${item.title}"?`)) deleteItem(listName, item.id);
  });
  return card;
}

function renderRoutines() {
  const container = document.getElementById('routines-list');
  const query = document.getElementById('search-routines').value.trim().toLowerCase();
  const catFilter = document.getElementById('filter-routine-category').value;
  const colorFilter = document.getElementById('filter-routine-color').value;
  const dateFilter = document.getElementById('filter-routine-date').value;

  const filtered = state.routines.filter(r => {
    if (query && !r.title.toLowerCase().includes(query)) return false;
    if (catFilter && r.category !== catFilter) return false;
    if (colorFilter && r.color !== colorFilter) return false;
    if (dateFilter && !doesRoutineApplyToDate(r, dateFilter)) return false;
    return true;
  });

  container.innerHTML = '';
  if (filtered.length === 0) {
    container.innerHTML = '<p class="help-text">Nenhuma rotina encontrada.</p>';
    return;
  }
  filtered.forEach((r, idx) => container.appendChild(buildCardElement(r, 'routines', idx, filtered.length)));
}

function renderTasks() {
  const container = document.getElementById('tasks-list');
  document.getElementById('selected-date-display').textContent = formatDateBR(state.selectedDate);
  const query = document.getElementById('search-tasks').value.trim().toLowerCase();
  const catFilter = document.getElementById('filter-task-category').value;
  const colorFilter = document.getElementById('filter-task-color').value;
  const dateFilter = document.getElementById('filter-task-date').value;
  const targetDate = dateFilter || state.selectedDate;

  const filtered = state.tasks.filter(t => {
    if (t.date !== targetDate) return false;
    if (query && !t.title.toLowerCase().includes(query)) return false;
    if (catFilter && t.category !== catFilter) return false;
    if (colorFilter && t.color !== colorFilter) return false;
    return true;
  });

  container.innerHTML = '';
  if (filtered.length === 0) {
    container.innerHTML = '<p class="help-text">Nenhuma tarefa para esta data.</p>';
    return;
  }
  filtered.forEach((t, idx) => container.appendChild(buildCardElement(t, 'tasks', idx, filtered.length)));
}

function renderGenericSection(listName, containerId, kind) {
  const container = document.getElementById(containerId);
  const items = state[listName] || [];
  container.innerHTML = '';
  if (items.length === 0) {
    container.innerHTML = '<p class="help-text">Nenhum registro adicionado ainda.</p>';
    return;
  }

  items.forEach((item, idx) => {
    const card = document.createElement('article');
    card.className = 'item-card';
    let extraBadge = '';
    if (kind === 'finance') {
      const val = Number(item.amount || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      extraBadge = `<span class="pill ${item.flow === 'in' ? 'text-green' : 'text-red'}">${item.flow === 'in' ? '+' : '-'} ${val}</span>`;
    } else if (item.meta) {
      extraBadge = `<span class="pill">${escapeHtml(item.meta)}</span>`;
    }

    card.innerHTML = `
      <div class="card-top-row">
        <span class="item-title-text">${escapeHtml(item.title)}</span>
        ${extraBadge}
      </div>
      ${item.notes ? `<p class="help-text">${escapeHtml(item.notes)}</p>` : ''}
      <div class="card-actions-row">
        <div class="icon-actions">
          <button type="button" class="btn-icon" data-action="up" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
          <button type="button" class="btn-icon" data-action="down" ${idx === items.length - 1 ? 'disabled' : ''}>&darr;</button>
          <button type="button" class="btn-icon" data-action="duplicate" title="Duplicar">&#10697;</button>
          <button type="button" class="btn-icon" data-action="edit" title="Editar">&#9998;</button>
          <button type="button" class="btn-icon btn-danger" data-action="delete" title="Excluir">&#128465;</button>
        </div>
      </div>
    `;
    card.querySelector('[data-action="up"]').addEventListener('click', () => moveItem(listName, item.id, -1));
    card.querySelector('[data-action="down"]').addEventListener('click', () => moveItem(listName, item.id, 1));
    card.querySelector('[data-action="duplicate"]').addEventListener('click', () => duplicateItem(listName, item.id));
    card.querySelector('[data-action="edit"]').addEventListener('click', () => openGenericModal(kind, item));
    card.querySelector('[data-action="delete"]').addEventListener('click', () => {
      if (confirm(`Excluir "${item.title}"?`)) deleteItem(listName, item.id);
    });
    container.appendChild(card);
  });

  if (kind === 'finance') {
    let totalIn = 0, totalOut = 0;
    items.forEach(f => {
      const v = Number(f.amount || 0);
      if (f.flow === 'in') totalIn += v; else totalOut += v;
    });
    document.getElementById('fin-in').textContent = totalIn.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('fin-out').textContent = totalOut.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('fin-bal').textContent = (totalIn - totalOut).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
}

function openItemModal(kind, existing = null) {
  const modal = document.getElementById('modal-item');
  document.getElementById('item-kind').value = kind;
  document.getElementById('item-id').value = existing ? existing.id : '';
  document.getElementById('modal-item-title').textContent = existing ? (kind === 'routine' ? 'Editar Rotina' : 'Editar Tarefa') : (kind === 'routine' ? 'Nova Rotina' : 'Nova Tarefa');
  document.getElementById('item-title').value = existing ? existing.title : '';
  document.getElementById('item-category').value = existing ? (existing.category || '') : '';
  document.getElementById('item-color').value = existing ? (existing.color || '#3b82f6') : '#3b82f6';
  document.getElementById('item-start-time').value = existing ? (existing.startTime || '') : '';
  document.getElementById('item-end-time').value = existing ? (existing.endTime || '') : '';
  document.getElementById('item-alarm-time').value = existing ? (existing.alarmTime || '') : '';
  document.getElementById('item-paused').checked = existing ? !!existing.paused : false;

  const isRoutine = kind === 'routine';
  document.getElementById('task-date-group').classList.toggle('hidden', isRoutine);
  document.getElementById('routine-repeat-group').classList.toggle('hidden', !isRoutine);

  if (isRoutine) {
    document.getElementById('item-repeat-type').value = existing ? (existing.repeatType || 'weekly') : 'weekly';
    document.getElementById('item-start-date').value = existing ? (existing.startDate || state.selectedDate) : state.selectedDate;
    document.getElementById('item-end-date').value = existing ? (existing.endDate || '') : '';
    const wdays = existing ? (existing.weekdays || []) : [];
    document.querySelectorAll('#weekdays-picker input').forEach(cb => cb.checked = wdays.includes(Number(cb.value)));
    toggleWeekdaysVisibility();
  } else {
    document.getElementById('item-date').value = existing ? (existing.date || state.selectedDate) : state.selectedDate;
  }
  modal.classList.remove('hidden');
}

function toggleWeekdaysVisibility() {
  document.getElementById('weekdays-picker').classList.toggle('hidden', document.getElementById('item-repeat-type').value !== 'weekly');
}

function openGenericModal(kind, existing = null) {
  const modal = document.getElementById('modal-generic');
  document.getElementById('gen-kind').value = kind;
  document.getElementById('gen-id').value = existing ? existing.id : '';
  document.getElementById('gen-title').value = existing ? existing.title : '';
  document.getElementById('gen-notes').value = existing ? (existing.notes || '') : '';
  const extra = document.getElementById('gen-extra-fields');
  if (kind === 'finance') {
    document.getElementById('modal-generic-title').textContent = existing ? 'Editar Lançamento' : 'Novo Lançamento';
    extra.innerHTML = `<div class="form-grid-2"><label>Tipo<select id="gen-flow"><option value="out" ${existing && existing.flow === 'out' ? 'selected' : ''}>Despesa (-)</option><option value="in" ${existing && existing.flow === 'in' ? 'selected' : ''}>Receita (+)</option></select></label><label>Valor (R$)<input type="number" step="0.01" id="gen-amount" value="${existing ? (existing.amount || '') : ''}" required /></label></div>`;
  } else {
    const labels = { project: ['Novo Projeto', 'Prazo / Meta'], note: ['Nova Anotação', 'Tag / Assunto'], workout: ['Novo Treino', 'Séries / Repetições'] };
    document.getElementById('modal-generic-title').textContent = existing ? 'Editar Registro' : labels[kind][0];
    extra.innerHTML = `<label>${labels[kind][1]}<input type="text" id="gen-meta" value="${existing ? escapeHtml(existing.meta || '') : ''}" /></label>`;
  }
  modal.classList.remove('hidden');
}

function renderSpecialDatesList() {
  const container = document.getElementById('special-dates-list');
  container.innerHTML = '';
  state.specialDates.forEach((s, idx) => {
    const row = document.createElement('div');
    row.className = 'info-banner-item';
    row.innerHTML = `<span><strong>${formatDateBR(s.date)}</strong> - ${escapeHtml(s.title)} (${s.type === 'holiday' ? 'Feriado' : 'Comemorativa'})</span><button type="button" class="btn-icon btn-danger">&times;</button>`;
    row.querySelector('button').addEventListener('click', () => {
      state.specialDates.splice(idx, 1);
      saveState();
      renderSpecialDatesList();
      renderCalendar();
    });
    container.appendChild(row);
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderAll() {
  populateCategoryFilters();
  renderCalendar();
  renderAlarmInfoPanel();
  renderRoutines();
  renderTasks();
  renderGenericSection('projects', 'projects-list', 'project');
  renderGenericSection('notes', 'notes-list', 'note');
  renderGenericSection('workouts', 'workouts-list', 'workout');
  renderGenericSection('finances', 'finances-list', 'finance');
}

document.addEventListener('DOMContentLoaded', () => {
  applyTheme(state.theme);
  document.querySelectorAll('.nav-card').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      document.querySelectorAll('.nav-card').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.tab-section').forEach(sec => sec.classList.add('hidden'));
      document.getElementById(`tab-${state.activeTab}`).classList.remove('hidden');
      saveState();
      renderAll();
    });
  });

  document.querySelectorAll('.tab-section').forEach(sec => sec.classList.add('hidden'));
  document.getElementById(`tab-${state.activeTab}`).classList.remove('hidden');
  document.querySelectorAll('[data-set-theme]').forEach(btn => btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme)));

  document.getElementById('cal-prev-month').addEventListener('click', () => { state.calMonth--; if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; } renderCalendar(); });
  document.getElementById('cal-next-month').addEventListener('click', () => { state.calMonth++; if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; } renderCalendar(); });
  document.getElementById('cal-prev-year').addEventListener('click', () => { state.calYear--; renderCalendar(); });
  document.getElementById('cal-next-year').addEventListener('click', () => { state.calYear++; renderCalendar(); });
  document.getElementById('btn-cal-today').addEventListener('click', () => {
    const now = new Date();
    state.selectedDate = getTodayISO();
    state.calYear = now.getFullYear();
    state.calMonth = now.getMonth();
    saveState();
    renderAll();
  });

  ['search-routines', 'filter-routine-category', 'filter-routine-color', 'filter-routine-date'].forEach(id => document.getElementById(id).addEventListener('input', renderRoutines));
  ['search-tasks', 'filter-task-category', 'filter-task-color', 'filter-task-date'].forEach(id => document.getElementById(id).addEventListener('input', renderTasks));

  document.getElementById('btn-new-routine').addEventListener('click', () => openItemModal('routine'));
  document.getElementById('btn-new-task').addEventListener('click', () => openItemModal('task'));
  document.getElementById('btn-new-project').addEventListener('click', () => openGenericModal('project'));
  document.getElementById('btn-new-note').addEventListener('click', () => openGenericModal('note'));
  document.getElementById('btn-new-workout').addEventListener('click', () => openGenericModal('workout'));
  document.getElementById('btn-new-finance').addEventListener('click', () => openGenericModal('finance'));
  document.getElementById('item-repeat-type').addEventListener('change', toggleWeekdaysVisibility);

  document.getElementById('form-item').addEventListener('submit', (e) => {
    e.preventDefault();
    const kind = document.getElementById('item-kind').value;
    const id = document.getElementById('item-id').value;
    const listName = kind === 'routine' ? 'routines' : 'tasks';
    const existingIndex = state[listName].findIndex(x => x.id === id);
    const prev = existingIndex >= 0 ? state[listName][existingIndex] : null;
    const weekdays = [];
    document.querySelectorAll('#weekdays-picker input:checked').forEach(cb => weekdays.push(Number(cb.value)));

    const payload = {
      id: id || ('id_' + Date.now()),
      title: document.getElementById('item-title').value.trim(),
      category: document.getElementById('item-category').value.trim(),
      color: document.getElementById('item-color').value,
      startTime: document.getElementById('item-start-time').value,
      endTime: document.getElementById('item-end-time').value,
      alarmTime: document.getElementById('item-alarm-time').value,
      paused: document.getElementById('item-paused').checked,
      completedDates: prev ? (prev.completedDates || []) : [],
      updatedAt: Date.now()
    };

    if (kind === 'routine') {
      payload.repeatType = document.getElementById('item-repeat-type').value;
      payload.weekdays = weekdays;
      payload.startDate = document.getElementById('item-start-date').value;
      payload.endDate = document.getElementById('item-end-date').value;
    } else {
      payload.date = document.getElementById('item-date').value || state.selectedDate;
    }

    if (existingIndex >= 0) state[listName].splice(existingIndex, 1);
    state[listName].unshift(payload);
    updateDaySnapshot(state.selectedDate);
    saveState();
    document.getElementById('modal-item').classList.add('hidden');
    renderAll();
  });

  document.getElementById('form-generic').addEventListener('submit', (e) => {
    e.preventDefault();
    const kind = document.getElementById('gen-kind').value;
    const id = document.getElementById('gen-id').value;
    const listName = { project: 'projects', note: 'notes', workout: 'workouts', finance: 'finances' }[kind];
    const existingIndex = state[listName].findIndex(x => x.id === id);
    const payload = {
      id: id || ('id_' + Date.now()),
      title: document.getElementById('gen-title').value.trim(),
      notes: document.getElementById('gen-notes').value.trim(),
      updatedAt: Date.now()
    };
    if (kind === 'finance') {
      payload.flow = document.getElementById('gen-flow').value;
      payload.amount = parseFloat(document.getElementById('gen-amount').value || '0');
    } else {
      payload.meta = document.getElementById('gen-meta').value.trim();
    }
    if (existingIndex >= 0) state[listName].splice(existingIndex, 1);
    state[listName].unshift(payload);
    saveState();
    document.getElementById('modal-generic').classList.add('hidden');
    renderAll();
  });

  document.getElementById('btn-reminders-config').addEventListener('click', () => {
    document.getElementById('shortcut-name-input').value = state.shortcutName || 'Criar Alarme';
    document.getElementById('modal-reminders').classList.remove('hidden');
  });
  document.getElementById('btn-save-shortcut').addEventListener('click', () => {
    state.shortcutName = document.getElementById('shortcut-name-input').value.trim() || 'Criar Alarme';
    saveState();
    document.getElementById('modal-reminders').classList.add('hidden');
  });
  document.getElementById('btn-test-shortcut').addEventListener('click', () => {
    const now = new Date(Date.now() + 2 * 60000);
    triggerIOSAlarm({ id: 'test', title: 'Teste Organizador', alarmTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` });
  });

  document.getElementById('btn-special-dates').addEventListener('click', () => { renderSpecialDatesList(); document.getElementById('modal-special').classList.remove('hidden'); });
  document.getElementById('form-special').addEventListener('submit', (e) => {
    e.preventDefault();
    state.specialDates.push({ date: document.getElementById('special-date').value, type: document.getElementById('special-type').value, title: document.getElementById('special-title').value.trim() });
    saveState();
    document.getElementById('special-title').value = '';
    renderSpecialDatesList();
    renderCalendar();
  });

  document.getElementById('btn-export-all').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `organizador-backup-${getTodayISO()}.json`;
    a.click();
  });
  document.getElementById('input-import-all').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const imported = JSON.parse(ev.target.result);
        state = { ...defaultState, ...imported, historySnapshots: imported.historySnapshots || {}, monthlyAlarmsTriggered: imported.monthlyAlarmsTriggered || {} };
        saveState();
        applyTheme(state.theme);
        renderAll();
        alert('Backup importado com sucesso!');
      } catch (err) {
        alert('Arquivo JSON inválido.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => document.getElementById(btn.dataset.closeModal).classList.add('hidden'));
  });

  setInterval(() => { renderRoutines(); renderTasks(); }, 30000);
  renderAll();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
