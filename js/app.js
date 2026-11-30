// Lógica Principal DSS Centros de Cómputo FCA - UV (100% JavaScript)
let appState = loadState();
let clockInterval = null;

const ROLE_TABS = {
  Admin: [
    { id: 'dashboard', label: 'Monitoreo de Laboratorios', icon: 'bar-chart-3' },
    { id: 'portal', label: 'Liberación de Equipos y CC', icon: 'unlock' },
    { id: 'inventory', label: 'Inventario de Equipos', icon: 'monitor' },
    { id: 'simulator', label: 'Simulador de Demanda', icon: 'trending-up' },
    { id: 'olap', label: 'Cubo OLAP', icon: 'box' },
    { id: 'tickets', label: 'Tickets de Incidentes', icon: 'ticket', badge: true },
    { id: 'knowledge', label: 'Histórico y Soluciones', icon: 'book-open' },
    { id: 'users', label: 'Gestión de Usuarios', icon: 'users' },
    { id: 'decisions', label: 'Decisiones Operativas', icon: 'target' }
  ],
  Docente: [
    { id: 'dashboard', label: 'Monitoreo de Laboratorios', icon: 'bar-chart-3' },
    { id: 'portal', label: 'Solicitar Máquina o CC', icon: 'calendar' },
    { id: 'teacher-tickets', label: 'Reportar Incidencia en Aula', icon: 'alert-triangle' },
    { id: 'teacher-history', label: 'Histórico', icon: 'history' },
    { id: 'profile', label: 'Mi Perfil', icon: 'user' }
  ],
  ServicioSocial: [
    { id: 'tickets', label: 'Tickets de Incidentes', icon: 'ticket', badge: true },
    { id: 'portal', label: 'Reportar Desperfectos', icon: 'wrench' }
  ],
  Estudiante: [
    { id: 'dashboard', label: 'Monitoreo de Laboratorios', icon: 'bar-chart-3' },
    { id: 'portal', label: 'Solicitar Máquina', icon: 'laptop' },
    { id: 'profile', label: 'Mi Perfil', icon: 'user' }
  ]
};

