// Estado inicial y persistencia en localStorage
const STORAGE_KEY = 'dss_fca_uv_state_v1';

function buildInitialLabs() {
  const specs = [
    { id: 'CC1', nombre: 'Centro de Cómputo 1', edificio: 'Edificio C - Planta ALTA', count: 50 },
    { id: 'CC2', nombre: 'Centro de Cómputo 2', edificio: 'Edificio C - Planta Alta', count: 50 },
    { id: 'CC3', nombre: 'Centro de Cómputo 3', edificio: 'Edificio C - Planta Alta', count: 40 }
  ];
  return specs.map(lab => {
    const pcs = [];
    for (let i = 1; i <= lab.count; i++) {
      const num = String(i).padStart(3, '0');
      let status = 'Disponible';
      let user = null;
      let motivo = '';
      if (lab.id === 'CC1' && i <= 6) { status = 'Ocupada'; user = 'Clase: Base de Datos'; motivo = 'Clase práctica'; }
      if (lab.id === 'CC2' && i === 4) { status = 'Mantenimiento'; user = 'Falla HDMI'; motivo = 'Reporte Servicio Social'; }
      if (lab.id === 'CC3' && i <= 3) { status = 'Ocupada'; user = 'Mtro. Jorge Luis Alarcón'; motivo = 'Taller SPSS'; }
      pcs.push({
        id: `${lab.id}-PC${i}`,
        codigo: `UV-FCA-${lab.id}-${num}`,
        numero: i,
        marca: i % 2 === 0 ? 'Dell OptiPlex 7090' : 'HP ProDesk 600',
        ram: '16 GB',
        status,
        user,
        motivo
      });
    }
    return { id: lab.id, nombre: lab.nombre, edificio: lab.edificio, pcs };
  });
}

