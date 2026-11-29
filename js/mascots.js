// Avatares institucionales Halcón UV: Liz (Femenino) y Lucio (Masculino)
const MascotsUV = {
  getLizSVG() {
    return `
      <svg viewBox="0 0 120 120" class="w-24 h-24 rounded-full border-4 border-uvblue-600 bg-gradient-to-b from-uvblue-50 to-uvgreen-50 shadow-md shrink-0">
        <!-- Cuerpo blusa negra y cinturón amarillo -->
        <path d="M22 118 C25 90, 40 82, 60 82 C80 82, 95 90, 98 118 Z" fill="#1e293b"/>
        <rect x="33" y="106" width="54" height="7" rx="3" fill="#facc15"/>
        <!-- Cabeza -->
        <ellipse cx="60" cy="54" rx="32" ry="30" fill="#ffffff" stroke="#18529D" stroke-width="2.5"/>
        <!-- Cresta azul -->
        <path d="M30 46 C32 22, 88 22, 90 46 C78 34, 42 34, 30 46 Z" fill="#0284c7"/>
        <!-- Manchas mejillas -->
        <path d="M29 54 L42 60 L32 67 Z" fill="#0ea5e9"/>
        <path d="M91 54 L78 60 L88 67 Z" fill="#0ea5e9"/>
        <!-- Ojos con pestañas (Liz) -->
        <circle cx="48" cy="52" r="8" fill="#0f172a"/>
        <circle cx="48" cy="52" r="5" fill="#16a34a"/>
        <circle cx="46" cy="50" r="2.2" fill="#ffffff"/>
        <path d="M38 46 L43 48 M39 42 L45 45" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>

        <circle cx="72" cy="52" r="8" fill="#0f172a"/>
        <circle cx="72" cy="52" r="5" fill="#16a34a"/>
        <circle cx="70" cy="50" r="2.2" fill="#ffffff"/>
        <path d="M82 46 L77 48 M81 42 L75 45" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>

        <!-- Pico amarillo -->
        <path d="M50 61 Q60 55 70 61 L60 74 Z" fill="#facc15" stroke="#ca8a04" stroke-width="1.5"/>
        <path d="M53 64 Q60 69 67 64" fill="none" stroke="#92400e" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    `;
  },

  getLucioSVG() {
    return `
      <svg viewBox="0 0 120 120" class="w-24 h-24 rounded-full border-4 border-uvblue-600 bg-gradient-to-b from-uvblue-50 to-uvgreen-50 shadow-md shrink-0">
        <!-- Guayabera blanca -->
        <path d="M20 118 C24 88, 38 82, 60 82 C82 82, 96 88, 100 118 Z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
        <line x1="60" y1="84" x2="60" y2="118" stroke="#94a3b8" stroke-width="1.5"/>
        <circle cx="60" cy="95" r="2" fill="#64748b"/>
        <circle cx="60" cy="106" r="2" fill="#64748b"/>
        <!-- Audífonos -->
        <path d="M26 52 C26 18, 94 18, 94 52" fill="none" stroke="#1e293b" stroke-width="5"/>
        <rect x="20" y="44" width="9" height="19" rx="4" fill="#0f172a"/>
        <rect x="91" y="44" width="9" height="19" rx="4" fill="#0f172a"/>
        <!-- Cabeza -->
        <ellipse cx="60" cy="54" rx="31" ry="29" fill="#ffffff" stroke="#18529D" stroke-width="2.5"/>
        <!-- Cresta azul -->
        <path d="M31 44 C34 22, 86 22, 89 44 C76 32, 44 32, 31 44 Z" fill="#0284c7"/>
        <!-- Cejas gruesas (Lucio) -->
        <path d="M39 42 Q48 37 55 43" fill="none" stroke="#18529D" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M81 42 Q72 37 65 43" fill="none" stroke="#18529D" stroke-width="3.5" stroke-linecap="round"/>
        <!-- Ojos -->
        <circle cx="48" cy="52" r="7.5" fill="#0f172a"/>
        <circle cx="48" cy="52" r="4.8" fill="#16a34a"/>
        <circle cx="46" cy="50" r="2" fill="#ffffff"/>

        <circle cx="72" cy="52" r="7.5" fill="#0f172a"/>
        <circle cx="72" cy="52" r="4.8" fill="#16a34a"/>
        <circle cx="70" cy="50" r="2" fill="#ffffff"/>
        <!-- Pico amarillo -->
        <path d="M49 61 Q60 55 71 61 L60 75 Z" fill="#facc15" stroke="#ca8a04" stroke-width="1.5"/>
        <path d="M53 65 Q60 70 67 65" fill="none" stroke="#92400e" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    `;
  },

  getByGender(genero) {
    if (genero === 'Femenino') {
      return { name: 'Liz', svg: this.getLizSVG(), badge: 'LIZ UV · ASISTENTE' };
    }
    return { name: 'Lucio', svg: this.getLucioSVG(), badge: 'LUCIO UV · ASISTENTE' };
  }
};