const app = {
  init() {
    document.getElementById('role-selector').value = appState.role;
    this.updateHeaderControls();
    this.renderNav();
    const allowed = ROLE_TABS[appState.role].map(t => t.id);

    if (!allowed.includes(appState.activeTab)) {
      appState.activeTab = allowed[0];
    }
    this.setTab(appState.activeTab);
    this.updateTopAlertBanner();
    const savedSession = sessionStorage.getItem('dss_user');

    // Cargar a Liz y Lucio (Halcones UV) en la pantalla de Login
    if (typeof MascotsUV !== 'undefined') {
      const lizBox = document.getElementById('login-mascot-liz');
      const lucioBox = document.getElementById('login-mascot-lucio');

      const lizSVG = typeof MascotsUV.getLizSVG === 'function'
        ? MascotsUV.getLizSVG()
        : MascotsUV.getByGender('Femenino')?.svg || '';

      const lucioSVG = typeof MascotsUV.getLucioSVG === 'function'
        ? MascotsUV.getLucioSVG()
        : MascotsUV.getByGender('Masculino')?.svg || '';

      if (lizBox) lizBox.innerHTML = lizSVG;
      if (lucioBox) lucioBox.innerHTML = lucioSVG;
    }

    if (savedSession) {
      this.syncUsersFromDB().then(async () => {
        await this.syncAllFromDB({ silent: true });
        try {
          this.applyLoggedUser(JSON.parse(savedSession));
        } catch (err) {
          console.error('Sesión guardada inválida:', err);
          sessionStorage.removeItem('dss_user');
        }
      });
    }

    // Dibujar íconos de Lucide y observar cambios dinámicos del DOM
    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
      if (!this._lucideObserver) {
        this._lucideObserver = new MutationObserver(() => {
          if (document.querySelector('i[data-lucide]')) {
            lucide.createIcons();
          }
        });
        this._lucideObserver.observe(document.body, { childList: true, subtree: true });
      }
    }
  },

  persist() {
    saveState(appState);
  },

  toast(msg, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const colors = {
      success: 'bg-uvgreen-600 text-white',
      info: 'bg-uvblue-600 text-white',
      warn: 'bg-amber-500 text-white',
      error: 'bg-rose-600 text-white'
    };
    const el = document.createElement('div');
    el.className = `toast-item px-4 py-2.5 rounded-xl shadow-lg text-xs font-bold ${colors[type] || colors.info}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  },

  applyLoggedUser(user) {
    if (!user) return;
    appState.loggedUser = user;
    sessionStorage.setItem('dss_user', JSON.stringify(user));

    if (user.rol === 'Docente') appState.activeTeacherId = String(user.id);
    if (user.rol === 'Estudiante') appState.activeStudentId = String(user.id);
    if (user.rol === 'ServicioSocial') appState.activeSSId = String(user.id);

    const overlay = document.getElementById('login-overlay');
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.style.display = 'none';
    }

    const roleSelect = document.getElementById('role-selector');
    const targetRole = ROLE_TABS[user.rol] ? user.rol : appState.role;
    appState.role = targetRole;

    if (roleSelect) {
      roleSelect.value = targetRole;
      roleSelect.disabled = targetRole !== 'Admin';
    }

    const allowed = ROLE_TABS[targetRole].map(t => t.id);
    if (!allowed.includes(appState.activeTab)) {
      appState.activeTab = allowed[0];
    }

    this.persist();
    this.updateHeaderControls();
    this.renderNav();
    this.setTab(appState.activeTab);
    this.updateTopAlertBanner();
  },

  async handleLogin(e) {
    if (e) e.preventDefault();

    const loginOverlay = document.getElementById('login-overlay');
    const idInput =
      document.getElementById('login-identificador') ||
      document.getElementById('login-user') ||
      loginOverlay?.querySelector('input[type="text"], input[type="email"]');
    const passInput =
      document.getElementById('login-password') ||
      document.getElementById('login-pass') ||
      loginOverlay?.querySelector('input[type="password"]');

    const identificador = (idInput?.value || '').trim();
    const password = (passInput?.value || '').trim();

    if (!identificador || !password) {
      this.toast('Ingresa tu matrícula/correo y contraseña.', 'warn');
      return;
    }

    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identificador, password })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        this.toast(data.error || 'Credenciales incorrectas.', 'error');
        return;
      }

      await this.syncUsersFromDB();
      await this.syncAllFromDB({ silent: true });
      this.applyLoggedUser(data.user);
      this.toast(`Bienvenido, ${data.user.nombre}`, 'success');
    } catch (err) {
      console.error('Error en login:', err);
      this.toast('No se pudo conectar con el servidor para iniciar sesión.', 'error');
    }
  },

  logout() {
    sessionStorage.removeItem('dss_user');
    localStorage.removeItem('dss_user');
    appState.loggedUser = null;
    this.persist();

    const roleSelect = document.getElementById('role-selector');
    if (roleSelect) roleSelect.disabled = false;

    const overlay = document.getElementById('login-overlay');
    if (overlay) {
      overlay.classList.remove('hidden');
      overlay.style.display = '';
      const form = overlay.querySelector('form');
      if (form) form.reset();
    }

    this.toast('Sesión cerrada correctamente.', 'info');
  },

  changeRole(newRole) {
    appState.role = newRole;
    appState.topAlertDismissed = false;
    const allowed = ROLE_TABS[newRole].map(t => t.id);
    appState.activeTab = allowed[0];
    this.persist();
    this.updateHeaderControls();
    this.renderNav();
    this.setTab(appState.activeTab);
    this.updateTopAlertBanner();
    this.toast(`Perfil cambiado a ${newRole}`, 'info');
  },

  updateHeaderControls() {
    const isAdmin = appState.role === 'Admin';
    document.getElementById('btn-academic-report')?.classList.toggle('hidden', !isAdmin);
    document.getElementById('dss-status-pill')?.classList.toggle('hidden', !isAdmin);
  },

  renderNav() {
    const nav = document.getElementById('main-nav-tabs');
    const tabs = ROLE_TABS[appState.role] || [];
    const pendingTickets = appState.tickets.filter(t => t.estatus !== 'Finalizado').length;

    nav.innerHTML = tabs.map(t => `
      <button id="tab-btn-${t.id}" onclick="app.setTab('${t.id}')"
        class="tab-btn inline-flex items-center gap-2 ${appState.activeTab === t.id ? 'active' : ''}">
        <i data-lucide="${t.icon}" class="w-4 h-4 shrink-0"></i>
        <span>${t.label}</span>
        ${t.badge && pendingTickets > 0 ? `<span class="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white">${pendingTickets}</span>` : ''}
      </button>
    `).join('');

    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  setTab(tabId) {
    const allowed = ROLE_TABS[appState.role].map(t => t.id);
    if (!allowed.includes(tabId)) tabId = allowed[0];
    appState.activeTab = tabId;
    this.persist();

    document.querySelectorAll('.view-section').forEach(s => s.classList.add('hidden'));
    const target = document.getElementById(`view-${tabId}`);
    if (target) target.classList.remove('hidden');

    this.renderNav();

    if (clockInterval) {
      clearInterval(clockInterval);
      clockInterval = null;
    }

    const renderers = {
      dashboard: () => this.renderDashboard(),
      portal: () => this.renderPortal(),
      inventory: () => this.renderInventory(),
      simulator: () => this.renderSimulator(),
      olap: () => this.renderOlap(),
      tickets: () => this.renderTickets(),
      knowledge: () => this.renderKnowledge(),
      users: () => this.renderUsers(),
      decisions: () => this.renderDecisions(),
      'teacher-tickets': () => this.renderTeacherTickets(),
      'teacher-history': () => this.renderTeacherHistory(),
      profile: () => this.renderProfile()
    };

    if (['dashboard', 'portal', 'inventory', 'tickets', 'teacher-tickets', 'knowledge', 'teacher-history'].includes(tabId)) {
      this.syncAllFromDB({ silent: true }).then(() => {
        if (renderers[tabId]) renderers[tabId]();
        if (typeof lucide !== 'undefined') lucide.createIcons();
      });
    } else if (tabId === 'users') {
      this.syncUsersFromDB().then(() => {
        if (renderers[tabId]) renderers[tabId]();
        if (typeof lucide !== 'undefined') lucide.createIcons();
      });
    } else {
      if (renderers[tabId]) renderers[tabId]();
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }
  },

  updateTopAlertBanner() {
    const banner = document.getElementById('ss-top-alert-banner');
    const textEl = document.getElementById('ss-top-alert-text');
    const unattended = appState.tickets.filter(t => t.estatus === 'Sin atender');

    if (appState.role === 'ServicioSocial' && unattended.length > 0 && !appState.topAlertDismissed) {
      const latest = unattended[0];
      banner.classList.remove('hidden');
      textEl.innerHTML = `
        <i data-lucide="siren" class="w-4 h-4 inline-block align-text-bottom mr-1"></i>
        ¡NUEVO TICKET SIN ATENDER! (${unattended.length} pendiente${unattended.length > 1 ? 's' : ''}) —
        Folio <strong>${latest.id}</strong> en <strong>${latest.ubicacion}</strong>
        <span class="px-2 py-0.5 ml-1 rounded bg-white/20 text-[11px]">Creado por ${latest.creadoPor}</span>
      `;
    } else {
      banner.classList.add('hidden');
    }
  },

  dismissTopAlert() {
    appState.topAlertDismissed = true;
    this.updateTopAlertBanner();
  },

  // =========================================================================
  // 1. MONITOREO DE LABORATORIOS (KPIs/Gráfica solo Admin)
  // =========================================================================
  renderDashboard() {
    const root = document.getElementById('view-dashboard');
    const isAdmin = appState.role === 'Admin';
    const activePcs = appState.labs.flatMap(l => l.pcs.filter(p => p.status !== 'Baja'));
    const disp = activePcs.filter(p => p.status === 'Disponible').length;
    const ocup = activePcs.filter(p => p.status === 'Ocupada').length;
    const mant = activePcs.filter(p => p.status === 'Mantenimiento').length;
    const occPct = activePcs.length ? Math.round((ocup / activePcs.length) * 100) : 0;

    root.innerHTML = `
      <div class="space-y-5">
        ${isAdmin ? `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <p class="text-xs font-semibold text-slate-500">Equipos Activos Totales</p>
              <p class="text-2xl font-black text-uvblue-900 mt-1">${activePcs.length}</p>
              <p class="text-[11px] text-uvgreen-600 font-semibold mt-1">3 Centros de Cómputo FCA</p>
            </div>
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <p class="text-xs font-semibold text-slate-500">Disponibles Ahora</p>
              <p class="text-2xl font-black text-uvgreen-600 mt-1">${disp}</p>
              <p class="text-[11px] text-slate-400 mt-1">Listas para préstamo</p>
            </div>
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <p class="text-xs font-semibold text-slate-500">Ocupación Global</p>
              <p class="text-2xl font-black text-uvblue-600 mt-1">${occPct}%</p>
              <p class="text-[11px] text-slate-400 mt-1">${ocup} máquinas en uso</p>
            </div>
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <p class="text-xs font-semibold text-slate-500">En Mantenimiento</p>
                <p class="text-2xl font-black text-amber-500 mt-1">${mant}</p>
              </div>
              <button onclick="app.setTab('olap')" class="mt-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-uvblue-50 hover:bg-uvblue-100 text-uvblue-700 text-xs font-bold rounded-lg transition">
                <i data-lucide="box" class="w-3.5 h-3.5"></i>
                Abrir Cubo OLAP →
              </button>
            </div>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h2 class="text-sm font-bold text-uvblue-900 mb-3">Capacidad y Ocupación en Tiempo Real (Panel DSS)</h2>
            <div class="h-56"><canvas id="chart-lab-occupancy"></canvas></div>
          </div>
        ` : `
          <div class="bg-uvblue-50 border border-uvblue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-uvblue-900">Disponibilidad en Vivo — Centros de Cómputo FCA</h2>
              <p class="text-xs text-slate-600">Consulta el estado actual de los equipos en CC1, CC2 y CC3 antes de realizar tu solicitud.</p>
            </div>
            <button onclick="app.setTab('portal')" class="px-4 py-2 bg-uvblue-600 hover:bg-uvblue-700 text-white text-xs font-bold rounded-xl">
              Ir a Solicitar →
            </button>
          </div>
        `}

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          ${appState.labs.map(lab => {
            const visibles = lab.pcs.filter(p => p.status !== 'Baja');
            const labDisp = visibles.filter(p => p.status === 'Disponible').length;
            return `
              <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <div class="flex items-center justify-between mb-3">
                  <div>
                    <h3 class="font-bold text-uvblue-900">${lab.nombre}</h3>
                    <p class="text-[11px] text-slate-500">${lab.edificio}</p>
                  </div>
                  <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-uvgreen-100 text-uvgreen-800">
                    ${labDisp}/${visibles.length} libres
                  </span>
                </div>
                <div class="grid grid-cols-5 gap-2">
                  ${visibles.map(pc => {
                    const st = pc.status === 'Disponible'
                      ? 'bg-uvgreen-50 border-uvgreen-300 text-uvgreen-800'
                      : pc.status === 'Ocupada'
                        ? 'bg-uvblue-50 border-uvblue-300 text-uvblue-800'
                        : 'bg-amber-50 border-amber-300 text-amber-800';
                    return `
                      <div title="${pc.codigo} | ${pc.status}${pc.user ? ' - ' + pc.user : ''}"
                        class="pc-card p-2 rounded-xl border text-center ${st}">
                        <div class="text-[11px] font-black">PC${pc.numero}</div>
                        <div class="text-[9px] truncate">${pc.status === 'Disponible' ? 'Libre' : pc.status === 'Ocupada' ? 'Uso' : 'Mant.'}</div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    if (isAdmin) {
      ChartsDSS.renderDashboardChart(appState.labs);
    }
  },

  // =========================================================================
  // 2. PORTAL POR ROL (Admin: Liberación | Docente/Est: Solicitar | SS: Reportar)
  // =========================================================================
  renderPortal() {
    const root = document.getElementById('view-portal');

    if (appState.role === 'Admin') {
      root.innerHTML = `
        <div class="space-y-5">
          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h2 class="text-base font-bold text-uvblue-900 flex items-center gap-2">
              <i data-lucide="unlock" class="w-4 h-4 text-uvblue-600"></i>
              Liberación de 1 o Más Centros de Cómputo
            </h2>
            <p class="text-xs text-slate-500 mb-4 mt-1">Selecciona uno o varios centros para liberar todas las máquinas ocupadas de forma simultánea.</p>
            <div class="flex flex-wrap gap-3 items-center">
              ${appState.labs.map(l => `
                <label class="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold cursor-pointer">
                  <input type="checkbox" name="release-cc" value="${l.id}" class="accent-uvblue-600" />
                  ${l.id} (${l.pcs.filter(p => p.status === 'Ocupada').length} ocupadas)
                </label>
              `).join('')}
              <button onclick="app.adminReleaseSelectedCCs()" class="px-4 py-2 bg-uvgreen-600 hover:bg-uvgreen-700 text-white text-xs font-bold rounded-xl shadow-sm">
                Liberar CC Seleccionados
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            ${appState.labs.map(lab => {
              const occupied = lab.pcs.filter(p => p.status === 'Ocupada');
              return `
                <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                  <h3 class="font-bold text-sm text-uvblue-900 mb-3">${lab.nombre} — Liberar 1 Máquina</h3>
                  ${occupied.length === 0 ? `<p class="text-xs text-slate-400">Todas las máquinas operativas están libres.</p>` : `
                    <div class="space-y-2 max-h-64 overflow-y-auto">
                      ${occupied.map(pc => `
                        <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                          <div>
                            <div class="font-bold text-uvblue-900">${pc.codigo}</div>
                            <div class="text-[11px] text-slate-500">${pc.user || 'Sin usuario'} · ${pc.motivo || 'Uso general'}</div>
                          </div>
                          <button onclick="app.adminReleaseSinglePC('${lab.id}','${pc.id}')"
                            class="px-2.5 py-1 bg-uvblue-600 hover:bg-uvblue-700 text-white text-[11px] font-bold rounded-lg">
                            Liberar
                          </button>
                        </div>
                      `).join('')}
                    </div>
                  `}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
      return;
    }

    if (appState.role === 'ServicioSocial') {
      root.innerHTML = `
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm max-w-2xl mx-auto">
          <h2 class="text-base font-bold text-uvblue-900 mb-1 flex items-center gap-2">
            <i data-lucide="wrench" class="w-4 h-4 text-amber-600"></i>
            Reportar Desperfecto o Detalle en Equipo
          </h2>
          <p class="text-xs text-slate-500 mb-4">Al registrar un desperfecto, la máquina pasará a estatus <strong>Mantenimiento</strong> y se creará automáticamente un folio en Tickets de Incidentes.</p>
          <form onsubmit="app.ssReportFault(event)" class="space-y-4 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="font-bold text-slate-700 block mb-1">Centro de Cómputo</label>
                <select id="ss-fault-cc" onchange="app.populateFaultPCs()" class="w-full p-2.5 border border-slate-300 rounded-xl">
                  ${appState.labs.map(l => `<option value="${l.id}">${l.nombre}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="font-bold text-slate-700 block mb-1">Equipo (Código)</label>
                <select id="ss-fault-pc" class="w-full p-2.5 border border-slate-300 rounded-xl"></select>
              </div>
            </div>
            <div>
              <label class="font-bold text-slate-700 block mb-1">Descripción del desperfecto</label>
              <textarea id="ss-fault-desc" required rows="3" placeholder="Ej. Monitor parpadea, falta mouse, no enciende..."
                class="w-full p-2.5 border border-slate-300 rounded-xl"></textarea>
            </div>
            <button type="submit" class="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl shadow-sm">
              Registrar Desperfecto y Crear Ticket
            </button>
          </form>
        </div>
      `;
      this.populateFaultPCs();
      return;
    }

    // Docente o Estudiante
    const isTeacher = appState.role === 'Docente';
    const loggedId = appState.loggedUser?.id ? String(appState.loggedUser.id) : null;
    const myActiveReservations = (appState.reservacionesActivas || []).filter(
      r => loggedId && String(r.usuario_id) === loggedId
    );
    const studentBlocked = !isTeacher && myActiveReservations.length >= 1;

    root.innerHTML = `
      <div class="space-y-5">
        ${myActiveReservations.length > 0 ? `
          <div class="bg-white p-5 rounded-2xl border-2 border-uvblue-200 shadow-sm space-y-3">
            <h2 class="text-sm font-bold text-uvblue-900 flex items-center gap-2">
              <i data-lucide="monitor-check" class="w-4 h-4 text-uvblue-600"></i>
              Mis Reservaciones Activas (${myActiveReservations.length})
            </h2>
            <div class="space-y-2">
              ${myActiveReservations.map(r => `
                <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-uvblue-50/70 border border-uvblue-200 text-xs">
                  <div>
                    <div class="font-bold text-uvblue-900">
                      ${r.tipo_reserva === 'Individual' ? (r.codigo_inventario || `Equipo #${r.equipo_id}`) : `Centro Completo: ${r.centro_id}`}
                      <span class="ml-1 px-2 py-0.5 rounded-full bg-uvblue-100 text-uvblue-800 text-[10px]">${r.centro_id}</span>
                    </div>
                    <div class="text-[11px] text-slate-600 mt-0.5">
                      Motivo: ${r.motivo} · Inicio: ${r.fecha_inicio}
                      ${r.credencial_archivo ? ` · <a href="/uploads/credenciales/${r.credencial_archivo}" target="_blank" class="text-uvblue-700 font-bold underline">Ver credencial</a>` : ''}
                    </div>
                  </div>
                  <button type="button" onclick="app.userReleaseReservation('${r.id}')"
                    class="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg shadow-sm">
                    Liberar ${r.tipo_reserva === 'Individual' ? 'mi equipo' : 'centro'}
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div>
              <h2 class="text-base font-bold text-uvblue-900 flex items-center gap-2">
                <i data-lucide="${isTeacher ? 'calendar' : 'laptop'}" class="w-4 h-4 text-uvblue-600"></i>
                ${isTeacher ? 'Solicitar 1 Máquina o 1+ Centros de Cómputo' : 'Solicitar 1 Máquina Disponible'}
              </h2>
              <p class="text-xs text-slate-500 mt-0.5">Completa tus datos institucionales, adjunta tu credencial UV y elige el motivo de uso.</p>
            </div>

            ${studentBlocked ? `
              <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                Como estudiante solo puedes tener <strong>1 máquina reservada a la vez</strong>. Libera tu equipo actual arriba para solicitar otro.
              </div>
            ` : ''}

            <form onsubmit="app.submitReservation(event)" class="space-y-3 text-xs ${studentBlocked ? 'opacity-60 pointer-events-none' : ''}">
              ${isTeacher ? `
                <div class="p-3 bg-uvblue-50 rounded-xl border border-uvblue-200">
                  <label class="font-bold text-uvblue-900 block mb-1.5">Tipo de Solicitud</label>
                  <div class="flex gap-4">
                    <label class="flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input type="radio" name="res-mode" value="single" checked onchange="app.toggleResMode(this.value)" /> 1 Sola Máquina
                    </label>
                    <label class="flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input type="radio" name="res-mode" value="multi-cc" onchange="app.toggleResMode(this.value)" /> 1 o más Centros de Cómputo
                    </label>
                  </div>
                </div>
              ` : ''}

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="font-bold text-slate-700 block mb-1">Nombre Completo</label>
                  <input id="res-name" required value="${appState.loggedUser?.nombre || (isTeacher ? 'Dra. Patricia Morales Reyes' : 'Ariel López Avendaño')}"
                    class="w-full p-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label class="font-bold text-slate-700 block mb-1">Matrícula / Personal UV</label>
                  <input id="res-id" required value="${appState.loggedUser?.matricula || (isTeacher ? 'P-20811' : 'S22014001')}"
                    class="w-full p-2.5 border border-slate-300 rounded-xl" />
                </div>
              </div>

              <div id="res-single-box" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="font-bold text-slate-700 block mb-1">Centro de Cómputo</label>
                  <select id="res-cc" onchange="app.populateAvailablePCs()" class="w-full p-2.5 border border-slate-300 rounded-xl">
                    ${appState.labs.map(l => `<option value="${l.id}">${l.nombre}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="font-bold text-slate-700 block mb-1">Máquina Disponible</label>
                  <select id="res-pc" class="w-full p-2.5 border border-slate-300 rounded-xl"></select>
                </div>
              </div>

              <div id="res-multi-box" class="hidden p-3 bg-slate-50 rounded-xl border border-slate-200">
                <label class="font-bold text-slate-700 block mb-2">Selecciona 1 o más Centros de Cómputo</label>
                <div class="flex flex-wrap gap-3">
                  ${appState.labs.map(l => `
                    <label class="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold cursor-pointer">
                      <input type="checkbox" name="res-multi-cc" value="${l.id}" class="accent-uvblue-600" />
                      ${l.id} (${l.pcs.filter(p => p.status === 'Disponible').length} libres)
                    </label>
                  `).join('')}
                </div>
              </div>

              <div>
                <label class="font-bold text-slate-700 block mb-1">Motivo de uso</label>
                <select id="res-motivo" onchange="app.toggleOtherMotivo(this.value)" class="w-full p-2.5 border border-slate-300 rounded-xl">
                  <option value="Clase práctica">Clase práctica</option>
                  <option value="Examen / Evaluación">Examen / Evaluación</option>
                  <option value="Práctica de software (CONTPAQi / SPSS / SQL)">Práctica de software (CONTPAQi / SPSS / SQL)</option>
                  <option value="Investigación / Proyecto">Investigación / Proyecto</option>
                  <option value="Otro">Otro motivo</option>
                </select>
              </div>

              <div id="res-motivo-otro-box" class="hidden">
                <label class="font-bold text-uvblue-800 block mb-1">Especifica el motivo</label>
                <input id="res-motivo-otro" placeholder="Describe el motivo personalizado..." class="w-full p-2.5 border border-uvblue-300 rounded-xl bg-uvblue-50/40" />
              </div>

              <div>
                <label for="res-credencial" class="font-bold text-slate-700 block mb-1">
                  Foto o captura de Credencial UV (PNG / JPG / WEBP)
                </label>
                <input id="res-credencial" type="file" accept="image/png,image/jpeg,image/webp" required
                  class="w-full p-2 border border-slate-300 rounded-xl bg-slate-50 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-uvblue-600 file:text-white file:font-bold file:cursor-pointer" />
              </div>

              <button type="submit" ${studentBlocked ? 'disabled' : ''}
                class="w-full py-2.5 bg-uvblue-600 hover:bg-uvblue-700 disabled:bg-slate-300 text-white font-bold rounded-xl shadow-sm">
                Confirmar Solicitud
              </button>
            </form>
          </div>

          <!-- Anexo Mantenimiento Preventivo sin requerir ayuda inmediata -->
          <div class="bg-white p-5 rounded-2xl border border-uvgreen-200 shadow-sm space-y-3">
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 text-[10px] font-bold rounded-full bg-uvgreen-100 text-uvgreen-800">MANTENIMIENTO PREVENTIVO</span>
            </div>
            <h3 class="text-base font-bold text-uvblue-900">Anexo: Condiciones en las que encontré el equipo / salón</h3>
            <p class="text-xs text-slate-500">
              Si <strong>no requieres ayuda inmediata</strong>, pero notaste cables en mal estado, equipo desconectado o algún detalle, repórtalo aquí para que el Administrador y Servicio Social le den mantenimiento preventivo.
            </p>
            <form onsubmit="app.submitPreventiveReport(event)" class="space-y-3 text-xs">
              <div>
                <label class="font-bold text-slate-700 block mb-1">Ubicación / Equipo</label>
                <input id="prev-ubicacion" required placeholder="Ej. CC1 - PC08 o Aula 204" class="w-full p-2.5 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label class="font-bold text-slate-700 block mb-1">Condiciones encontradas</label>
                <textarea id="prev-desc" required rows="4" placeholder="Ej. Cable de monitor flojo, proyector descalibrado, teclado sucio..."
                  class="w-full p-2.5 border border-slate-300 rounded-xl"></textarea>
              </div>
              <button type="submit" class="w-full py-2.5 bg-uvgreen-600 hover:bg-uvgreen-700 text-white font-bold rounded-xl shadow-sm">
                Enviar Reporte Preventivo
              </button>
            </form>
          </div>
        </div>
      </div>
    `;
    this.populateAvailablePCs();
  },

  populateFaultPCs() {
    const ccId = document.getElementById('ss-fault-cc')?.value;
    const select = document.getElementById('ss-fault-pc');
    if (!select) return;
    const lab = appState.labs.find(l => l.id === ccId);
    select.innerHTML = lab.pcs.filter(p => p.status !== 'Baja').map(p =>
      `<option value="${p.id}">${p.codigo} (${p.status})</option>`
    ).join('');
  },

  async ssReportFault(e) {
    e.preventDefault();
    const ccId = document.getElementById('ss-fault-cc').value;
    const pcId = document.getElementById('ss-fault-pc').value;
    const desc = document.getElementById('ss-fault-desc').value.trim();
    const lab = appState.labs.find(l => String(l.id) === String(ccId));
    const pc = lab?.pcs.find(p => String(p.id) === String(pcId));
    if (!pc) return;

    const creadoPorId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;
    if (!creadoPorId) {
      return this.toast('Inicia sesión nuevamente para reportar desperfectos.', 'error');
    }

    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ubicacion: `${lab.id} - ${pc.codigo}`,
          equipo_id: Number(pc.id),
          categoria: 'Computadora / PC',
          creado_por_id: creadoPorId,
          rol_creador: 'ServicioSocial',
          docente_solicitante: appState.loggedUser.nombre || 'Servicio Social',
          importancia: 'Media',
          descripcion: desc
        })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo registrar el desperfecto en MySQL.', 'error');
      }

      e.target.reset();
      await this.syncAllFromDB({ silent: true });
      this.updateTopAlertBanner();
      this.renderNav();
      this.renderPortal();
      this.toast(`Desperfecto registrado y folio ${data.folio} creado en MySQL.`, 'warn');
    } catch (err) {
      console.error('Error al reportar desperfecto:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  populateAvailablePCs() {
    const ccId = document.getElementById('res-cc')?.value;
    const select = document.getElementById('res-pc');
    if (!select) return;
    const lab = appState.labs.find(l => l.id === ccId);
    const libres = lab.pcs.filter(p => p.status === 'Disponible');
    select.innerHTML = libres.length
      ? libres.map(p => `<option value="${p.id}">${p.codigo}${p.marca ? ` — ${p.marca}` : ''}</option>`).join('')
      : `<option value="">Sin equipos disponibles</option>`;
  },

  toggleResMode(mode) {
    document.getElementById('res-single-box').classList.toggle('hidden', mode === 'multi-cc');
    document.getElementById('res-multi-box').classList.toggle('hidden', mode !== 'multi-cc');
  },

  toggleOtherMotivo(val) {
    const box = document.getElementById('res-motivo-otro-box');
    const input = document.getElementById('res-motivo-otro');
    const isOther = val === 'Otro';
    box.classList.toggle('hidden', !isOther);
    input.required = isOther;
  },

  async submitReservation(e) {
    e.preventDefault();

    const usuarioId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;
    if (!usuarioId) {
      return this.toast('Inicia sesión nuevamente para registrar tu solicitud.', 'error');
    }

    const fileInput = document.getElementById('res-credencial');
    const credencialFile = fileInput?.files?.[0];
    if (!credencialFile) {
      return this.toast('Adjunta una foto o captura de tu credencial UV.', 'warn');
    }

    let motivo = document.getElementById('res-motivo').value;
    if (motivo === 'Otro') {
      motivo = document.getElementById('res-motivo-otro').value.trim() || 'Otro motivo';
    }

    const mode = document.querySelector('input[name="res-mode"]:checked')?.value || 'single';
    const formData = new FormData();
    formData.append('usuario_id', String(usuarioId));
    formData.append('motivo', motivo);
    formData.append('credencial', credencialFile);

    if (mode === 'multi-cc') {
      const checked = [...document.querySelectorAll('input[name="res-multi-cc"]:checked')].map(c => c.value);
      if (!checked.length) {
        return this.toast('Selecciona al menos un Centro de Cómputo.', 'warn');
      }
      formData.append('tipo_reserva', 'CentroCompleto');
      checked.forEach(cid => formData.append('centros_ids', cid));
    } else {
      const pcId = document.getElementById('res-pc').value;
      if (!pcId) {
        return this.toast('No hay máquinas disponibles en este centro.', 'error');
      }
      formData.append('tipo_reserva', 'Individual');
      formData.append('equipo_id', String(pcId));
    }

    try {
      const res = await fetch('/api/reservaciones', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo registrar la reservación en MySQL.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderPortal();
      this.toast(data.message || 'Reservación registrada correctamente en MySQL.', 'success');
    } catch (err) {
      console.error('Error al registrar reservación:', err);
      this.toast('No se pudo conectar con Flask para registrar la reservación.', 'error');
    }
  },

  async userReleaseReservation(reservaId) {
    const usuarioId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;
    if (!usuarioId) {
      return this.toast('Inicia sesión nuevamente para liberar tu equipo.', 'error');
    }

    try {
      const res = await fetch(`/api/reservaciones/${encodeURIComponent(reservaId)}/liberar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id: usuarioId })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo liberar tu reservación.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderPortal();
      this.toast(data.message || 'Reservación liberada correctamente.', 'success');
    } catch (err) {
      console.error('Error al liberar reservación:', err);
      this.toast('No se pudo conectar con Flask para liberar tu equipo.', 'error');
    }
  },

  async submitPreventiveReport(e) {
    e.preventDefault();
    const reportadoPorId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;
    if (!reportadoPorId) return this.toast('Inicia sesión nuevamente.', 'error');

    const ubicacion = document.getElementById('prev-ubicacion').value.trim();
    const condiciones = document.getElementById('prev-desc').value.trim();

    try {
      const res = await fetch('/api/preventivos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ubicacion, condiciones, reportado_por_id: reportadoPorId })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return this.toast(data.error || 'No se pudo enviar el reporte.', 'error');

      e.target.reset();
      await this.syncAllFromDB({ silent: true });
      this.toast(`Reporte preventivo ${data.folio} guardado en MySQL.`, 'success');
    } catch (err) {
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async resolvePreventive(id) {
    const p = appState.preventiveReports.find(x => String(x.id) === String(id));
    if (!p) return;
    const atendidoPorId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;

    try {
      const res = await fetch(`/api/preventivos/${encodeURIComponent(p.dbId)}/atender`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ atendido_por_id: atendidoPorId })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return this.toast(data.error || 'No se pudo actualizar.', 'error');

      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.toast(`Reporte preventivo ${p.id} marcado como atendido.`, 'success');
    } catch (err) {
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async teacherSendPreventiveOnly() {
    const reportadoPorId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;
    if (!reportadoPorId) return this.toast('Inicia sesión nuevamente.', 'error');

    const ubicacion = document.getElementById('doc-tkt-ubic').value.trim() || 'Aula FCA';
    const condiciones = `PC: ${document.getElementById('cond-pc').value}, Proyector: ${document.getElementById('cond-proy').value}, Cables: ${document.getElementById('cond-cables').value}. ${document.getElementById('cond-notas').value}`;

    try {
      const res = await fetch('/api/preventivos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ubicacion, condiciones, reportado_por_id: reportadoPorId })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return this.toast(data.error || 'No se pudo guardar el reporte.', 'error');

      await this.syncAllFromDB({ silent: true });
      this.toast(`Reporte preventivo ${data.folio} registrado en MySQL.`, 'success');
    } catch (err) {
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async saveKnowledge(e) {
    e.preventDefault();
    const creadoPorId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;
    if (!creadoPorId) return this.toast('Inicia sesión nuevamente.', 'error');

    const payload = {
      categoria: document.getElementById('kb-cat').value,
      titulo: document.getElementById('kb-titulo').value.trim(),
      ocurrencia_previa: document.getElementById('kb-ocurrencia').value.trim(),
      solucion_aplicada: document.getElementById('kb-solucion').value.trim(),
      sugerencias_paso_a_paso: document.getElementById('kb-sugerencias').value.trim(),
      creado_por_id: creadoPorId
    };

    try {
      const res = await fetch('/api/historico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return this.toast(data.error || 'No se pudo guardar en el histórico.', 'error');

      e.target.reset();
      await this.syncAllFromDB({ silent: true });
      this.renderKnowledge();
      this.toast('Registro guardado en MySQL.', 'success');
    } catch (err) {
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async deleteKnowledge(id) {
    const kb = appState.knowledgeBase.find(k => String(k.id) === String(id));
    if (!kb || !confirm(`¿Eliminar "${kb.titulo}" del histórico?`)) return;

    try {
      const res = await fetch(`/api/historico/${encodeURIComponent(kb.dbId)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return this.toast(data.error || 'No se pudo eliminar.', 'error');

      await this.syncAllFromDB({ silent: true });
      this.renderKnowledge();
      this.toast('Registro eliminado del histórico.', 'warn');
    } catch (err) {
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async saveMyProfile(e) {
    e.preventDefault();
    const user = this.getActiveProfileUser();
    if (!user) return;

    const seccion = document.getElementById('prof-seccion').value.trim();
    const horario = document.getElementById('prof-horario').value.trim();
    const pass = document.getElementById('prof-pass').value;
    const passConfirm = document.getElementById('prof-pass-confirm').value;

    if (pass || passConfirm) {
      if (pass.length < 8) return this.toast('La contraseña debe tener al menos 8 caracteres.', 'warn');
      if (pass !== passConfirm) return this.toast('Las contraseñas no coinciden.', 'error');
    }

    try {
      const res = await fetch(`/api/perfil/${encodeURIComponent(user.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seccion, horario, password: pass })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return this.toast(data.error || 'No se pudo actualizar el perfil.', 'error');

      user.seccion = seccion;
      user.horario = horario;
      if (appState.loggedUser && String(appState.loggedUser.id) === String(user.id)) {
        appState.loggedUser.seccion = seccion;
        appState.loggedUser.horario = horario;
        sessionStorage.setItem('dss_user', JSON.stringify(appState.loggedUser));
      }
      this.persist();
      this.renderProfile();
      this.toast('Perfil actualizado en MySQL.', 'success');
    } catch (err) {
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async adminReleaseSinglePC(ccId, pcId) {
    const liberadoPor = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;

    try {
      const res = await fetch(`/api/reservaciones/liberar-equipo/${encodeURIComponent(pcId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ liberado_por: liberadoPor })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo liberar el equipo.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderPortal();
      this.toast(data.message || 'Equipo liberado correctamente.', 'success');
    } catch (err) {
      console.error('Error al liberar equipo:', err);
      this.toast('No se pudo conectar con Flask para liberar el equipo.', 'error');
    }
  },

  async adminReleaseSelectedCCs() {
    const checked = [...document.querySelectorAll('input[name="release-cc"]:checked')].map(c => c.value);
    if (!checked.length) {
      return this.toast('Selecciona al menos un centro para liberar.', 'warn');
    }

    const liberadoPor = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;

    try {
      const res = await fetch('/api/reservaciones/liberar-centros', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          centros_ids: checked,
          liberado_por: liberadoPor
        })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudieron liberar los centros seleccionados.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderPortal();
      this.toast(data.message || 'Centros liberados correctamente.', 'success');
    } catch (err) {
      console.error('Error al liberar centros:', err);
      this.toast('No se pudo conectar con Flask para liberar los centros.', 'error');
    }
  },

  // =========================================================================
  // 3. INVENTARIO DE EQUIPOS (Separado de Liberación — Exclusivo Admin)
  // =========================================================================
  getFilteredInventoryItems() {
    const search = (appState.invSearch || '').trim().toLowerCase();
    const filterCC = appState.invFilterCC || 'Todos';
    const filterStatus = appState.invFilterStatus || 'Todos';

    const allItems = appState.labs.flatMap(lab =>
      lab.pcs.map(pc => ({ labId: String(lab.id), pc }))
    );

    const filtered = allItems.filter(({ labId, pc }) => {
      if (filterCC !== 'Todos' && labId !== filterCC) return false;
      if (filterStatus !== 'Todos' && pc.status !== filterStatus) return false;

      if (search) {
        const haystack = [
          pc.codigo || '',
          String(pc.numero ?? ''),
          `pc${pc.numero ?? ''}`,
          pc.marca || '',
          pc.ram || ''
        ].join(' ').toLowerCase();

        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    return { filtered, total: allItems.length };
  },

  renderInventoryTableRows(items) {
    if (!items.length) {
      return `
        <tr>
          <td colspan="7" class="p-6 text-center text-slate-400">
            No se encontraron equipos con los criterios de búsqueda y filtros actuales.
          </td>
        </tr>
      `;
    }

    return items.map(({ labId, pc }) => `
      <tr class="${pc.status === 'Baja' ? 'bg-slate-50 opacity-60' : ''}">
        <td class="p-2.5 font-bold">${labId}</td>
        <td class="p-2.5">${pc.numero}</td>
        <td class="p-2.5 font-mono font-bold text-uvblue-700">${pc.codigo}</td>
        <td class="p-2.5">${pc.marca || 'Sin especificar'}</td>
        <td class="p-2.5">${pc.ram || 'Sin especificar'}</td>
        <td class="p-2.5">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
            pc.status === 'Disponible' ? 'bg-uvgreen-100 text-uvgreen-800' :
            pc.status === 'Ocupada' ? 'bg-uvblue-100 text-uvblue-800' :
            pc.status === 'Mantenimiento' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-600'
          }">${pc.status}</span>
        </td>
        <td class="p-2.5 text-right whitespace-nowrap space-x-1">
          <button onclick="app.editInventoryPC('${labId}','${pc.id}')"
            class="px-2.5 py-1.5 bg-uvblue-100 text-uvblue-800 rounded-lg font-bold">
            Editar
          </button>
          <button onclick="app.togglePCBaja('${labId}','${pc.id}')"
            class="px-2.5 py-1.5 bg-amber-100 text-amber-800 rounded-lg font-bold"
            ${pc.status === 'Ocupada' ? 'disabled title="Libera el equipo antes de darlo de baja"' : ''}>
            ${pc.status === 'Baja' ? 'Reactivar' : 'Dar de Baja'}
          </button>
        </td>
      </tr>
    `).join('');
  },

  updateInventoryTable() {
    const tbody = document.getElementById('inv-table-body');
    const counter = document.getElementById('inv-results-count');
    const clearBtn = document.getElementById('inv-clear-filters-btn');
    if (!tbody) return;

    const { filtered, total } = this.getFilteredInventoryItems();
    tbody.innerHTML = this.renderInventoryTableRows(filtered);

    if (counter) {
      counter.textContent = `Mostrando ${filtered.length} de ${total} equipos`;
    }

    if (clearBtn) {
      const hasActiveFilters = Boolean(
        (appState.invSearch || '').trim() ||
        (appState.invFilterCC && appState.invFilterCC !== 'Todos') ||
        (appState.invFilterStatus && appState.invFilterStatus !== 'Todos')
      );
      clearBtn.classList.toggle('hidden', !hasActiveFilters);
    }
  },

  setInventorySearch(value) {
    appState.invSearch = value;
    this.updateInventoryTable();
  },

  setInventoryFilterCC(value) {
    appState.invFilterCC = value;
    this.updateInventoryTable();
  },

  setInventoryFilterStatus(value) {
    appState.invFilterStatus = value;
    this.updateInventoryTable();
  },

  clearInventoryFilters() {
    appState.invSearch = '';
    appState.invFilterCC = 'Todos';
    appState.invFilterStatus = 'Todos';

    const searchInput = document.getElementById('inv-search-input');
    const ccSelect = document.getElementById('inv-filter-cc');
    const statusSelect = document.getElementById('inv-filter-status');

    if (searchInput) searchInput.value = '';
    if (ccSelect) ccSelect.value = 'Todos';
    if (statusSelect) statusSelect.value = 'Todos';

    this.updateInventoryTable();
  },

  renderInventory() {
    const root = document.getElementById('view-inventory');
    if (!root) return;

    if (typeof appState.invSearch !== 'string') appState.invSearch = '';
    if (!appState.invFilterCC) appState.invFilterCC = 'Todos';
    if (!appState.invFilterStatus) appState.invFilterStatus = 'Todos';

    const editingId = appState.editingPcTarget
      ? String(appState.editingPcTarget)
      : null;
    const editingPc = editingId
      ? appState.labs.flatMap(l => l.pcs).find(p => String(p.id) === editingId)
      : null;
    const editingLab = editingPc
      ? appState.labs.find(l => l.pcs.some(p => String(p.id) === editingId))
      : null;

    const statusOptions = ['Disponible', 'Ocupada', 'Mantenimiento', 'Baja'];
    const { filtered, total } = this.getFilteredInventoryItems();
    const hasActiveFilters = Boolean(
      appState.invSearch.trim() ||
      appState.invFilterCC !== 'Todos' ||
      appState.invFilterStatus !== 'Todos'
    );

    root.innerHTML = `
      <div class="space-y-5">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          ${appState.labs.map(lab => {
            const activas = lab.pcs.filter(p => p.status !== 'Baja').length;
            return `
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                <h3 class="font-bold text-sm text-uvblue-900">${lab.nombre}</h3>
                <p class="text-[11px] text-slate-500 mt-1">
                  ${activas} activos · ${lab.pcs.length} registrados en MySQL
                </p>
              </div>
            `;
          }).join('')}
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 class="font-bold text-sm text-uvblue-900 flex items-center gap-2">
              <i data-lucide="${editingPc ? 'pencil' : 'plus-circle'}" class="w-4 h-4 text-uvgreen-600"></i>
              ${editingPc ? 'Editar datos del equipo' : 'Registrar nuevo equipo'}
            </h3>
            ${editingPc ? '<span class="text-[11px] font-bold text-uvblue-700">Modo edición</span>' : ''}
          </div>

          <form onsubmit="app.saveInventoryPC(event)" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label for="inv-cc" class="block font-bold text-slate-600 mb-1">Centro de Cómputo</label>
              <select id="inv-cc" required class="w-full p-2 border border-slate-300 rounded-xl">
                ${appState.labs.map(l => `
                  <option value="${l.id}" ${editingLab?.id === l.id ? 'selected' : ''}>${l.id}</option>
                `).join('')}
              </select>
            </div>
            <div>
              <label for="inv-numero" class="block font-bold text-slate-600 mb-1">Número de máquina</label>
              <input id="inv-numero" type="number" min="1" step="1" required
                value="${editingPc?.numero ?? (Math.max(0, ...appState.labs.flatMap(l => l.pcs.map(p => Number(p.numero) || 0))) + 1)}"
                class="w-full p-2 border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label for="inv-codigo" class="block font-bold text-slate-600 mb-1">Código de inventario</label>
              <input id="inv-codigo" required maxlength="40"
                value="${editingPc?.codigo || ''}"
                placeholder="UV-FCA-CC1-025" class="w-full p-2 border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label for="inv-marca" class="block font-bold text-slate-600 mb-1">Marca / Modelo</label>
              <input id="inv-marca" maxlength="100"
                value="${editingPc?.marca || ''}"
                placeholder="Ej. Dell OptiPlex" class="w-full p-2 border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label for="inv-ram" class="block font-bold text-slate-600 mb-1">Memoria RAM</label>
              <input id="inv-ram" maxlength="20"
                value="${editingPc?.ram || ''}"
                placeholder="Ej. 16 GB" class="w-full p-2 border border-slate-300 rounded-xl" />
            </div>
            <div>
              <label for="inv-estatus" class="block font-bold text-slate-600 mb-1">Estatus</label>
              <select id="inv-estatus" required class="w-full p-2 border border-slate-300 rounded-xl">
                ${statusOptions.map(st => `
                  <option value="${st}" ${(editingPc?.status || 'Disponible') === st ? 'selected' : ''}>${st}</option>
                `).join('')}
              </select>
            </div>
            <div class="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2">
              <button type="submit" class="px-5 py-2.5 bg-uvgreen-600 hover:bg-uvgreen-700 text-white font-bold rounded-xl">
                ${editingPc ? 'Guardar modificaciones' : 'Registrar equipo en MySQL'}
              </button>
              ${editingPc ? `
                <button type="button" onclick="app.cancelInventoryEdit()"
                  class="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">
                  Cancelar edición
                </button>
              ` : ''}
            </div>
          </form>
          <p class="text-[11px] text-slate-400 mt-3">
            Marca/modelo y RAM pueden dejarse vacíos mientras se confirma el inventario físico.
          </p>
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-bold text-sm text-uvblue-900">Catálogo General de Equipos</h3>
            <div class="flex items-center gap-3">
              <span id="inv-results-count" class="text-[11px] font-bold text-slate-500">
                Mostrando ${filtered.length} de ${total} equipos
              </span>
              <button type="button" onclick="app.exportInventoryExcel()"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-uvgreen-600 hover:bg-uvgreen-700 text-white text-xs font-bold rounded-lg shadow-sm transition">
                <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i>
                Exportar Excel
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div class="sm:col-span-2">
              <label for="inv-search-input" class="block font-bold text-slate-600 mb-1">Buscar equipo</label>
              <div class="relative">
                <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                <input id="inv-search-input" type="text"
                  value="${appState.invSearch.replace(/"/g, '&quot;')}"
                  oninput="app.setInventorySearch(this.value)"
                  placeholder="Código, número, marca/modelo o RAM..."
                  class="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-uvblue-500 outline-none" />
              </div>
            </div>

            <div>
              <label for="inv-filter-cc" class="block font-bold text-slate-600 mb-1">Centro de Cómputo</label>
              <select id="inv-filter-cc" onchange="app.setInventoryFilterCC(this.value)"
                class="w-full p-2 border border-slate-300 rounded-xl bg-white font-semibold">
                <option value="Todos" ${appState.invFilterCC === 'Todos' ? 'selected' : ''}>Todos</option>
                ${appState.labs.map(l => `
                  <option value="${l.id}" ${appState.invFilterCC === l.id ? 'selected' : ''}>${l.id}</option>
                `).join('')}
              </select>
            </div>

            <div>
              <label for="inv-filter-status" class="block font-bold text-slate-600 mb-1">Estatus</label>
              <div class="flex gap-2">
                <select id="inv-filter-status" onchange="app.setInventoryFilterStatus(this.value)"
                  class="flex-1 p-2 border border-slate-300 rounded-xl bg-white font-semibold">
                  <option value="Todos" ${appState.invFilterStatus === 'Todos' ? 'selected' : ''}>Todos</option>
                  ${statusOptions.map(st => `
                    <option value="${st}" ${appState.invFilterStatus === st ? 'selected' : ''}>${st}</option>
                  `).join('')}
                </select>
                <button id="inv-clear-filters-btn" type="button" onclick="app.clearInventoryFilters()"
                  title="Limpiar filtros"
                  class="${hasActiveFilters ? '' : 'hidden'} px-2.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl inline-flex items-center">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left">
              <thead class="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th class="p-2.5">CC</th>
                  <th class="p-2.5">Número</th>
                  <th class="p-2.5">Código Inventario</th>
                  <th class="p-2.5">Modelo</th>
                  <th class="p-2.5">RAM</th>
                  <th class="p-2.5">Estatus</th>
                  <th class="p-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody id="inv-table-body" class="divide-y divide-slate-100">
                ${this.renderInventoryTableRows(filtered)}
              </tbody>
            </table>
          </div>
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-bold text-sm text-uvblue-900 flex items-center gap-2">
              <i data-lucide="history" class="w-4 h-4 text-uvblue-600"></i>
              Historial de Modificaciones del Inventario
            </h3>
            <button type="button" onclick="app.loadInventoryHistory()"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              Actualizar
            </button>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left">
              <thead class="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th class="p-2.5">Fecha y Hora</th>
                  <th class="p-2.5">Equipo</th>
                  <th class="p-2.5">Movimiento</th>
                  <th class="p-2.5">Valor Anterior</th>
                  <th class="p-2.5">Valor Nuevo</th>
                  <th class="p-2.5">Administrador</th>
                </tr>
              </thead>
              <tbody id="inv-history-body" class="divide-y divide-slate-100">
                <tr>
                  <td colspan="6" class="p-4 text-center text-slate-400">Cargando historial desde MySQL...</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    if (typeof lucide !== 'undefined') lucide.createIcons();
    this.loadInventoryHistory();
  },

  updateLabCapacity(ccId) {
    const newCount = parseInt(document.getElementById(`cc-count-${ccId}`).value, 10);
    if (isNaN(newCount) || newCount < 1 || newCount > 60) return this.toast('Ingresa un número entre 1 y 60.', 'warn');
    const lab = appState.labs.find(l => l.id === ccId);
    while (lab.pcs.length < newCount) {
      const n = lab.pcs.length + 1;
      lab.pcs.push({
        id: `${ccId}-PC${n}-${Date.now()}`,
        codigo: `UV-FCA-${ccId}-${String(n).padStart(3, '0')}`,
        numero: n,
        marca: 'Dell OptiPlex 7090',
        ram: '16 GB',
        status: 'Disponible',
        user: null,
        motivo: ''
      });
    }
    if (lab.pcs.length > newCount) {
      lab.pcs = lab.pcs.slice(0, newCount);
    }
    this.persist();
    this.renderInventory();
    this.toast(`Capacidad de ${ccId} actualizada a ${newCount} equipos.`, 'success');
  },

  editInventoryPC(ccId, pcId) {
    const lab = appState.labs.find(l => String(l.id) === String(ccId));
    const pc = lab?.pcs.find(p => String(p.id) === String(pcId));
    if (!pc) return this.toast('No se encontró el equipo seleccionado.', 'error');

    appState.editingPcTarget = String(pc.id);
    this.renderInventory();
    document.getElementById('inv-codigo')?.focus();
  },

  cancelInventoryEdit() {
    appState.editingPcTarget = null;
    this.renderInventory();
  },

  async saveInventoryPC(e) {
    e.preventDefault();

    const ccId = document.getElementById('inv-cc').value.trim();
    const numero = Number(document.getElementById('inv-numero').value);
    const codigo = document.getElementById('inv-codigo').value.trim().toUpperCase();
    const marca = document.getElementById('inv-marca').value.trim();
    const ram = document.getElementById('inv-ram').value.trim();
    const estatus = document.getElementById('inv-estatus').value;
    const editingId = appState.editingPcTarget;

    if (!ccId || !codigo || !Number.isInteger(numero) || numero < 1) {
      return this.toast('Verifica el centro, código y número de máquina.', 'warn');
    }

    const payload = {
      centro_id: ccId,
      codigo_inventario: codigo,
      numero_maquina: numero,
      marca_modelo: marca,
      ram,
      estatus,
      usuario_id: appState.loggedUser?.id ? Number(appState.loggedUser.id) : null
    };

    try {
      const url = editingId
        ? `/api/equipos/${encodeURIComponent(editingId)}`
        : '/api/equipos';
      const method = editingId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No fue posible guardar el equipo en MySQL.', 'error');
      }

      appState.editingPcTarget = null;
      const sincronizado = await this.syncAllFromDB({ silent: true });
      this.renderInventory();

      if (!sincronizado) {
        return this.toast('El cambio se guardó en MySQL, pero no se pudo refrescar la lista. Recarga la vista.', 'warn');
      }

      this.toast(
        editingId ? 'Datos del equipo actualizados en MySQL.' : 'Equipo registrado correctamente en MySQL.',
        'success'
      );

    } catch (err) {
      console.error('Error al guardar equipo:', err);
      this.toast('No se pudo conectar con Flask para guardar el equipo.', 'error');
    }
  },

  async togglePCBaja(ccId, pcId) {
    const lab = appState.labs.find(l => String(l.id) === String(ccId));
    const pc = lab?.pcs.find(p => String(p.id) === String(pcId));
    if (!pc) return;

    if (pc.status === 'Ocupada') {
      return this.toast('Primero libera el equipo antes de darlo de baja.', 'warn');
    }

    const nuevoEstatus = pc.status === 'Baja' ? 'Disponible' : 'Baja';
    const payload = {
      centro_id: String(lab.id),
      codigo_inventario: pc.codigo,
      numero_maquina: Number(pc.numero),
      marca_modelo: pc.marca || '',
      ram: pc.ram || '',
      estatus: nuevoEstatus,
      usuario_id: appState.loggedUser?.id ? Number(appState.loggedUser.id) : null
    };

    try {
      const res = await fetch(`/api/equipos/${encodeURIComponent(pc.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No fue posible actualizar el estatus.', 'error');
      }

      const sincronizado = await this.syncAllFromDB({ silent: true });
      this.renderInventory();
      if (!sincronizado) {
        return this.toast('El estatus se guardó, pero no se pudo refrescar la lista. Recarga la vista.', 'warn');
      }
      this.toast(`Estatus de ${pc.codigo} actualizado a ${nuevoEstatus}.`, 'success');

    } catch (err) {
      console.error('Error al cambiar estatus del equipo:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async loadInventoryHistory() {
    const tbody = document.getElementById('inv-history-body');
    if (!tbody) return;

    try {
      const res = await fetch('/api/equipos/historial');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Error al cargar historial');
      }

      const rows = data.historial || [];
      if (!rows.length) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" class="p-4 text-center text-slate-400">
              Aún no hay movimientos registrados en el historial.
            </td>
          </tr>
        `;
        return;
      }

      const badgeClass = {
        Alta: 'bg-uvgreen-100 text-uvgreen-800',
        Edicion: 'bg-uvblue-100 text-uvblue-800',
        CambioEstatus: 'bg-amber-100 text-amber-800'
      };

      tbody.innerHTML = rows.map(item => `
        <tr>
          <td class="p-2.5 whitespace-nowrap font-mono text-[11px] text-slate-600">${item.fecha_movimiento}</td>
          <td class="p-2.5 whitespace-nowrap">
            <span class="font-bold text-uvblue-900">${item.codigo_inventario}</span>
            <span class="text-[10px] text-slate-400 ml-1">(${item.centro_id})</span>
          </td>
          <td class="p-2.5 whitespace-nowrap">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass[item.tipo_movimiento] || 'bg-slate-100 text-slate-700'}">
              ${item.tipo_movimiento === 'CambioEstatus' ? 'Cambio de Estatus' : item.tipo_movimiento}
            </span>
          </td>
          <td class="p-2.5 text-slate-500">${item.valor_anterior || '—'}</td>
          <td class="p-2.5 font-semibold text-slate-800">${item.valor_nuevo}</td>
          <td class="p-2.5 whitespace-nowrap">${item.usuario_nombre}</td>
        </tr>
      `).join('');
    } catch (err) {
      console.error('Error al cargar historial de inventario:', err);
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="p-4 text-center text-rose-600">
            No se pudo cargar el historial desde MySQL.
          </td>
        </tr>
      `;
    }
  },

  async exportInventoryExcel() {
    try {
      this.toast('Generando archivo Excel...', 'info');
      const res = await fetch('/api/equipos/exportar-excel');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'No se pudo generar el archivo Excel.');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Inventario_DSS_FCA_UV_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      this.toast('Inventario exportado a Excel correctamente.', 'success');
    } catch (err) {
      console.error('Error al exportar Excel:', err);
      this.toast(err.message || 'Error al exportar el inventario.', 'error');
    }
  },

  // =========================================================================
  // 4. SIMULADOR DE DEMANDA (What-If)
  // =========================================================================
  renderSimulator() {
    const root = document.getElementById('view-simulator');
    const totalActive = appState.labs.flatMap(l => l.pcs.filter(p => p.status !== 'Baja')).length;
    const s = appState.simulator;
    const effectiveCap = Math.round(totalActive * (1 - s.maintenancePct / 100));
    const projectedDemand = s.extraGroups * s.avgStudents;
    const deficit = projectedDemand - effectiveCap;

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h2 class="text-base font-bold text-uvblue-900 flex items-center gap-2">
            <i data-lucide="trending-up" class="w-4 h-4 text-uvblue-600"></i>
            Simulador What-If de Demanda Académica
          </h2>
          <div class="space-y-3 text-xs">
            <div>
              <div class="flex justify-between font-bold mb-1">
                <span>Grupos simultáneos esperados</span><span class="text-uvblue-700">${s.extraGroups} grupos</span>
              </div>
              <input type="range" min="1" max="6" value="${s.extraGroups}" oninput="app.updateSim('extraGroups', this.value)" class="w-full accent-uvblue-600" />
            </div>
            <div>
              <div class="flex justify-between font-bold mb-1">
                <span>Promedio de estudiantes por grupo</span><span class="text-uvblue-700">${s.avgStudents} alumnos</span>
              </div>
              <input type="range" min="10" max="40" value="${s.avgStudents}" oninput="app.updateSim('avgStudents', this.value)" class="w-full accent-uvblue-600" />
            </div>
            <div>
              <div class="flex justify-between font-bold mb-1">
                <span>Porcentaje estimado en mantenimiento</span><span class="text-amber-600">${s.maintenancePct}%</span>
              </div>
              <input type="range" min="0" max="35" value="${s.maintenancePct}" oninput="app.updateSim('maintenancePct', this.value)" class="w-full accent-amber-500" />
            </div>
          </div>

          <div class="p-4 rounded-xl ${deficit > 0 ? 'bg-rose-50 border border-rose-200 text-rose-800' : 'bg-uvgreen-50 border border-uvgreen-200 text-uvgreen-800'} text-xs">
            <strong>Dictamen DSS:</strong>
            ${deficit > 0
              ? `Saturación proyectada: faltan <strong>${deficit} equipos</strong>. Recomendación: escalonar horarios o habilitar equipos en reserva.`
              : `Capacidad suficiente: sobran <strong>${Math.abs(deficit)} equipos</strong> operativos para absorber la demanda.`}
          </div>
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <h3 class="text-sm font-bold text-uvblue-900 mb-3">Comparativa Capacidad vs. Demanda</h3>
          <div class="h-64"><canvas id="chart-simulator"></canvas></div>
        </div>
      </div>
    `;
    ChartsDSS.renderSimulatorChart(effectiveCap, projectedDemand);
  },

  updateSim(key, val) {
    appState.simulator[key] = Number(val);
    this.persist();
    this.renderSimulator();
  },

  // =========================================================================
  // 5. CUBO OLAP INTERACTIVO 3D
  // =========================================================================
  renderOlap() {
    const root = document.getElementById('view-olap');
    const o = appState.olap;
    const filtered = o.facts.filter(f =>
      o.diceCCs.includes(f.cc) &&
      (o.sliceTurno === 'Todos' || f.turno === o.sliceTurno)
    );

    const rowKey = o.rowsDim;
    const colKey = o.colsDim === 'periodo' ? (o.granularity === 'Mes' ? 'mes' : 'periodo') : o.colsDim;

    const rowLabels = [...new Set(filtered.map(f => f[rowKey]))];
    const colLabels = [...new Set(filtered.map(f => f[colKey]))];
    const matrix = {};
    let grandTotal = 0;

    rowLabels.forEach(r => { matrix[r] = {}; colLabels.forEach(c => matrix[r][c] = 0); });
    filtered.forEach(f => {
      const val = f[o.metric];
      matrix[f[rowKey]][f[colKey]] += val;
      grandTotal += val;
    });

    const colTotals = {};
    colLabels.forEach(c => {
      colTotals[c] = rowLabels.reduce((acc, r) => acc + (matrix[r][c] || 0), 0);
    });

    root.innerHTML = `
      <div class="space-y-5">
        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-3 text-xs">
          <div>
            <label class="font-bold text-slate-500 block">Métrica</label>
            <select onchange="app.setOlapMetric(this.value)" class="p-1.5 border border-slate-300 rounded-lg font-bold">
              <option value="horasUso" ${o.metric === 'horasUso' ? 'selected' : ''}>Horas de Uso</option>
              <option value="incidentes" ${o.metric === 'incidentes' ? 'selected' : ''}>Incidentes</option>
            </select>
          </div>
          <div>
            <label class="font-bold text-slate-500 block">Slice (Turno)</label>
            <select onchange="app.setOlapSlice(this.value)" class="p-1.5 border border-slate-300 rounded-lg font-bold">
              <option value="Todos" ${o.sliceTurno === 'Todos' ? 'selected' : ''}>Todos</option>
              <option value="Matutino" ${o.sliceTurno === 'Matutino' ? 'selected' : ''}>Matutino</option>
              <option value="Vespertino" ${o.sliceTurno === 'Vespertino' ? 'selected' : ''}>Vespertino</option>
            </select>
          </div>
          <button onclick="app.pivotOlap()" class="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 bg-uvblue-600 text-white font-bold rounded-lg">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
            Pivot (Rotar Ejes)
          </button>
          <button onclick="app.toggleOlapGranularity()" class="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 bg-uvgreen-600 text-white font-bold rounded-lg">
            <i data-lucide="search" class="w-3.5 h-3.5"></i>
            ${o.granularity === 'Bimestre' ? 'Drill-Down (Mes)' : 'Roll-Up (Bimestre)'}
          </button>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h3 class="text-sm font-bold text-uvblue-900 mb-2 flex items-center gap-2">
              <i data-lucide="box" class="w-4 h-4 text-uvblue-600"></i>
              Cubo OLAP 3D Isométrico
            </h3>
            ${ChartsDSS.renderOlapCubeSVG(o, grandTotal)}
          </div>
          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h3 class="text-sm font-bold text-uvblue-900 mb-2">Gráfica Multidimensional Apilada</h3>
            <div class="h-60"><canvas id="chart-olap"></canvas></div>
          </div>
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <h3 class="text-sm font-bold text-uvblue-900 mb-3">Tabla Dinámica OLAP con Totales Marginales</h3>
          <table class="w-full text-xs text-center border-collapse">
            <thead>
              <tr class="bg-uvblue-900 text-white">
                <th class="p-2.5 text-left uppercase">${rowKey} \\ ${colKey}</th>
                ${colLabels.map(c => `<th class="p-2.5">${c}</th>`).join('')}
                <th class="p-2.5 bg-uvblue-800">Total Fila</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              ${rowLabels.map(r => {
                const rowSum = colLabels.reduce((acc, c) => acc + (matrix[r][c] || 0), 0);
                return `
                  <tr>
                    <td class="p-2.5 text-left font-bold bg-slate-50">${r}</td>
                    ${colLabels.map(c => `<td class="p-2.5 font-semibold">${matrix[r][c]}</td>`).join('')}
                    <td class="p-2.5 font-black bg-uvblue-50 text-uvblue-900">${rowSum}</td>
                  </tr>
                `;
              }).join('')}
              <tr class="bg-uvgreen-50 font-black text-uvgreen-900">
                <td class="p-2.5 text-left">Total Columna</td>
                ${colLabels.map(c => `<td class="p-2.5">${colTotals[c]}</td>`).join('')}
                <td class="p-2.5 bg-uvgreen-600 text-white">${grandTotal}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    ChartsDSS.renderOlapChart(rowLabels, colLabels, matrix);
  },

  setOlapMetric(m) { appState.olap.metric = m; this.persist(); this.renderOlap(); },
  setOlapSlice(t) { appState.olap.sliceTurno = (appState.olap.sliceTurno === t && t !== 'Todos') ? 'Todos' : t; this.persist(); this.renderOlap(); },
  toggleOlapCC(cc) {
    const list = appState.olap.diceCCs;
    if (list.includes(cc) && list.length > 1) appState.olap.diceCCs = list.filter(x => x !== cc);
    else if (!list.includes(cc)) appState.olap.diceCCs.push(cc);
    this.persist(); this.renderOlap();
  },
  toggleOlapGranularity() {
    appState.olap.granularity = appState.olap.granularity === 'Bimestre' ? 'Mes' : 'Bimestre';
    this.persist(); this.renderOlap();
  },
  pivotOlap() {
    const tmp = appState.olap.rowsDim;
    appState.olap.rowsDim = appState.olap.colsDim;
    appState.olap.colsDim = tmp;
    this.persist(); this.renderOlap();
  },

  // =========================================================================
  // 6. TICKETS DE INCIDENTES (Comunicación Admin <-> Servicio Social)
  // =========================================================================
  getTicketPriorityScore(t) {
    const imp = t.importancia === 'Alta' ? 100 : t.importancia === 'Media' ? 50 : 20;
    const parts = (t.horaReporte || '09:00').split(':').map(Number);
    const mins = (parts[0] || 9) * 60 + (parts[1] || 0);
    return imp + Math.max(0, 1440 - mins) / 100;
  },

  getSSProductivity() {
    const ssUsers = appState.users.filter(u => u.rol === 'ServicioSocial');
    return ssUsers.map(u => {
      const attended = appState.tickets.filter(t => t.atendidoPor === u.nombre && (t.estatus === 'Finalizado' || t.estatus === 'Atendido (Por validar)')).length;
      return { ...u, attended };
    }).sort((a, b) => b.attended - a.attended);
  },

  renderTickets() {
    const root = document.getElementById('view-tickets');
    const isAdmin = appState.role === 'Admin';
    const ssUsers = appState.users.filter(u => u.rol === 'ServicioSocial');
    const sortedTickets = [...appState.tickets].sort((a, b) => this.getTicketPriorityScore(b) - this.getTicketPriorityScore(a));
    const activeTickets = sortedTickets.filter(t => t.estatus !== 'Finalizado');
    const toValidate = sortedTickets.filter(t => t.estatus === 'Atendido (Por validar)');
    const topSuggested = activeTickets.slice(0, 2);
    const productivity = this.getSSProductivity();
    const topWorker = productivity[0];

    const dayMood = activeTickets.length === 0
      ? 'muy tranquilo <i data-lucide="smile" class="w-4 h-4 inline-block align-text-bottom text-uvgreen-600"></i>'
      : activeTickets.length <= 2
        ? 'ligero <i data-lucide="thumbs-up" class="w-4 h-4 inline-block align-text-bottom text-uvblue-600"></i>'
        : activeTickets.length <= 4
          ? 'movido <i data-lucide="zap" class="w-4 h-4 inline-block align-text-bottom text-amber-500"></i>'
          : 'muy pesado <i data-lucide="flame" class="w-4 h-4 inline-block align-text-bottom text-rose-600"></i>';

    const activeSSUser = ssUsers.find(u => u.id === appState.activeSSId) || ssUsers[0];
    const isCurrentSSLeader = activeSSUser && topWorker && topWorker.attended > 0 && activeSSUser.id === topWorker.id;

    root.innerHTML = `
      <div class="space-y-5">
        ${!isAdmin ? `
          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div>
              <span class="px-2.5 py-0.5 rounded-full bg-uvblue-100 text-uvblue-800 text-[11px] font-bold">PANEL SERVICIO SOCIAL</span>
              <h2 class="text-lg font-black text-uvblue-900 mt-1">El día está ${dayMood} (${activeTickets.length} tickets activos)</h2>
            </div>
            <div class="text-xs">
              <label class="font-bold text-slate-500 block mb-1">Tu sesión de Servicio Social:</label>
              <select onchange="app.setActiveSS(this.value)" class="p-2 border border-slate-300 rounded-xl font-bold text-uvblue-900">
                ${ssUsers.map(u => `<option value="${u.id}" ${activeSSUser?.id === u.id ? 'selected' : ''}>${u.nombre} (${u.seccion || u.horario || 'Sin horario'})</option>`).join('')}
              </select>
            </div>
          </div>

          ${isCurrentSSLeader ? `
            <div class="bg-gradient-to-r from-uvgreen-600 to-emerald-500 text-white p-4 rounded-2xl shadow-md flex items-center gap-3">
              <i data-lucide="trophy" class="w-7 h-7 shrink-0 text-amber-200"></i>
              <div>
                <h3 class="font-black text-sm">¡Excelente trabajo, ${activeSSUser.nombre}! Eres el líder de productividad</h3>
                <p class="text-xs text-emerald-50">Llevas <strong>${topWorker.attended} tickets atendidos</strong>. ¡Sigue manteniendo esa increíble racha de apoyo en la FCA!</p>
              </div>
            </div>
          ` : ''}
        ` : ''}

        <div class="bg-uvblue-900 text-white p-4 rounded-2xl shadow-sm">
          <h3 class="text-xs font-bold uppercase tracking-wider text-uvblue-200 mb-2 flex items-center gap-2">
            <i data-lucide="bot" class="w-4 h-4 text-uvblue-200 shrink-0"></i>
            Sugerencia DSS de Prioridad (Hora Reporte + Hora Creación + Importancia)
          </h3>
          ${topSuggested.length === 0 ? `<p class="text-xs text-uvblue-100">Sin tickets pendientes por priorizar.</p>` : `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${topSuggested.map((t, idx) => `
                <div class="bg-white/10 p-3 rounded-xl border border-white/15 text-xs">
                  <div class="flex justify-between font-bold">
                    <span>#${idx + 1} Prioridad: ${t.id} — ${t.ubicacion}</span>
                    <span class="px-2 py-0.5 rounded bg-amber-400 text-slate-900 text-[10px]">${t.importancia}</span>
                  </div>
                  <p class="text-uvblue-100 mt-1">${t.descripcion}</p>
                  <p class="text-[10px] text-uvblue-200 mt-1">Reporte: ${t.horaReporte} · Creación: ${t.horaCreacion} · Estatus: ${t.estatus}</p>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        ${isAdmin ? `
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div class="lg:col-span-2 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
              <h3 class="text-sm font-bold text-uvblue-900 mb-2 flex items-center gap-2">
                <i data-lucide="clock" class="w-4 h-4 text-uvblue-600"></i>
                Personal de Servicio Social Registrado
              </h3>
              <table class="w-full text-xs text-left">
                <thead class="bg-slate-50 text-slate-500">
                  <tr><th class="p-2">Nombre Completo</th><th class="p-2">Matrícula</th><th class="p-2">Sección / Horario</th></tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${ssUsers.map(u => `<tr><td class="p-2 font-bold">${u.nombre}</td><td class="p-2 font-mono">${u.matricula}</td><td class="p-2">${u.seccion || u.horario || '—'}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
            <div class="bg-uvblue-900 text-white p-5 rounded-2xl shadow-sm flex flex-col items-center justify-center text-center">
              <span class="text-xs uppercase tracking-widest text-uvblue-200 font-bold">Hora Actual FCA - UV</span>
              <div id="live-clock-display" class="text-4xl font-black font-mono mt-2 tracking-wider">--:--:--</div>
            </div>
          </div>

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h3 class="text-sm font-bold text-uvblue-900 mb-3 flex items-center gap-2">
              <i data-lucide="trophy" class="w-4 h-4 text-amber-500"></i>
              Racha de Productividad — Servicio Social
            </h3>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              ${productivity.map((u, idx) => `
                <div class="p-3.5 rounded-xl border ${idx === 0 && u.attended > 0 ? 'bg-amber-50 border-amber-300 ring-2 ring-amber-200' : 'bg-slate-50 border-slate-200'} text-xs">
                  <div class="flex items-center justify-between">
                    <span class="font-bold text-uvblue-900 inline-flex items-center gap-1">
                      ${idx === 0 && u.attended > 0 ? '<i data-lucide="medal" class="w-4 h-4 text-amber-500"></i> Más Proactivo' : `#${idx + 1}`}
                    </span>
                    <span class="px-2 py-0.5 rounded-full bg-uvgreen-600 text-white font-bold">${u.attended} tickets</span>
                  </div>
                  <div class="font-bold mt-1">${u.nombre}</div>
                  <div class="text-[11px] text-slate-500">${u.matricula} · ${u.seccion || u.horario || '—'}</div>
                </div>
              `).join('')}
            </div>
          </div>

          ${toValidate.length > 0 ? `
            <div class="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl space-y-2">
              <h3 class="text-sm font-bold text-emerald-900 flex items-center gap-2">
                <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600"></i>
                Tickets Atendidos por Servicio Social (Pendientes de Finalizar)
              </h3>
              ${toValidate.map(t => `
                <div class="bg-white p-3 rounded-xl border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div class="font-bold text-uvblue-900">${t.id} · ${t.ubicacion} <span class="text-emerald-700">(Atendió: ${t.atendidoPor} a las ${t.horaAtencion})</span></div>
                    <p class="text-slate-600 mt-0.5"><strong>Trabajo realizado:</strong> ${t.trabajoRealizado}</p>
                  </div>
                  <div class="flex gap-2">
                    <button onclick="app.adminFinalizeTicket('${t.id}')" class="px-3 py-1.5 bg-uvgreen-600 text-white font-bold rounded-lg">Finalizar</button>
                    <button onclick="app.adminReturnTicket('${t.id}')" class="px-3 py-1.5 bg-amber-500 text-white font-bold rounded-lg">Devolver</button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h3 class="text-sm font-bold text-uvblue-900 mb-3 flex items-center gap-2">
              <i data-lucide="plus-circle" class="w-4 h-4 text-uvblue-600"></i>
              Crear Nuevo Ticket de Incidencia
            </h3>
            <form onsubmit="app.adminCreateTicket(event)" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <input id="adm-tkt-ubic" required placeholder="Salón o CC (ej. Aula 205)" class="p-2 border border-slate-300 rounded-xl" />
              <input id="adm-tkt-doc" required placeholder="Docente solicitante" class="p-2 border border-slate-300 rounded-xl" />
              <select id="adm-tkt-imp" class="p-2 border border-slate-300 rounded-xl font-bold">
                <option value="Alta">Importancia: Alta</option>
                <option value="Media" selected>Importancia: Media</option>
                <option value="Baja">Importancia: Baja</option>
              </select>
              <input id="adm-tkt-hrep" type="time" value="${this.getNowHHMM()}" class="p-2 border border-slate-300 rounded-xl" />
              <input id="adm-tkt-desc" required placeholder="Descripción del asunto" class="p-2 border border-slate-300 rounded-xl" />
              <input id="adm-tkt-msg" placeholder="Mensaje para Servicio Social (opcional)" class="p-2 border border-slate-300 rounded-xl" />
              <button type="submit" class="sm:col-span-2 lg:col-span-3 py-2 bg-uvblue-600 hover:bg-uvblue-700 text-white font-bold rounded-xl">
                Crear Ticket y Notificar a Servicio Social
              </button>
            </form>
          </div>
        ` : ''}

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <h3 class="text-sm font-bold text-uvblue-900 flex items-center gap-2">
            <i data-lucide="clipboard-list" class="w-4 h-4 text-uvblue-600"></i>
            Listado de Tickets (Ordenados por Importancia)
          </h3>
          ${sortedTickets.map(t => `
            <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-black text-uvblue-900">${t.id}</span>
                  <span class="font-bold">${t.ubicacion}</span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${t.creadoPor === 'Docente' ? 'bg-purple-100 text-purple-800' : 'bg-uvblue-100 text-uvblue-800'}">
                    Creado por ${t.creadoPor}
                  </span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${t.importancia === 'Alta' ? 'bg-rose-100 text-rose-700' : t.importancia === 'Media' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-700'}">
                    ${t.importancia}
                  </span>
                </div>
                <span class="px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                  t.estatus === 'Finalizado' ? 'bg-uvgreen-100 text-uvgreen-800' :
                  t.estatus === 'Atendiendo' ? 'bg-sky-100 text-sky-800' :
                  t.estatus === 'Atendido (Por validar)' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }">${t.estatus}</span>
              </div>
              <p class="text-slate-700"><strong>Asunto:</strong> ${t.descripcion}</p>
              <p class="text-[11px] text-slate-500">Solicita: ${t.docente} · Hora Reporte: ${t.horaReporte} · Hora Creación: ${t.horaCreacion} ${t.atendidoPor ? `· Atiende: <strong>${t.atendidoPor}</strong>` : ''}</p>
              ${t.mensajeAdmin ? `<p class="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900"><strong>Nota Admin para Servicio Social:</strong> ${t.mensajeAdmin}</p>` : ''}

              ${isAdmin ? `
                <div class="flex flex-wrap gap-2 pt-1">
                  <input id="note-${t.id}" value="${t.mensajeAdmin || ''}" placeholder="Añadir nota/leyenda para Servicio Social..."
                    class="flex-1 min-w-[200px] p-1.5 border border-slate-300 rounded-lg bg-white" />
                  <button onclick="app.adminSaveTicketNote('${t.id}')" class="px-3 py-1.5 bg-uvblue-600 text-white font-bold rounded-lg">Guardar Nota</button>
                  <button onclick="app.deleteTicket('${t.id}')" class="px-3 py-1.5 bg-rose-100 text-rose-700 font-bold rounded-lg">Eliminar</button>
                </div>
              ` : (t.estatus !== 'Finalizado' && t.estatus !== 'Atendido (Por validar)') ? `
                <div class="flex flex-wrap gap-2 pt-1 items-center">
                  ${t.estatus === 'Sin atender' ? `
                    <button onclick="app.ssTakeTicket('${t.id}')" class="px-3 py-1.5 bg-uvblue-600 text-white font-bold rounded-lg">
                      Tomar Ticket (Atendiendo)
                    </button>
                  ` : `
                    <input id="work-${t.id}" placeholder="Describe el trabajo realizado..." class="flex-1 min-w-[200px] p-1.5 border border-slate-300 rounded-lg bg-white" />
                    <button onclick="app.ssMarkAttended('${t.id}')" class="px-3 py-1.5 bg-uvgreen-600 text-white font-bold rounded-lg">
                      Reportar como Atendido
                    </button>
                  `}
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>

        <div class="bg-white p-5 rounded-2xl border border-uvgreen-200 shadow-sm space-y-2">
          <h3 class="text-sm font-bold text-uvgreen-800 flex items-center gap-2">
            <i data-lucide="hammer" class="w-4 h-4 text-uvgreen-600"></i>
            Mantenimiento Preventivo — Condiciones Reportadas (Sin Urgencia)
          </h3>
          ${appState.preventiveReports.length === 0 ? `<p class="text-xs text-slate-400">Sin reportes preventivos.</p>` : appState.preventiveReports.map(p => `
            <div class="p-3 rounded-xl bg-uvgreen-50/50 border border-uvgreen-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span class="font-bold text-uvblue-900">${p.id} · ${p.ubicacion}</span>
                <span class="text-slate-500">(${p.fechaHora} - ${p.reportadoPor})</span>
                <p class="text-slate-700">${p.condiciones}</p>
              </div>
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-full bg-white border font-bold text-[10px]">${p.estatus}</span>
                ${p.estatus !== 'Atendido' ? `<button onclick="app.resolvePreventive('${p.id}')" class="px-2.5 py-1 bg-uvgreen-600 text-white font-bold rounded-lg">Marcar Atendido</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    if (isAdmin) {
      const updateClock = () => {
        const el = document.getElementById('live-clock-display');
        if (el) el.textContent = new Date().toLocaleTimeString('es-MX', { hour12: false });
      };
      updateClock();
      clockInterval = setInterval(updateClock, 1000);
    }
  },

  setActiveSS(id) { appState.activeSSId = id; this.persist(); this.renderTickets(); },

  async adminCreateTicket(e) {
    e.preventDefault();
    const creadoPorId = appState.loggedUser?.id ? Number(appState.loggedUser.id) : null;
    if (!creadoPorId) {
      return this.toast('Inicia sesión nuevamente para crear tickets.', 'error');
    }

    const payload = {
      ubicacion: document.getElementById('adm-tkt-ubic').value.trim(),
      categoria: 'General',
      creado_por_id: creadoPorId,
      rol_creador: 'Admin',
      docente_solicitante: document.getElementById('adm-tkt-doc').value.trim(),
      importancia: document.getElementById('adm-tkt-imp').value,
      hora_reporte: document.getElementById('adm-tkt-hrep').value || this.getNowHHMM(),
      descripcion: document.getElementById('adm-tkt-desc').value.trim(),
      mensaje_admin: document.getElementById('adm-tkt-msg').value.trim()
    };

    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo crear el ticket en MySQL.', 'error');
      }

      e.target.reset();
      appState.topAlertDismissed = false;
      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.renderNav();
      this.toast(`Ticket ${data.folio} creado y guardado en MySQL.`, 'success');
    } catch (err) {
      console.error('Error al crear ticket:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async adminSaveTicketNote(id) {
    const t = appState.tickets.find(x => String(x.id) === String(id));
    if (!t) return;
    const mensaje_admin = document.getElementById(`note-${t.id}`).value.trim();

    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(t.dbId)}/nota`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mensaje_admin })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo guardar la nota.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.toast(`Nota guardada en ${t.id}.`, 'info');
    } catch (err) {
      console.error('Error al guardar nota:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async deleteTicket(id) {
    const t = appState.tickets.find(x => String(x.id) === String(id));
    if (!t || !confirm(`¿Eliminar el ticket ${t.id}?`)) return;

    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(t.dbId)}`, {
        method: 'DELETE'
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo eliminar el ticket.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.renderNav();
      this.toast(`Ticket ${t.id} eliminado de MySQL.`, 'warn');
    } catch (err) {
      console.error('Error al eliminar ticket:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async ssTakeTicket(id) {
    const ssUsers = appState.users.filter(u => u.rol === 'ServicioSocial');
    const activeSS =
      (appState.loggedUser?.rol === 'ServicioSocial' ? appState.loggedUser : null) ||
      ssUsers.find(u => String(u.id) === String(appState.activeSSId)) ||
      ssUsers[0];
    const t = appState.tickets.find(x => String(x.id) === String(id));
    if (!t || !activeSS) return;

    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(t.dbId)}/tomar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ atendido_por_id: Number(activeSS.id) })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo tomar el ticket.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.updateTopAlertBanner();
      this.toast(`Has tomado el ticket ${t.id}.`, 'info');
    } catch (err) {
      console.error('Error al tomar ticket:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async ssMarkAttended(id) {
    const t = appState.tickets.find(x => String(x.id) === String(id));
    if (!t) return;
    const work = document.getElementById(`work-${t.id}`)?.value.trim();
    if (!work) return this.toast('Describe el trabajo realizado antes de enviar.', 'warn');

    const ssUsers = appState.users.filter(u => u.rol === 'ServicioSocial');
    const activeSS =
      (appState.loggedUser?.rol === 'ServicioSocial' ? appState.loggedUser : null) ||
      ssUsers.find(u => String(u.id) === String(appState.activeSSId)) ||
      ssUsers[0];

    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(t.dbId)}/atender`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trabajo_realizado: work,
          atendido_por_id: activeSS ? Number(activeSS.id) : null
        })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo reportar el ticket como atendido.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.toast(`Ticket ${t.id} enviado al Administrador para validación.`, 'success');
    } catch (err) {
      console.error('Error al marcar ticket atendido:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async adminFinalizeTicket(id) {
    const t = appState.tickets.find(x => String(x.id) === String(id));
    if (!t) return;

    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(t.dbId)}/validar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'finalizar' })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo finalizar el ticket.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.renderNav();
      this.toast(`Ticket ${t.id} finalizado en MySQL.`, 'success');
    } catch (err) {
      console.error('Error al finalizar ticket:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async adminReturnTicket(id) {
    const t = appState.tickets.find(x => String(x.id) === String(id));
    if (!t) return;

    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(t.dbId)}/validar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'devolver' })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo devolver el ticket.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderTickets();
      this.toast(`Ticket ${t.id} devuelto a Servicio Social.`, 'warn');
    } catch (err) {
      console.error('Error al devolver ticket:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  // =========================================================================
  // 7. HISTÓRICO Y SOLUCIONES (ADMIN)
  // =========================================================================
  renderKnowledge() {
    const root = document.getElementById('view-knowledge');
    root.innerHTML = `
      <div class="space-y-5">
        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <h2 class="text-base font-bold text-uvblue-900 mb-1 flex items-center gap-2">
            <i data-lucide="book-open" class="w-4 h-4 text-uvblue-600"></i>
            Base de Conocimiento e Histórico de Incidencias
          </h2>
          <p class="text-xs text-slate-500 mb-4">Todo lo que registres aquí aparecerá automáticamente en el asistente Liz / Lucio y en el módulo Histórico de los Docentes.</p>
          <form onsubmit="app.saveKnowledge(event)" class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <select id="kb-cat" class="p-2 border border-slate-300 rounded-xl font-bold">
              <option>Proyector / HDMI</option>
              <option>Computadora / PC</option>
              <option>Audio / Bocinas</option>
              <option>Software / Licencias</option>
              <option>Red / Internet</option>
              <option>Cables / Energía</option>
            </select>
            <input id="kb-titulo" required placeholder="Título del problema frecuente" class="p-2 border border-slate-300 rounded-xl" />
            <input id="kb-ocurrencia" required placeholder="¿Qué ocurrió anteriormente?" class="p-2 border border-slate-300 rounded-xl" />
            <input id="kb-solucion" required placeholder="¿Cómo se solucionó?" class="p-2 border border-slate-300 rounded-xl" />
            <textarea id="kb-sugerencias" required rows="2" placeholder="Sugerencias paso a paso para el docente (una por línea)"
              class="md:col-span-2 p-2 border border-slate-300 rounded-xl"></textarea>
            <button type="submit" class="md:col-span-2 py-2 bg-uvblue-600 hover:bg-uvblue-700 text-white font-bold rounded-xl">
              Guardar en Histórico
            </button>
          </form>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${appState.knowledgeBase.map(kb => `
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-xs space-y-2">
              <div class="flex justify-between items-start gap-2">
                <span class="px-2 py-0.5 rounded-full bg-uvgreen-100 text-uvgreen-800 font-bold text-[10px]">${kb.categoria}</span>
                <button onclick="app.deleteKnowledge('${kb.id}')" class="text-rose-600 font-bold hover:underline">Eliminar</button>
              </div>
              <h3 class="font-bold text-sm text-uvblue-900">${kb.titulo}</h3>
              <p class="text-slate-600"><strong>Caso previo:</strong> ${kb.ocurrenciaPrevia}</p>
              <p class="text-slate-600"><strong>Solución:</strong> ${kb.solucionAplicada}</p>
              <ul class="list-disc pl-4 text-slate-700 space-y-0.5">
                ${kb.sugerencias.map(s => `<li>${s}</li>`).join('')}
              </ul>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  // =========================================================================
  // 8. GESTIÓN DE USUARIOS (CRUD Exclusivo Admin — Género Liz/Lucio)
  // =========================================================================
  renderUsers() {
    const root = document.getElementById('view-users');
    root.innerHTML = `
      <div class="space-y-5">
        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <h2 class="text-base font-bold text-uvblue-900 mb-3 flex items-center gap-2">
            <i data-lucide="users" class="w-4 h-4 text-uvblue-600"></i>
            Alta de Usuarios
          </h2>

          <form onsubmit="app.saveUser(event)" class="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <select id="u-rol" class="w-full p-2.5 border border-slate-300 rounded-xl bg-white font-semibold text-slate-700">
              <option value="Docente">Docente</option>
              <option value="Estudiante">Estudiante</option>
              <option value="ServicioSocial">Servicio Social</option>
              <option value="Admin">Administrador</option>
            </select>

            <input id="u-nombre" type="text" required placeholder="Nombre Completo"
              class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />

            <input id="u-matricula" type="text" required placeholder="Matrícula / No. Personal"
              class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />

            <select id="u-genero" class="w-full p-2.5 border border-slate-300 rounded-xl bg-white font-semibold text-slate-700">
              <option value="Femenino">Femenino (Mascota Liz)</option>
              <option value="Masculino">Masculino (Mascota Lucio)</option>
            </select>

            <input id="u-programa" type="text" required placeholder="Programa Educativo (ej. LSCA)"
              class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />

            <input id="u-correo" type="email" required placeholder="Correo institucional (@uv.mx)"
              class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />

            <input id="u-seccion" type="text" placeholder="Sección (ej. 501 o Matutino)"
              class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />

            <input id="usr-password" type="text" placeholder="Contraseña (vacío = matrícula)"
              class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />

            <div class="md:col-span-4 flex justify-end pt-1">
              <button type="submit"
                class="px-6 py-2.5 bg-uvgreen-600 hover:bg-uvgreen-700 text-white font-bold rounded-xl shadow-sm transition">
                Registrar Usuario
              </button>
            </div>
          </form>
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <table class="w-full text-xs text-left">
            <thead class="bg-slate-50 text-slate-500 uppercase text-[11px]">
              <tr>
                <th class="p-2.5">Nombre / Correo</th>
                <th class="p-2.5">Matrícula</th>
                <th class="p-2.5">Género (Mascota)</th>
                <th class="p-2.5">Rol</th>
                <th class="p-2.5">Programa</th>
                <th class="p-2.5">Sección / Horario</th>
                <th class="p-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${appState.users.map(u => `
                <tr>
                  <td class="p-2.5">
                    <div class="font-bold text-uvblue-900">${u.nombre}</div>
                    <div class="text-[10px] text-slate-400">${u.correo || 'Sin correo'}</div>
                  </td>
                  <td class="p-2.5 font-mono">${u.matricula}</td>
                  <td class="p-2.5">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${u.genero === 'Femenino' ? 'bg-pink-100 text-pink-800' : 'bg-sky-100 text-sky-800'}">
                      ${u.genero === 'Femenino' ? 'Femenino · Liz' : 'Masculino · Lucio'}
                    </span>
                  </td>
                  <td class="p-2.5 font-bold">${u.rol}</td>
                  <td class="p-2.5">${u.programa || '—'}</td>
                  <td class="p-2.5">${u.seccion || u.horario || '—'}</td>
                  <td class="p-2.5 text-right">
                    <button onclick="app.deleteUser('${u.id}')" class="px-2.5 py-1 bg-rose-100 text-rose-700 font-bold rounded-lg">Eliminar</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  async saveUser(e) {
    e.preventDefault();

    const rol = document.getElementById('u-rol')?.value.trim() || 'Estudiante';
    const nombre = document.getElementById('u-nombre')?.value.trim() || '';
    const matricula = document.getElementById('u-matricula')?.value.trim() || '';
    const genero = document.getElementById('u-genero')?.value.trim() || 'Masculino';
    const programa = document.getElementById('u-programa')?.value.trim() || '';
    const correo = document.getElementById('u-correo')?.value.trim() || '';
    const seccion =
      document.getElementById('u-seccion')?.value.trim() ||
      document.getElementById('u-horario')?.value.trim() ||
      '';
    const password = document.getElementById('usr-password')?.value.trim() || '';

    try {
      const res = await fetch('/api/usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rol,
          nombre,
          matricula,
          genero,
          programa_educativo: programa,
          seccion,
          correo,
          password
        })
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'Error al registrar usuario en MySQL.', 'error');
      }

      await this.syncUsersFromDB();
      this.renderUsers();
      this.toast(data.message || 'Usuario registrado en MySQL.', 'success');
      e.target.reset();
    } catch (err) {
      this.toast('Error de conexión con el servidor Flask.', 'error');
    }
  },

  async deleteUser(id) {
    if (!confirm('¿Eliminar este usuario del sistema?')) return;

    if (appState.loggedUser && String(appState.loggedUser.id) === String(id)) {
      return this.toast('No puedes eliminar el usuario con el que iniciaste sesión.', 'warn');
    }

    try {
      const res = await fetch(`/api/usuarios/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo eliminar el usuario.', 'error');
      }

      await this.syncUsersFromDB();
      this.renderUsers();
      this.toast(data.message || 'Usuario eliminado.', 'warn');
    } catch (err) {
      console.error('Error al eliminar usuario:', err);
      this.toast('Error de conexión con el servidor Flask.', 'error');
    }
  },

  // =========================================================================
  // 9. DECISIONES OPERATIVAS (Último módulo del Admin)
  // =========================================================================
  renderDecisions() {
    const root = document.getElementById('view-decisions');
    const pending = appState.tickets.filter(t => t.estatus !== 'Finalizado').length;
    const mant = appState.labs.flatMap(l => l.pcs).filter(p => p.status === 'Mantenimiento').length;

    root.innerHTML = `
      <div class="space-y-4">
        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <h2 class="text-base font-bold text-uvblue-900 mb-3 flex items-center gap-2">
            <i data-lucide="target" class="w-4 h-4 text-uvblue-600"></i>
            Motor de Decisiones Operativas DSS
          </h2>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div class="p-4 rounded-xl bg-uvblue-50 border border-uvblue-200">
              <h3 class="font-bold text-uvblue-900">1. Balanceo de Carga en CC</h3>
              <p class="text-slate-600 mt-1">CC1 concentra mayor ocupación matutina. Se recomienda redirigir grupos de práctica libre a CC3 en horario 09:00 - 12:00.</p>
            </div>
            <div class="p-4 rounded-xl bg-amber-50 border border-amber-200">
              <h3 class="font-bold text-amber-900">2. Mantenimiento Preventivo (${mant} en taller)</h3>
              <p class="text-slate-600 mt-1">Atender reportes preventivos registrados antes de exámenes parciales para evitar caídas en horas pico.</p>
            </div>
            <div class="p-4 rounded-xl bg-uvgreen-50 border border-uvgreen-200">
              <h3 class="font-bold text-uvgreen-900">3. Gestión de Tickets (${pending} activos)</h3>
              <p class="text-slate-600 mt-1">Asignar prioridad inmediata a incidencias de Proyector/HDMI en aulas para no detener sesiones académicas.</p>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  // =========================================================================
  // 10. DOCENTE: REPORTAR INCIDENCIA EN AULA (CRUD + Liz/Lucio)
  // =========================================================================
  getActiveTeacher() {
    const docentes = appState.users.filter(u => u.rol === 'Docente');
    return docentes.find(d => d.id === appState.activeTeacherId) || docentes[0] || { nombre: 'Docente FCA', genero: 'Femenino' };
  },

  setActiveTeacher(id) {
    appState.activeTeacherId = id;
    this.persist();
    if (appState.activeTab === 'teacher-tickets') this.renderTeacherTickets();
    if (appState.activeTab === 'teacher-history') this.renderTeacherHistory();
  },

  findKnowledgeMatch(categoria, texto = '') {
    const q = `${categoria} ${texto}`.toLowerCase();
    return appState.knowledgeBase.find(kb =>
      kb.categoria === categoria ||
      (kb.palabrasClave || '').split(' ').some(w => w.length > 3 && q.includes(w))
    ) || appState.knowledgeBase[0];
  },

  renderTeacherTickets() {
    const root = document.getElementById('view-teacher-tickets');
    const teacher = this.getActiveTeacher();
    const mascot = MascotsUV.getByGender(teacher.genero);
    const docentes = appState.users.filter(u => u.rol === 'Docente');
    const myTickets = appState.tickets.filter(t => t.creadoPor === 'Docente');
    const submitted = appState.lastTeacherSubmittedTicket;
    const match = this.findKnowledgeMatch(submitted?.categoria || 'Proyector / HDMI', submitted?.descripcion || '');

    root.innerHTML = `
      <div class="space-y-5">
        <div class="bg-gradient-to-r from-uvblue-50 via-white to-uvgreen-50 p-5 rounded-2xl border-2 border-uvgreen-300 shadow-sm flex flex-col md:flex-row items-center gap-5">
          <div class="flex flex-col items-center gap-1.5">
            ${mascot.svg}
            <span class="px-3 py-0.5 rounded-full bg-uvblue-600 text-white text-[10px] font-black">${mascot.badge}</span>
          </div>
          <div class="flex-1 space-y-2 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-uvgreen-100 text-uvgreen-800 font-bold">
                ${submitted ? `<i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> Ticket ${submitted.id} enviado a Admin y Servicio Social` : 'Recomendación Inteligente del Histórico'}
              </span>
              <select onchange="app.setActiveTeacher(this.value)" class="p-1.5 border border-slate-300 rounded-lg text-[11px] font-bold bg-white">
                ${docentes.map(d => `<option value="${d.id}" ${d.id === teacher.id ? 'selected' : ''}>${d.nombre} (${d.genero === 'Femenino' ? 'Liz' : 'Lucio'})</option>`).join('')}
              </select>
            </div>
            <h3 class="text-base font-black text-uvblue-900">
              ¡Hola, ${teacher.nombre}! Soy ${mascot.name}. ${submitted ? `Mientras llega Servicio Social a ${submitted.ubicacion}, te sugiero intentar esto:` : 'Esto recomienda el histórico:'}
            </h3>
            ${match ? `
              <div class="bg-white p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                <div class="font-bold text-uvblue-900">${match.titulo} <span class="ml-2 px-2 py-0.5 rounded-full bg-uvgreen-100 text-uvgreen-800 text-[10px]">${match.categoria}</span></div>
                <ul class="list-disc pl-4 text-slate-700 space-y-0.5">
                  ${match.sugerencias.map(s => `<li>${s}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          </div>
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <h3 class="text-sm font-bold text-uvblue-900 mb-3 flex items-center gap-2">
            <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-500"></i>
            Crear / Editar Ticket de Incidencia en Aula
          </h3>
          <form onsubmit="app.teacherSaveTicket(event)" class="space-y-3 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input id="doc-tkt-ubic" required placeholder="Salón o CC (ej. Aula 204)" class="p-2 border border-slate-300 rounded-xl" />
              <select id="doc-tkt-cat" class="p-2 border border-slate-300 rounded-xl font-bold">
                <option>Proyector / HDMI</option>
                <option>Computadora / PC</option>
                <option>Audio / Bocinas</option>
                <option>Software / Licencias</option>
                <option>Red / Internet</option>
                <option>Cables / Energía</option>
              </select>
              <select id="doc-tkt-imp" class="p-2 border border-slate-300 rounded-xl font-bold">
                <option value="Alta">Importancia: Alta</option>
                <option value="Media" selected>Importancia: Media</option>
                <option value="Baja">Importancia: Baja</option>
              </select>
            </div>
            <textarea id="doc-tkt-desc" required rows="2" placeholder="Describe la falla o incidencia..." class="w-full p-2 border border-slate-300 rounded-xl"></textarea>

            <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <div class="font-bold text-uvblue-900">Anexo: Condiciones en las que encontré el salón</div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input id="cond-pc" placeholder="Computadora (Bien/Mal)" value="Bien" class="p-1.5 border rounded-lg bg-white" />
                <input id="cond-proy" placeholder="Proyector" value="Sin señal" class="p-1.5 border rounded-lg bg-white" />
                <input id="cond-cables" placeholder="Cables" value="Correctos" class="p-1.5 border rounded-lg bg-white" />
                <input id="cond-notas" placeholder="Observaciones extra" class="p-1.5 border rounded-lg bg-white" />
              </div>
            </div>

            <div class="flex flex-wrap gap-2">
              <button type="submit" class="px-5 py-2 bg-uvblue-600 hover:bg-uvblue-700 text-white font-bold rounded-xl">
                Enviar Ticket (Creado por Docente)
              </button>
              <button type="button" onclick="app.teacherSendPreventiveOnly()" class="px-4 py-2 bg-uvgreen-600 hover:bg-uvgreen-700 text-white font-bold rounded-xl">
                Solo Mantenimiento Preventivo
              </button>
            </div>
          </form>
        </div>

        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <h3 class="text-sm font-bold text-uvblue-900">Mis Tickets Reportados</h3>
          ${myTickets.map(t => `
            <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span class="font-bold text-uvblue-900">${t.id} · ${t.ubicacion}</span>
                <span class="ml-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold">${t.estatus}</span>
                <p class="text-slate-600">${t.descripcion}</p>
              </div>
              <button onclick="app.deleteTeacherTicket('${t.id}')" class="px-2.5 py-1 bg-rose-100 text-rose-700 font-bold rounded-lg">Eliminar</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  async teacherSaveTicket(e) {
    e.preventDefault();
    const teacher =
      (appState.loggedUser?.rol === 'Docente' ? appState.loggedUser : null) ||
      this.getActiveTeacher();
    const creadoPorId = Number(teacher?.id || appState.loggedUser?.id);

    if (!creadoPorId) {
      return this.toast('Inicia sesión nuevamente para enviar el reporte.', 'error');
    }

    const ubicacion = document.getElementById('doc-tkt-ubic').value.trim();
    const categoria = document.getElementById('doc-tkt-cat').value;
    const importancia = document.getElementById('doc-tkt-imp').value;
    const descBase = document.getElementById('doc-tkt-desc').value.trim();
    const condPc = document.getElementById('cond-pc').value.trim();
    const condProy = document.getElementById('cond-proy').value.trim();
    const condCables = document.getElementById('cond-cables').value.trim();
    const condNotas = document.getElementById('cond-notas').value.trim();

    const descripcionCompleta = `${descBase} [Condiciones aula -> PC: ${condPc}, Proyector: ${condProy}, Cables: ${condCables}${condNotas ? `, Notas: ${condNotas}` : ''}]`;

    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ubicacion,
          categoria,
          creado_por_id: creadoPorId,
          rol_creador: 'Docente',
          docente_solicitante: teacher.nombre,
          importancia,
          descripcion: descripcionCompleta
        })
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo registrar la incidencia en MySQL.', 'error');
      }

      appState.lastTeacherSubmittedTicket = {
        id: data.folio,
        ubicacion,
        categoria,
        descripcion: descBase
      };
      appState.topAlertDismissed = false;

      await this.syncAllFromDB({ silent: true });
      this.renderNav();
      this.renderTeacherTickets();
      this.toast(`Ticket ${data.folio} enviado a Docente Encargado y Servicio Social.`, 'success');
    } catch (err) {
      console.error('Error al guardar ticket docente:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  async deleteTeacherTicket(id) {
    const t = appState.tickets.find(x => String(x.id) === String(id));
    if (!t || !confirm(`¿Eliminar el ticket ${t.id}?`)) return;

    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(t.dbId)}`, {
        method: 'DELETE'
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        return this.toast(data.error || 'No se pudo eliminar el ticket.', 'error');
      }

      await this.syncAllFromDB({ silent: true });
      this.renderNav();
      this.renderTeacherTickets();
      this.toast(`Ticket ${t.id} eliminado de MySQL.`, 'warn');
    } catch (err) {
      console.error('Error al eliminar ticket docente:', err);
      this.toast('No se pudo conectar con Flask.', 'error');
    }
  },

  // =========================================================================
  // 11. DOCENTE: MÓDULO HISTÓRICO (Con alternancia Liz / Lucio)
  // =========================================================================
  renderTeacherHistory() {
    const root = document.getElementById('view-teacher-history');
    const teacher = this.getActiveTeacher();
    const mascot = MascotsUV.getByGender(teacher.genero);
    const docentes = appState.users.filter(u => u.rol === 'Docente');
    const cats = ['Todas', ...new Set(appState.knowledgeBase.map(k => k.categoria))];
    const q = (appState.teacherHistorySearch || '').toLowerCase();

    const filtered = appState.knowledgeBase.filter(kb => {
      if (appState.teacherHistoryCat !== 'Todas' && kb.categoria !== appState.teacherHistoryCat) return false;
      if (q && !`${kb.titulo} ${kb.categoria} ${kb.ocurrenciaPrevia} ${kb.solucionAplicada}`.toLowerCase().includes(q)) return false;
      return true;
    });

    root.innerHTML = `
      <div class="space-y-5">
        <div class="bg-gradient-to-r from-uvblue-50 via-white to-uvgreen-50 p-5 rounded-2xl border-2 border-uvblue-200 shadow-sm flex flex-col md:flex-row items-center gap-5">
          <div class="flex flex-col items-center gap-1.5">
            ${mascot.svg}
            <span class="px-3 py-0.5 rounded-full bg-uvblue-600 text-white text-[10px] font-black">${mascot.name.toUpperCase()} UV · HISTÓRICO</span>
          </div>
          <div class="flex-1 space-y-3 w-full">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="px-2.5 py-0.5 rounded-full bg-uvgreen-100 text-uvgreen-800 text-[10px] font-bold">BASE DE CONOCIMIENTO — FCA REGIÓN XALAPA</span>
              <select onchange="app.setActiveTeacher(this.value)" class="p-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white">
                ${docentes.map(d => `<option value="${d.id}" ${d.id === teacher.id ? 'selected' : ''}>${d.nombre} (${d.genero === 'Femenino' ? 'Mujer · Liz' : 'Hombre · Lucio'})</option>`).join('')}
              </select>
            </div>
            <div>
              <h2 class="text-lg font-black text-uvblue-900">Histórico de Incidencias y Sugerencias del Docente Encargado</h2>
              <p class="text-xs text-slate-600">¡Hola, <strong>${teacher.nombre}</strong>! Te acompaña <strong>${mascot.name}</strong>. Consulta las soluciones anteriores cargadas por el Administrador.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <input value="${appState.teacherHistorySearch}" oninput="app.setHistorySearch(this.value)"
                placeholder="Buscar por falla, equipo o palabra clave (ej. HDMI, bocinas, CONTPAQi)..."
                class="flex-1 min-w-[220px] p-2.5 text-xs border border-slate-300 rounded-xl bg-white" />
              <button onclick="app.setTab('teacher-tickets')" class="px-4 py-2 bg-uvblue-600 text-white text-xs font-bold rounded-xl">
                + Reportar Nueva Incidencia
              </button>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${cats.map(c => `
                <button onclick="app.setHistoryCat('${c}')"
                  class="px-3 py-1 rounded-full text-xs font-bold border ${appState.teacherHistoryCat === c ? 'bg-uvblue-600 text-white border-uvblue-600' : 'bg-white text-slate-600 border-slate-200'}">
                  ${c}
                </button>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${filtered.map(kb => `
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm text-xs space-y-2">
              <span class="px-2.5 py-0.5 rounded-full bg-uvgreen-100 text-uvgreen-800 font-bold text-[10px]">${kb.categoria}</span>
              <h3 class="text-sm font-bold text-uvblue-900">${kb.titulo}</h3>
              <p class="text-slate-600"><strong>Caso anterior:</strong> ${kb.ocurrenciaPrevia}</p>
              <p class="text-slate-600"><strong>Cómo se solucionó:</strong> ${kb.solucionAplicada}</p>
              <div class="pt-1">
                <strong class="text-uvblue-900">Acciones sugeridas:</strong>
                <ul class="list-disc pl-4 mt-1 space-y-0.5 text-slate-700">
                  ${kb.sugerencias.map(s => `<li>${s}</li>`).join('')}
                </ul>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  setHistorySearch(v) { appState.teacherHistorySearch = v; this.renderTeacherHistory(); },
  setHistoryCat(c) { appState.teacherHistoryCat = c; this.renderTeacherHistory(); },

  // =========================================================================
  // 12. REPORTE ACADÉMICO MODAL
  // =========================================================================
  openAcademicReport() {
    const activePcs = appState.labs.flatMap(l => l.pcs.filter(p => p.status !== 'Baja'));
    const body = document.getElementById('academic-report-body');
    body.innerHTML = `
      <div class="grid grid-cols-3 gap-3 text-center">
        <div class="p-3 bg-uvblue-50 rounded-xl"><div class="text-xl font-black text-uvblue-900">${activePcs.length}</div><div class="text-xs">Equipos Activos</div></div>
        <div class="p-3 bg-uvgreen-50 rounded-xl"><div class="text-xl font-black text-uvgreen-700">${appState.tickets.length}</div><div class="text-xs">Tickets Totales</div></div>
        <div class="p-3 bg-amber-50 rounded-xl"><div class="text-xl font-black text-amber-700">${appState.users.length}</div><div class="text-xs">Usuarios Registrados</div></div>
      </div>
      <p><strong>Resumen Ejecutivo:</strong> El Sistema de Apoyo a la Toma de Decisiones (DSS) de la FCA Región Xalapa opera con 3 Centros de Cómputo monitoreados en tiempo real, trazabilidad de inventario por código UV, cubo OLAP multidimensional y comunicación bidireccional de incidencias.</p>
    `;
    document.getElementById('academic-report-modal').classList.remove('hidden');
  },

  closeAcademicReport() {
    document.getElementById('academic-report-modal').classList.add('hidden');
  },

  // =========================================================================
  // 13. MI PERFIL (Estudiante y Docente: solo Sección, Horario y Contraseña)
  // =========================================================================
  getActiveProfileUser() {
    const roleUsers = appState.users.filter(u => u.rol === appState.role);
    if (appState.role === 'Docente') {
      return roleUsers.find(u => u.id === appState.activeTeacherId) || roleUsers[0];
    }
    return roleUsers.find(u => u.id === appState.activeStudentId) || roleUsers[0];
  },

  setActiveProfileUser(id) {
    if (appState.role === 'Docente') appState.activeTeacherId = id;
    else appState.activeStudentId = id;
    this.persist();
    this.renderProfile();
  },

  renderProfile() {
    const root = document.getElementById('view-profile');
    const roleUsers = appState.users.filter(u => u.rol === appState.role);
    const user = this.getActiveProfileUser();
    if (!user) {
      root.innerHTML = `<div class="bg-white p-5 rounded-2xl border text-xs text-slate-500">No hay usuarios registrados para este perfil.</div>`;
      return;
    }

    // Cargar exclusivamente los datos del usuario autenticado en sesión
function cargarMiPerfil() {
    const sesion = JSON.parse(localStorage.getItem('dss_usuario_sesion') || 'null');
    if (!sesion || !sesion.id) return;

    // Si existe algún selector de usuarios en el DOM, ocultarlo y vaciarlo
    const selectOtroUsuario = document.querySelector('#perfil-usuario-select, select[data-perfil-selector]');
    if (selectOtroUsuario) {
        selectOtroUsuario.innerHTML = '';
        selectOtroUsuario.style.display = 'none';
    }

    // Rellenar los campos solo con los datos del usuario logueado
    document.getElementById('perfil-nombre').value = sesion.nombre || '';
    document.getElementById('perfil-matricula').value = sesion.matricula || '';
    document.getElementById('perfil-programa').value = sesion.programa_educativo || '';
    document.getElementById('perfil-rol').value = sesion.rol || '';
    document.getElementById('perfil-seccion').value = sesion.seccion || '';
    document.getElementById('perfil-horario').value = sesion.horario || '';
}

    root.innerHTML = `
      <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm max-w-2xl mx-auto space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span class="px-2.5 py-0.5 rounded-full bg-uvblue-100 text-uvblue-800 text-[10px] font-bold uppercase">Mi Perfil · ${user.rol}</span>
            <h2 class="text-base font-black text-uvblue-900 mt-1">Configuración de Cuenta</h2>
            <p class="text-xs text-slate-500">Solo puedes modificar tu sección, horario y contraseña. Para otros cambios, acude con el Docente Encargado.</p>
          </div>
          ${roleUsers.length > 1 ? `
            <select onchange="app.setActiveProfileUser(this.value)" class="p-2 border border-slate-300 rounded-xl text-xs font-bold bg-slate-50">
              ${roleUsers.map(u => `<option value="${u.id}" ${u.id === user.id ? 'selected' : ''}>${u.nombre}</option>`).join('')}
            </select>
          ` : ''}
        </div>

        <form onsubmit="app.saveMyProfile(event)" class="space-y-4 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="font-bold text-slate-500 block mb-1">Nombre Completo (Solo lectura)</label>
              <input value="${user.nombre}" disabled class="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-100 text-slate-500 cursor-not-allowed" />
            </div>
            <div>
              <label class="font-bold text-slate-500 block mb-1">Matrícula / No. Personal (Solo lectura)</label>
              <input value="${user.matricula}" disabled class="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-100 text-slate-500 font-mono cursor-not-allowed" />
            </div>
            <div>
              <label class="font-bold text-slate-500 block mb-1">Programa Educativo (Solo lectura)</label>
              <input value="${user.programa || ''}" disabled class="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-100 text-slate-500 cursor-not-allowed" />
            </div>
            <div>
              <label class="font-bold text-slate-500 block mb-1">Rol Institucional (Solo lectura)</label>
              <input value="${user.rol}" disabled class="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-100 text-slate-500 font-bold cursor-not-allowed" />
            </div>
          </div>

          <hr class="border-slate-200" />

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="font-bold text-uvblue-900 block mb-1">Sección (ej. 501)</label>
              <input id="prof-seccion" value="${user.seccion || ''}" placeholder="Ej. 501"
                class="w-full p-2.5 border border-uvblue-300 rounded-xl focus:ring-2 focus:ring-uvblue-500 outline-none" />
            </div>
            <div>
              <label class="font-bold text-uvblue-900 block mb-1">Horario</label>
              <input id="prof-horario" value="${user.horario || ''}" placeholder="Ej. Matutino o 09:00 - 17:00"
                class="w-full p-2.5 border border-uvblue-300 rounded-xl focus:ring-2 focus:ring-uvblue-500 outline-none" />
            </div>
          </div>

          <div class="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <div class="font-bold text-uvblue-900">Cambiar Contraseña (Opcional)</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="font-bold text-slate-600 block mb-1">Nueva Contraseña</label>
                <input id="prof-pass" type="password" placeholder="Mínimo 8 caracteres"
                  class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />
              </div>
              <div>
                <label class="font-bold text-slate-600 block mb-1">Confirmar Contraseña</label>
                <input id="prof-pass-confirm" type="password" placeholder="Repite la contraseña"
                  class="w-full p-2.5 border border-slate-300 rounded-xl bg-white" />
              </div>
            </div>
          </div>

          <button type="submit" class="w-full py-2.5 bg-uvgreen-600 hover:bg-uvgreen-700 text-white font-bold rounded-xl shadow-sm transition">
            Guardar Cambios de Mi Perfil
          </button>
        </form>
      </div>
    `;
  },

  getNowHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  },

  // =========================================================================
  // 14. CONEXIÓN CON PYTHON / MYSQL (Login, Usuarios y Mi Perfil)
  // =========================================================================
  async syncUsersFromDB() {
    try {
      const res = await fetch('/api/usuarios');
      if (!res.ok) return;
      const dbUsers = await res.json();
      if (Array.isArray(dbUsers) && dbUsers.length > 0) {
        appState.users = dbUsers.map(u => ({
          id: String(u.id),
          rol: u.rol,
          nombre: u.nombre,
          matricula: u.matricula,
          genero: u.genero,
          programa: u.programa_educativo,
          seccion: u.seccion || '',
          correo: u.correo || ''
        }));
        this.persist();
      }
    } catch (err) {
      console.error('Error al sincronizar usuarios:', err);
    }
  },

  async syncAllFromDB(options = {}) {
    const silent = options.silent === true;

    try {
      const res = await fetch('/api/estado-general', { cache: 'no-store' });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Error al consultar el estado general');
      }

      if (Array.isArray(data.centros) && Array.isArray(data.equipos)) {
        appState.labs = data.centros.map(cc => {
          const pcsCC = data.equipos
            .filter(eq => String(eq.centro_id) === String(cc.id))
            .map(eq => ({
              id: String(eq.id),
              codigo: eq.codigo_inventario,
              numero: Number(eq.numero_maquina),
              marca: eq.marca_modelo || '',
              ram: eq.ram || '',
              status: eq.estatus,
              user: eq.usuario_nombre
                ? `${eq.usuario_nombre}${eq.usuario_matricula ? ` (${eq.usuario_matricula})` : ''}`
                : null,
              motivo: eq.reserva_motivo || '',
              reservaId: eq.reserva_id ? String(eq.reserva_id) : null,
              tipoReserva: eq.tipo_reserva || null
            }));

          return {
            id: String(cc.id),
            nombre: cc.nombre,
            edificio: cc.edificio,
            capacidad_maxima: cc.capacidad_maxima,
            pcs: pcsCC
          };
        });

        appState.reservacionesActivas = Array.isArray(data.reservaciones_activas)
          ? data.reservaciones_activas
          : [];

        if (Array.isArray(data.tickets)) {
          appState.tickets = data.tickets.map(t => ({
            dbId: Number(t.id),
            id: t.folio,
            ubicacion: t.ubicacion,
            equipoId: t.equipo_id ? String(t.equipo_id) : null,
            categoria: t.categoria || 'General',
            docente: t.docente_solicitante,
            creadoPor: t.rol_creador,
            importancia: t.importancia,
            descripcion: t.descripcion,
            mensajeAdmin: t.mensaje_admin || '',
            estatus: t.estatus,
            horaReporte: t.hora_reporte || '',
            horaCreacion: t.hora_creacion || '',
            atendidoPor: t.atendido_por_nombre || '',
            horaAtencion: t.hora_atencion || '',
            trabajoRealizado: t.trabajo_realizado || ''
          }));
        }

        if (Array.isArray(data.reportes_preventivos)) {
          appState.preventiveReports = data.reportes_preventivos.map(p => ({
            dbId: Number(p.id),
            id: p.folio,
            ubicacion: p.ubicacion,
            reportadoPor: `${p.reportado_por_nombre}${p.reportado_por_rol ? ` (${p.reportado_por_rol})` : ''}`,
            fechaHora: p.fecha_hora || '',
            condiciones: p.condiciones,
            estatus: p.estatus
          }));
        }

        if (Array.isArray(data.historico_soluciones)) {
          appState.knowledgeBase = data.historico_soluciones.map(kb => ({
            dbId: Number(kb.id),
            id: `KB-${String(kb.id).padStart(2, '0')}`,
            categoria: kb.categoria,
            titulo: kb.titulo,
            palabrasClave: kb.palabras_clave || `${kb.categoria} ${kb.titulo}`.toLowerCase(),
            ocurrenciaPrevia: kb.ocurrencia_previa,
            solucionAplicada: kb.solucion_aplicada,
            sugerencias: String(kb.sugerencias_paso_a_paso || '')
              .split('\n')
              .map(s => s.trim())
              .filter(Boolean)
          }));
        }

        this.persist();
      }

      return true;
    } catch (err) {
      console.error('Error al sincronizar equipos desde MySQL:', err);
      if (!silent) {
        this.toast('No se pudo sincronizar el inventario con MySQL.', 'error');
      }
      return false;
    }
  }
};

window.app = app;

document.addEventListener('DOMContentLoaded', () => {
  app.init();

  const loginOverlay = document.getElementById('login-overlay');
  if (loginOverlay) {
    const form = loginOverlay.querySelector('form');
    const submitBtn = loginOverlay.querySelector('button[type="submit"], button');
    if (form) {
      form.onsubmit = (e) => app.handleLogin(e);
    } else if (submitBtn) {
      submitBtn.onclick = (e) => app.handleLogin(e);
    }
  }

  function limpiarCachePerfiles() {
    // Eliminar cualquier lista de usuarios guardada previamente en el navegador
    localStorage.removeItem('usuarios');
    localStorage.removeItem('dss_usuarios');
    localStorage.removeItem('dss_usuario_sesion');
    sessionStorage.clear();
}

  document.querySelectorAll('button').forEach((btn) => {
    if (btn.textContent.trim().includes('Salir') || btn.getAttribute('onclick')?.includes('logout')) {
      btn.onclick = (e) => {
        e.preventDefault();
        app.logout();
      };
    }
  });
});