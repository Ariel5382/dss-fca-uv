// Gráficas Chart.js y Cubo OLAP 3D Isométrico
const ChartsDSS = {
  instances: {},

  destroy(id) {
    if (this.instances[id]) {
      this.instances[id].destroy();
      delete this.instances[id];
    }
  },

  renderDashboardChart(labs) {
    const canvas = document.getElementById('chart-lab-occupancy');
    if (!canvas || typeof Chart === 'undefined') return;
    this.destroy('dashboard');

    const labels = labs.map(l => l.id);
    const disponibles = labs.map(l => l.pcs.filter(p => p.status === 'Disponible').length);
    const ocupadas = labs.map(l => l.pcs.filter(p => p.status === 'Ocupada').length);
    const mant = labs.map(l => l.pcs.filter(p => p.status === 'Mantenimiento').length);

    this.instances.dashboard = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Disponibles', data: disponibles, backgroundColor: '#28AD56', borderRadius: 6 },
          { label: 'Ocupadas', data: ocupadas, backgroundColor: '#18529D', borderRadius: 6 },
          { label: 'Mantenimiento', data: mant, backgroundColor: '#f59e0b', borderRadius: 6 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { stepSize: 5 } } }
      }
    });
  },

  renderSimulatorChart(capacity, projectedDemand) {
    const canvas = document.getElementById('chart-simulator');
    if (!canvas || typeof Chart === 'undefined') return;
    this.destroy('simulator');

    this.instances.simulator = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: ['Capacidad Operativa Actual', 'Demanda Proyectada (What-If)'],
        datasets: [{
          label: 'Equipos de Cómputo',
          data: [capacity, projectedDemand],
          backgroundColor: ['#18529D', projectedDemand > capacity ? '#e11d48' : '#28AD56'],
          borderRadius: 10
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true } }
      }
    });
  },

  renderOlapChart(rowLabels, colLabels, matrix) {
    const canvas = document.getElementById('chart-olap');
    if (!canvas || typeof Chart === 'undefined') return;
    this.destroy('olap');

    const palette = ['#18529D', '#28AD56', '#0ea5e9', '#f59e0b', '#8b5cf6'];
    const datasets = colLabels.map((col, idx) => ({
      label: col,
      data: rowLabels.map(r => matrix[r]?.[col] || 0),
      backgroundColor: palette[idx % palette.length],
      borderRadius: 5
    }));

    this.instances.olap = new Chart(canvas, {
      type: 'bar',
      data: { labels: rowLabels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } }
      }
    });
  },

  renderOlapCubeSVG(olapState, grandTotal) {
    const cc1On = olapState.diceCCs.includes('CC1');
    const cc2On = olapState.diceCCs.includes('CC2');
    const cc3On = olapState.diceCCs.includes('CC3');
    const matActive = olapState.sliceTurno === 'Todos' || olapState.sliceTurno === 'Matutino';
    const vesActive = olapState.sliceTurno === 'Todos' || olapState.sliceTurno === 'Vespertino';

    return `
      <svg viewBox="0 0 320 250" class="w-full max-w-[320px] mx-auto select-none">
        <!-- Cara Superior (Turnos - Slice Z) -->
        <polygon points="160,26 260,72 210,96 110,50"
          fill="${matActive ? '#18529D' : '#cbd5e1'}" stroke="#ffffff" stroke-width="2"
          class="olap-face" onclick="app.setOlapSlice('Matutino')">
          <title>Clic para Slice: Turno Matutino</title>
        </polygon>
        <text x="185" y="66" fill="#ffffff" font-size="11" font-weight="bold" text-anchor="middle" pointer-events="none">Matutino</text>

        <polygon points="110,50 210,96 160,120 60,74"
          fill="${vesActive ? '#2563eb' : '#cbd5e1'}" stroke="#ffffff" stroke-width="2"
          class="olap-face" onclick="app.setOlapSlice('Vespertino')">
          <title>Clic para Slice: Turno Vespertino</title>
        </polygon>
        <text x="135" y="90" fill="#ffffff" font-size="11" font-weight="bold" text-anchor="middle" pointer-events="none">Vespertino</text>

        <!-- Cara Frontal Izquierda (Centros de Cómputo - Dice X) -->
        <polygon points="60,74 160,120 160,152 60,106"
          fill="${cc1On ? '#28AD56' : '#e2e8f0'}" stroke="#ffffff" stroke-width="2"
          class="olap-face" onclick="app.toggleOlapCC('CC1')">
          <title>Clic para activar/desactivar CC1</title>
        </polygon>
        <text x="110" y="118" fill="${cc1On ? '#ffffff' : '#64748b'}" font-size="11" font-weight="bold" text-anchor="middle" pointer-events="none">CC1</text>

        <polygon points="60,106 160,152 160,184 60,138"
          fill="${cc2On ? '#1f8f46' : '#e2e8f0'}" stroke="#ffffff" stroke-width="2"
          class="olap-face" onclick="app.toggleOlapCC('CC2')">
          <title>Clic para activar/desactivar CC2</title>
        </polygon>
        <text x="110" y="150" fill="${cc2On ? '#ffffff' : '#64748b'}" font-size="11" font-weight="bold" text-anchor="middle" pointer-events="none">CC2</text>

        <polygon points="60,138 160,184 160,216 60,170"
          fill="${cc3On ? '#177036' : '#e2e8f0'}" stroke="#ffffff" stroke-width="2"
          class="olap-face" onclick="app.toggleOlapCC('CC3')">
          <title>Clic para activar/desactivar CC3</title>
        </polygon>
        <text x="110" y="182" fill="${cc3On ? '#ffffff' : '#64748b'}" font-size="11" font-weight="bold" text-anchor="middle" pointer-events="none">CC3</text>

        <!-- Cara Derecha (Tiempo / Granularidad Y) -->
        <polygon points="160,120 260,72 260,168 160,216"
          fill="#0f3466" stroke="#ffffff" stroke-width="2"
          class="olap-face" onclick="app.toggleOlapGranularity()">
          <title>Clic para alternar Drill-Down / Roll-Up</title>
        </polygon>
        <text x="210" y="138" fill="#93c5fd" font-size="10" font-weight="bold" text-anchor="middle" pointer-events="none">
          ${olapState.granularity.toUpperCase()}
        </text>
        <text x="210" y="160" fill="#ffffff" font-size="18" font-weight="900" text-anchor="middle" pointer-events="none">
          ${grandTotal}
        </text>
        <text x="210" y="176" fill="#bfdbfe" font-size="9" text-anchor="middle" pointer-events="none">
          ${olapState.metric === 'horasUso' ? 'Horas de Uso' : 'Incidentes'}
        </text>

        <!-- Etiquetas de Ejes -->
        <text x="160" y="240" fill="#475569" font-size="10" font-weight="bold" text-anchor="middle">
          Clic en las caras para ejecutar Slice, Dice o Drill-Down
        </text>
      </svg>
    `;
  }
};