function getDefaultState() {
  return {
    role: 'Admin',
    activeTab: 'dashboard',
    activeTeacherId: 'U-DOC-1',
    activeSSId: 'U-SS-1',
    topAlertDismissed: false,
    labs: buildInitialLabs(),
    users: [
      { id: 'U-ADM-1', rol: 'Admin', nombre: 'Mtra. Laura Elena Méndez', matricula: 'P-10492', genero: 'Femenino', programa: 'Coordinación CC - FCA', correo: 'lmendez@uv.mx', horario: '07:00 - 15:00' },
      { id: 'U-DOC-1', rol: 'Docente', nombre: 'Dra. Patricia Morales Reyes', matricula: 'P-20811', genero: 'Femenino', programa: 'LSCA', correo: 'pmorales@uv.mx', horario: '09:00 - 17:00' },
      { id: 'U-DOC-2', rol: 'Docente', nombre: 'Mtro. Jorge Luis Alarcón', matricula: 'P-20544', genero: 'Masculino', programa: 'Contaduría', correo: 'jalarcon@uv.mx', horario: '07:00 - 14:00' },
      { id: 'U-SS-1', rol: 'ServicioSocial', nombre: 'Carlos Eduardo Hernández', matricula: 'S22014510', genero: 'Masculino', programa: 'LSCA', correo: 'zs22014510@estudiantes.uv.mx', horario: '08:00 - 14:00' },
      { id: 'U-SS-2', rol: 'ServicioSocial', nombre: 'Ana Sofía Domínguez', matricula: 'S22014822', genero: 'Femenino', programa: 'LSCA', correo: 'zs22014822@estudiantes.uv.mx', horario: '12:00 - 18:00' },
      { id: 'U-SS-3', rol: 'ServicioSocial', nombre: 'Luis Ángel Castillo', matricula: 'S22015109', genero: 'Masculino', programa: 'Administración', correo: 'zs22015109@estudiantes.uv.mx', horario: '14:00 - 20:00' },
      { id: 'U-EST-1', rol: 'Estudiante', nombre: 'Ariel López Avendaño', matricula: 'S22014001', genero: 'Masculino', programa: 'LSCA', correo: 'zs22014001@estudiantes.uv.mx', horario: 'Matutino' }
    ],
    tickets: [
      {
        id: 'TKT-101',
        ubicacion: 'Aula 204',
        categoria: 'Proyector / HDMI',
        docente: 'Dra. Patricia Morales Reyes',
        creadoPor: 'Docente',
        importancia: 'Alta',
        descripcion: 'El proyector muestra pantalla azul y marca Sin Señal HDMI al conectar la laptop.',
        mensajeAdmin: 'Llevar adaptador HDMI-VGA de respaldo.',
        estatus: 'Sin atender',
        horaReporte: '09:10',
        horaCreacion: '09:12',
        atendidoPor: '',
        horaAtencion: '',
        trabajoRealizado: '',
        condicionesSalon: { computadora: 'Bien', proyector: 'Sin señal', cables: 'Flojos', audio: 'Bien', red: 'Bien', notas: 'Cable HDMI doblado en el escritorio.' }
      },
      {
        id: 'TKT-102',
        ubicacion: 'CC2 - PC4',
        categoria: 'Computadora / PC',
        docente: 'Mtra. Laura Elena Méndez',
        creadoPor: 'Admin',
        importancia: 'Media',
        descripcion: 'Equipo reinicia al abrir software contable CONTPAQi.',
        mensajeAdmin: 'Verificar licencia y espacio en disco C.',
        estatus: 'Atendido (Por validar)',
        horaReporte: '08:20',
        horaCreacion: '08:25',
        atendidoPor: 'Carlos Eduardo Hernández',
        horaAtencion: '08:50',
        trabajoRealizado: 'Se liberaron 18 GB en disco y se reactivó el servicio de licencia CONTPAQi.',
        condicionesSalon: null
      },
      {
        id: 'TKT-103',
        ubicacion: 'Aula 108',
        categoria: 'Audio / Bocinas',
        docente: 'Mtro. Jorge Luis Alarcón',
        creadoPor: 'Docente',
        importancia: 'Baja',
        descripcion: 'Las bocinas del aula no emiten sonido al reproducir video.',
        mensajeAdmin: '',
        estatus: 'Finalizado',
        horaReporte: '07:30',
        horaCreacion: '07:35',
        atendidoPor: 'Carlos Eduardo Hernández',
        horaAtencion: '07:55',
        trabajoRealizado: 'Se conectó el cable auxiliar 3.5 mm que estaba suelto detrás del escritorio.',
        condicionesSalon: { computadora: 'Bien', proyector: 'Bien', cables: 'Desconectados', audio: 'Sin sonido', red: 'Bien', notas: 'Cable de audio desconectado.' }
      }
    ],
    preventiveReports: [
      {
        id: 'PRV-01',
        ubicacion: 'CC1 - PC12',
        reportadoPor: 'Ariel López Avendaño (Estudiante)',
        fechaHora: '10:15',
        condiciones: 'Teclado con tecla Enter floja y cable de red sin seguro.',
        estatus: 'Pendiente'
      }
    ],
    knowledgeBase: [
      {
        id: 'KB-01',
        categoria: 'Proyector / HDMI',
        titulo: 'El proyector no detecta señal HDMI o marca "Sin Señal"',
        palabrasClave: 'hdmi proyector pantalla azul señal cable video',
        ocurrenciaPrevia: 'En aulas 204 y 108 el proyector quedaba en pantalla azul al conectar laptops con Windows 11 o adaptador USB-C.',
        solucionAplicada: 'Se cambió la fuente con el botón Source/Input del control a HDMI 1 y se presionó Windows + P eligiendo Duplicar.',
        sugerencias: [
          'Presione Windows + P (o Cmd + F1 en Mac) y elija "Duplicar".',
          'Verifique que el cable HDMI esté firme en el conector de pared y en su laptop.',
          'Pulse "Source" o "Input" en el control del proyector para alternar entre HDMI 1 y HDMI 2.'
        ]
      },
      {
        id: 'KB-02',
        categoria: 'Audio / Bocinas',
        titulo: 'Sin audio en bocinas del aula o volumen muy bajo',
        palabrasClave: 'audio bocinas sonido volumen auxiliar mute',
        ocurrenciaPrevia: 'El sistema enviaba el audio por el cable HDMI al proyector en lugar de las bocinas del salón.',
        solucionAplicada: 'Se cambió el dispositivo de salida en la barra de tareas de Windows a "Altavoces (Realtek Audio)".',
        sugerencias: [
          'Haga clic en el ícono de bocina en Windows y seleccione "Altavoces" en vez de HDMI.',
          'Verifique que el regulador de las bocinas esté encendido y el cable 3.5 mm conectado.',
          'Confirme que la perilla física de volumen de la bocina principal no esté al mínimo.'
        ]
      },
      {
        id: 'KB-03',
        categoria: 'Red / Internet',
        titulo: 'Sin acceso a Internet o red institucional UV lenta',
        palabrasClave: 'internet wifi red ethernet desconectado navegador',
        ocurrenciaPrevia: 'El cable de red Ethernet estaba flojo o el equipo había tomado una red de invitados sin salida.',
        solucionAplicada: 'Se reconectó el cable RJ45 hasta escuchar el clic y se renovó la IP.',
        sugerencias: [
          'Verifique que el cable de red Ethernet en la parte trasera del CPU tenga la luz verde encendida.',
          'Si usa Wi-Fi, reconéctese a la red institucional UV con su cuenta.',
          'Desactive y reactive el adaptador de red o reinicie el navegador.'
        ]
      },
      {
        id: 'KB-04',
        categoria: 'Software / Licencias',
        titulo: 'Error de licencia en CONTPAQi, SPSS o paquetería Office',
        palabrasClave: 'contpaqi spss excel word licencia programa cierra',
        ocurrenciaPrevia: 'Al iniciar semestre algunos equipos requerían iniciar el servicio local de licencias.',
        solucionAplicada: 'Se ejecutó el programa como Administrador y se validó conectividad con el servidor local.',
        sugerencias: [
          'Cierre el programa completamente e intente abrirlo con clic derecho → "Ejecutar como administrador".',
          'Verifique que la fecha y hora de Windows estén correctas.',
          'Si el error persiste, anote el código de error para que Servicio Social renueve la licencia.'
        ]
      }
    ],
    olap: {
      metric: 'horasUso',
      rowsDim: 'cc',
      colsDim: 'periodo',
      sliceTurno: 'Todos',
      diceCCs: ['CC1', 'CC2', 'CC3'],
      granularity: 'Bimestre',
      facts: [
        { cc: 'CC1', periodo: 'Bim 1', mes: 'Feb', turno: 'Matutino', programa: 'LSCA', horasUso: 310, incidentes: 4 },
        { cc: 'CC1', periodo: 'Bim 1', mes: 'Mar', turno: 'Vespertino', programa: 'Contaduría', horasUso: 240, incidentes: 3 },
        { cc: 'CC1', periodo: 'Bim 2', mes: 'Abr', turno: 'Matutino', programa: 'LSCA', horasUso: 350, incidentes: 5 },
        { cc: 'CC1', periodo: 'Bim 2', mes: 'May', turno: 'Vespertino', programa: 'Administración', horasUso: 265, incidentes: 2 },
        { cc: 'CC2', periodo: 'Bim 1', mes: 'Feb', turno: 'Matutino', programa: 'Contaduría', horasUso: 280, incidentes: 6 },
        { cc: 'CC2', periodo: 'Bim 1', mes: 'Mar', turno: 'Vespertino', programa: 'Gestión', horasUso: 195, incidentes: 4 },
        { cc: 'CC2', periodo: 'Bim 2', mes: 'Abr', turno: 'Matutino', programa: 'LSCA', horasUso: 320, incidentes: 7 },
        { cc: 'CC2', periodo: 'Bim 2', mes: 'May', turno: 'Vespertino', programa: 'Contaduría', horasUso: 215, incidentes: 3 },
        { cc: 'CC3', periodo: 'Bim 1', mes: 'Feb', turno: 'Matutino', programa: 'Administración', horasUso: 210, incidentes: 2 },
        { cc: 'CC3', periodo: 'Bim 1', mes: 'Mar', turno: 'Vespertino', programa: 'LSCA', horasUso: 185, incidentes: 1 },
        { cc: 'CC3', periodo: 'Bim 2', mes: 'Abr', turno: 'Matutino', programa: 'Gestión', horasUso: 250, incidentes: 3 },
        { cc: 'CC3', periodo: 'Bim 2', mes: 'May', turno: 'Vespertino', programa: 'LSCA', horasUso: 190, incidentes: 2 }
      ]
    },
    simulator: {
      extraGroups: 3,
      avgStudents: 22,
      maintenancePct: 8
    },
    editingTicketId: null,
    editingUserId: null,
    editingKbId: null,
    editingPcTarget: null,
    teacherHistorySearch: '',
    teacherHistoryCat: 'Todas',
    lastTeacherSubmittedTicket: null
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw);
    return Object.assign(getDefaultState(), parsed);
  } catch (e) {
    return getDefaultState();
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('No se pudo guardar en localStorage:', e);
  }
}
