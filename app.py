import io
import os
import uuid
from datetime import datetime
from urllib.parse import urlparse

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_file, send_from_directory, session
from flask_cors import CORS
import mysql.connector
from mysql.connector import Error
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

load_dotenv()

UPLOAD_CREDENCIALES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'uploads', 'credenciales')
os.makedirs(UPLOAD_CREDENCIALES_DIR, exist_ok=True)
ALLOWED_IMG_EXT = {'png', 'jpg', 'jpeg', 'webp'}


def guardar_credencial_imagen(file_obj):
    """Guarda la foto/captura de la credencial UV y devuelve el nombre de archivo."""
    if not file_obj or not file_obj.filename:
        return None, 'Debes adjuntar una foto o captura de tu credencial UV.'

    filename = secure_filename(file_obj.filename)
    ext = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
    if ext not in ALLOWED_IMG_EXT:
        return None, 'Formato no válido. Usa PNG, JPG, JPEG o WEBP.'

    nuevo_nombre = f"cred_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:8]}.{ext}"
    ruta_destino = os.path.join(UPLOAD_CREDENCIALES_DIR, nuevo_nombre)
    file_obj.save(ruta_destino)
    return nuevo_nombre, None


app = Flask(__name__, static_folder='.', static_url_path='')
app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', 'dev-secret-key-dss-fca-uv-2026')
app.config['SESSION_COOKIE_HTTPONLY'] = True
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
CORS(app, supports_credentials=True)

# Configuración de conexión a MySQL (prioriza DATABASE_URL de EthioDeploy)
_db_url = os.getenv('DATABASE_URL', '').strip()
if _db_url:
    _parsed = urlparse(_db_url)
    DB_CONFIG = {
        'host': _parsed.hostname,
        'port': _parsed.port or 3306,
        'user': _parsed.username,
        'password': _parsed.password,
        'database': _parsed.path.lstrip('/'),
        'charset': 'utf8mb4'
    }
else:
    DB_CONFIG = {
        'host': os.getenv('MYSQL_HOST', 'localhost'),
        'port': int(os.getenv('MYSQL_PORT', '3306')),
        'user': os.getenv('MYSQL_USER', 'root'),
        'password': os.getenv('MYSQL_PASSWORD', 'ARIEL5382'),
        'database': os.getenv('MYSQL_DATABASE', 'dss_fca_uv'),
        'charset': 'utf8mb4'
    }

ESTATUS_EQUIPO_VALIDOS = {'Disponible', 'Ocupada', 'Mantenimiento', 'Baja'}
ESTATUS_TICKET_VALIDOS = {'Sin atender', 'Atendiendo', 'Atendido (Por validar)', 'Finalizado'}
IMPORTANCIA_VALIDA = {'Alta', 'Media', 'Baja'}
ROL_CREADOR_VALIDO = {'Admin', 'Docente', 'ServicioSocial'}


def get_db():
    return mysql.connector.connect(**DB_CONFIG)


def validar_payload_equipo(data):
    """Valida y normaliza los campos de la tabla equipos."""
    try:
        centro_id = str(data.get('centro_id') or '').strip().upper()
        codigo = str(data.get('codigo_inventario') or '').strip().upper()
        numero = int(data.get('numero_maquina'))
        marca = str(data.get('marca_modelo') or '').strip() or None
        ram = str(data.get('ram') or '').strip() or None
        estatus = str(data.get('estatus') or 'Disponible').strip()
    except (TypeError, ValueError):
        return None, 'El número de máquina debe ser un entero válido.'

    if not centro_id or not codigo:
        return None, 'Centro de cómputo y código de inventario son obligatorios.'
    if len(centro_id) > 10 or len(codigo) > 40:
        return None, 'El centro o código de inventario excede la longitud permitida.'
    if numero < 1:
        return None, 'El número de máquina debe ser mayor que cero.'
    if marca and len(marca) > 100:
        return None, 'La marca/modelo no puede exceder 100 caracteres.'
    if ram and len(ram) > 20:
        return None, 'La RAM no puede exceder 20 caracteres.'
    if estatus not in ESTATUS_EQUIPO_VALIDOS:
        return None, 'Estatus no válido.'

    return (centro_id, codigo, numero, marca, ram, estatus), None


def normalizar_usuario_id(raw_id):
    """Convierte usuario_id a entero positivo o None si no es válido."""
    try:
        uid = int(raw_id)
        return uid if uid > 0 else None
    except (TypeError, ValueError):
        return None


def registrar_historial_inventario(cursor, equipo_id, usuario_id, tipo_movimiento, valor_anterior, valor_nuevo):
    """Inserta un registro de auditoría dentro de la transacción activa."""
    cursor.execute("""
        INSERT INTO historial_inventario
            (equipo_id, usuario_id, tipo_movimiento, valor_anterior, valor_nuevo)
        VALUES (%s, %s, %s, %s, %s)
    """, (equipo_id, usuario_id, tipo_movimiento, valor_anterior, valor_nuevo))


# 1. Servir el frontend (index.html, css/, js/, img/)
@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


@app.route('/img/<path:filename>')
def serve_img(filename):
    img_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'img')
    return send_from_directory(img_dir, filename)


@app.route('/uploads/credenciales/<path:filename>')
def serve_credencial(filename):
    return send_from_directory(UPLOAD_CREDENCIALES_DIR, filename)


# 1.5 Estado general (Centros, Equipos, Reservaciones, Tickets, Preventivos e Histórico)
@app.route('/api/estado-general', methods=['GET'])
def api_estado_general():
    conn = None
    cursor = None

    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            SELECT id, nombre, edificio, capacidad_maxima
            FROM centroscomputo
            ORDER BY id
        """)
        centros = cursor.fetchall()

        cursor.execute("""
            SELECT
                e.id,
                e.centro_id,
                e.codigo_inventario,
                e.numero_maquina,
                e.marca_modelo,
                e.ram,
                e.estatus,
                r.id AS reserva_id,
                r.tipo_reserva,
                r.motivo AS reserva_motivo,
                u.nombre AS usuario_nombre,
                u.matricula AS usuario_matricula
            FROM equipos e
            LEFT JOIN reservaciones r
                ON r.estatus = 'Activa'
                AND (
                    (r.tipo_reserva = 'Individual' AND r.equipo_id = e.id)
                    OR (r.tipo_reserva = 'CentroCompleto' AND r.centro_id = e.centro_id AND e.estatus = 'Ocupada')
                )
            LEFT JOIN usuarios u ON r.usuario_id = u.id
            ORDER BY e.centro_id, e.numero_maquina
        """)
        equipos = cursor.fetchall()

        cursor.execute("""
            SELECT
                r.id,
                r.usuario_id,
                u.nombre AS usuario_nombre,
                u.matricula AS usuario_matricula,
                u.rol AS usuario_rol,
                r.equipo_id,
                e.codigo_inventario,
                r.centro_id,
                r.tipo_reserva,
                r.motivo,
                r.turno,
                r.credencial_archivo,
                DATE_FORMAT(r.fecha_inicio, '%Y-%m-%d %H:%i:%s') AS fecha_inicio,
                r.estatus
            FROM reservaciones r
            JOIN usuarios u ON r.usuario_id = u.id
            LEFT JOIN equipos e ON r.equipo_id = e.id
            WHERE r.estatus = 'Activa'
            ORDER BY r.fecha_inicio DESC
        """)
        reservaciones_activas = cursor.fetchall()

        cursor.execute("""
            SELECT
                t.id,
                t.folio,
                t.ubicacion,
                t.equipo_id,
                t.categoria,
                t.creado_por_id,
                t.rol_creador,
                t.docente_solicitante,
                t.importancia,
                t.descripcion,
                COALESCE(t.mensaje_admin, '') AS mensaje_admin,
                t.estatus,
                DATE_FORMAT(t.fecha_reporte, '%H:%i') AS hora_reporte,
                DATE_FORMAT(t.fecha_creacion, '%H:%i') AS hora_creacion,
                DATE_FORMAT(t.fecha_creacion, '%Y-%m-%d %H:%i:%s') AS fecha_creacion_full,
                t.atendido_por_id,
                COALESCE(u.nombre, '') AS atendido_por_nombre,
                DATE_FORMAT(t.fecha_atencion, '%H:%i') AS hora_atencion,
                COALESCE(t.trabajo_realizado, '') AS trabajo_realizado
            FROM tickets t
            LEFT JOIN usuarios u ON t.atendido_por_id = u.id
            ORDER BY FIELD(t.importancia, 'Alta', 'Media', 'Baja'), t.fecha_creacion DESC
        """)
        tickets = cursor.fetchall()

        cursor.execute("""
            SELECT
                rp.id,
                rp.folio,
                rp.ubicacion,
                rp.reportado_por_id,
                COALESCE(u_rep.nombre, 'Usuario UV') AS reportado_por_nombre,
                COALESCE(u_rep.rol, '') AS reportado_por_rol,
                rp.condiciones,
                rp.estatus,
                DATE_FORMAT(rp.fecha_reporte, '%Y-%m-%d %H:%i') AS fecha_hora,
                rp.atendido_por_id,
                COALESCE(u_ate.nombre, '') AS atendido_por_nombre
            FROM reportespreventivos rp
            LEFT JOIN usuarios u_rep ON rp.reportado_por_id = u_rep.id
            LEFT JOIN usuarios u_ate ON rp.atendido_por_id = u_ate.id
            ORDER BY rp.fecha_reporte DESC, rp.id DESC
            LIMIT 150
        """)
        reportes_preventivos = cursor.fetchall()

        cursor.execute("""
            SELECT
                hs.id,
                hs.categoria,
                hs.titulo,
                COALESCE(hs.palabras_clave, '') AS palabras_clave,
                hs.ocurrencia_previa,
                hs.solucion_aplicada,
                hs.sugerencias_paso_a_paso,
                hs.creado_por_id,
                DATE_FORMAT(hs.fecha_registro, '%Y-%m-%d %H:%i:%s') AS fecha_registro
            FROM historicosoluciones hs
            ORDER BY hs.id DESC
        """)
        historico_soluciones = cursor.fetchall()

        return jsonify({
            'ok': True,
            'centros': centros,
            'equipos': equipos,
            'reservaciones_activas': reservaciones_activas,
            'tickets': tickets,
            'reportes_preventivos': reportes_preventivos,
            'historico_soluciones': historico_soluciones
        })

    except Error as e:
        return jsonify({
            'ok': False,
            'error': str(e)
        }), 500

    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 2. Consultar, crear y eliminar Usuarios
@app.route('/api/usuarios', methods=['GET'])
def get_usuarios():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT id, rol, nombre, matricula, genero, programa_educativo,
                   seccion, correo, activo
            FROM Usuarios
            ORDER BY id ASC
        """)
        rows = cursor.fetchall()
        for r in rows:
            r['horario'] = ''
        return jsonify(rows)
    except Error as e:
        return jsonify({'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/usuarios', methods=['POST'])
def create_usuario():
    data = request.get_json() or {}
    rol = data.get('rol', 'Estudiante').strip()
    nombre = data.get('nombre', '').strip()
    matricula = data.get('matricula', '').strip()
    genero = data.get('genero', 'Masculino').strip()
    programa = data.get('programa_educativo', '').strip()
    seccion = data.get('seccion', '').strip() or None
    correo = data.get('correo', '').strip()

    password = data.get('password', '').strip() or matricula

    if not nombre or not matricula or not correo:
        return jsonify({'ok': False, 'error': 'Nombre, matrícula y correo son obligatorios.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        hashed_pw = generate_password_hash(password)
        cursor.execute("""
            INSERT INTO Usuarios
                (rol, nombre, matricula, genero, programa_educativo, seccion, correo, password_hash, activo)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 1)
        """, (rol, nombre, matricula, genero, programa, seccion, correo, hashed_pw))
        conn.commit()

        return jsonify({
            'ok': True,
            'id': cursor.lastrowid,
            'temp_password': password,
            'message': f'Usuario creado. Contraseña inicial: {password}'
        }), 201
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        if getattr(e, 'errno', None) == 1062:
            return jsonify({'ok': False, 'error': f'La matrícula ({matricula}) o correo ya está registrada en el sistema.'}), 409
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/usuarios/<int:user_id>', methods=['DELETE'])
def delete_usuario(user_id):
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT id, nombre, rol FROM Usuarios WHERE id = %s", (user_id,))
        usuario = cursor.fetchone()
        if not usuario:
            return jsonify({'ok': False, 'error': 'Usuario no encontrado.'}), 404

        cursor.execute("DELETE FROM Usuarios WHERE id = %s", (user_id,))
        conn.commit()
        return jsonify({
            'ok': True,
            'message': f"Usuario {usuario['nombre']} eliminado correctamente."
        })
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        if getattr(e, 'errno', None) == 1451:
            return jsonify({
                'ok': False,
                'error': 'No se puede eliminar porque este usuario tiene reservaciones o tickets asociados.'
            }), 409
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 3. Equipos, Historial y Exportación a Excel
@app.route('/api/equipos', methods=['GET'])
def get_equipos():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT e.id, e.centro_id, c.nombre AS centro_nombre,
                   e.codigo_inventario, e.numero_maquina, e.marca_modelo,
                   e.ram, e.estatus
            FROM Equipos e
            JOIN CentrosComputo c ON e.centro_id = c.id
            ORDER BY e.centro_id, e.numero_maquina
        """)
        return jsonify(cursor.fetchall())
    except Error as e:
        return jsonify({'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/equipos', methods=['POST'])
def create_equipo():
    data = request.get_json(silent=True) or {}
    valores, error = validar_payload_equipo(data)
    if error:
        return jsonify({'ok': False, 'error': error}), 400

    centro_id, codigo, numero, marca, ram, estatus = valores
    usuario_id = normalizar_usuario_id(data.get('usuario_id'))
    conn = None
    cursor = None

    try:
        conn = get_db()
        cursor = conn.cursor()

        cursor.execute('SELECT id FROM centroscomputo WHERE id = %s', (centro_id,))
        if not cursor.fetchone():
            return jsonify({'ok': False, 'error': 'El centro de cómputo indicado no existe.'}), 404

        if usuario_id is not None:
            cursor.execute('SELECT id FROM usuarios WHERE id = %s', (usuario_id,))
            if not cursor.fetchone():
                usuario_id = None

        cursor.execute("""
            INSERT INTO equipos
                (centro_id, codigo_inventario, numero_maquina,
                 marca_modelo, ram, estatus)
            VALUES (%s, %s, %s, %s, %s, %s)
        """, (centro_id, codigo, numero, marca, ram, estatus))
        nuevo_id = cursor.lastrowid

        resumen_nuevo = (
            f"CC: {centro_id} | #{numero} | Código: {codigo} | "
            f"Marca: {marca or 'Sin especificar'} | RAM: {ram or 'Sin especificar'} | "
            f"Estatus: {estatus}"
        )
        registrar_historial_inventario(
            cursor, nuevo_id, usuario_id, 'Alta', None, resumen_nuevo
        )

        conn.commit()
        return jsonify({
            'ok': True,
            'id': nuevo_id,
            'message': 'Equipo registrado correctamente.'
        }), 201

    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        if getattr(e, 'errno', None) == 1062:
            return jsonify({'ok': False, 'error': 'Ese código de inventario ya está registrado.'}), 409
        return jsonify({'ok': False, 'error': str(e)}), 500

    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/equipos/<int:equipo_id>', methods=['PUT'])
def update_equipo(equipo_id):
    data = request.get_json(silent=True) or {}
    valores, error = validar_payload_equipo(data)
    if error:
        return jsonify({'ok': False, 'error': error}), 400

    centro_id, codigo, numero, marca, ram, estatus = valores
    usuario_id = normalizar_usuario_id(data.get('usuario_id'))
    conn = None
    cursor = None

    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute('SELECT * FROM equipos WHERE id = %s', (equipo_id,))
        actual = cursor.fetchone()
        if not actual:
            return jsonify({'ok': False, 'error': 'El equipo no existe.'}), 404

        cursor.execute('SELECT id FROM centroscomputo WHERE id = %s', (centro_id,))
        if not cursor.fetchone():
            return jsonify({'ok': False, 'error': 'El centro de cómputo indicado no existe.'}), 404

        if usuario_id is not None:
            cursor.execute('SELECT id FROM usuarios WHERE id = %s', (usuario_id,))
            if not cursor.fetchone():
                usuario_id = None

        cursor.execute("""
            SELECT COUNT(*) AS total
            FROM reservaciones
            WHERE equipo_id = %s AND estatus = 'Activa'
        """, (equipo_id,))
        reserva_equipo = cursor.fetchone()['total']

        cursor.execute("""
            SELECT COUNT(*) AS total
            FROM reservaciones
            WHERE centro_id IN (%s, %s)
              AND tipo_reserva = 'CentroCompleto'
              AND estatus = 'Activa'
        """, (actual['centro_id'], centro_id))
        reserva_centro = cursor.fetchone()['total']

        if reserva_equipo or reserva_centro:
            identidad_modificada = (
                centro_id != actual['centro_id'] or
                codigo != actual['codigo_inventario'] or
                numero != actual['numero_maquina'] or
                estatus != actual['estatus']
            )
            if identidad_modificada:
                return jsonify({
                    'ok': False,
                    'error': 'El equipo pertenece a una reservación activa. Solo puedes actualizar marca/modelo y RAM hasta que se libere.'
                }), 409

        comparaciones = [
            ('CC', actual['centro_id'], centro_id),
            ('Número', str(actual['numero_maquina']), str(numero)),
            ('Código', actual['codigo_inventario'], codigo),
            ('Marca', actual['marca_modelo'] or 'Sin especificar', marca or 'Sin especificar'),
            ('RAM', actual['ram'] or 'Sin especificar', ram or 'Sin especificar'),
            ('Estatus', actual['estatus'], estatus)
        ]
        cambios_ant = []
        cambios_nvo = []
        campos_cambiados = []

        for etiqueta, val_ant, val_nvo in comparaciones:
            if val_ant != val_nvo:
                campos_cambiados.append(etiqueta)
                cambios_ant.append(f"{etiqueta}: {val_ant}")
                cambios_nvo.append(f"{etiqueta}: {val_nvo}")

        cursor.execute("""
            UPDATE equipos
            SET centro_id = %s,
                codigo_inventario = %s,
                numero_maquina = %s,
                marca_modelo = %s,
                ram = %s,
                estatus = %s
            WHERE id = %s
        """, (centro_id, codigo, numero, marca, ram, estatus, equipo_id))

        if campos_cambiados:
            tipo_mov = 'CambioEstatus' if campos_cambiados == ['Estatus'] else 'Edicion'
            registrar_historial_inventario(
                cursor,
                equipo_id,
                usuario_id,
                tipo_mov,
                ' | '.join(cambios_ant),
                ' | '.join(cambios_nvo)
            )

        conn.commit()
        return jsonify({
            'ok': True,
            'message': 'Equipo actualizado correctamente.'
        })

    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        if getattr(e, 'errno', None) == 1062:
            return jsonify({'ok': False, 'error': 'Ese código de inventario ya pertenece a otro equipo.'}), 409
        return jsonify({'ok': False, 'error': str(e)}), 500

    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/equipos/historial', methods=['GET'])
def get_historial_inventario():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT
                h.id,
                h.equipo_id,
                e.centro_id,
                e.codigo_inventario,
                h.usuario_id,
                COALESCE(u.nombre, 'Administrador') AS usuario_nombre,
                h.tipo_movimiento,
                h.valor_anterior,
                h.valor_nuevo,
                DATE_FORMAT(h.fecha_movimiento, '%Y-%m-%d %H:%i:%s') AS fecha_movimiento
            FROM historial_inventario h
            JOIN equipos e ON h.equipo_id = e.id
            LEFT JOIN usuarios u ON h.usuario_id = u.id
            ORDER BY h.fecha_movimiento DESC, h.id DESC
            LIMIT 100
        """)
        return jsonify({'ok': True, 'historial': cursor.fetchall()})
    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/equipos/exportar-excel', methods=['GET'])
def exportar_equipos_excel():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            SELECT
                e.centro_id,
                c.nombre AS centro_nombre,
                e.numero_maquina,
                e.codigo_inventario,
                COALESCE(e.marca_modelo, 'Sin especificar') AS marca_modelo,
                COALESCE(e.ram, 'Sin especificar') AS ram,
                e.estatus
            FROM equipos e
            JOIN centroscomputo c ON e.centro_id = c.id
            ORDER BY e.centro_id, e.numero_maquina
        """)
        equipos = cursor.fetchall()

        cursor.execute("""
            SELECT
                c.id AS centro_id,
                c.nombre AS centro_nombre,
                COUNT(e.id) AS total,
                SUM(CASE WHEN e.estatus = 'Disponible' THEN 1 ELSE 0 END) AS disponible,
                SUM(CASE WHEN e.estatus = 'Ocupada' THEN 1 ELSE 0 END) AS ocupada,
                SUM(CASE WHEN e.estatus = 'Mantenimiento' THEN 1 ELSE 0 END) AS mantenimiento,
                SUM(CASE WHEN e.estatus = 'Baja' THEN 1 ELSE 0 END) AS baja
            FROM centroscomputo c
            LEFT JOIN equipos e ON e.centro_id = c.id
            GROUP BY c.id, c.nombre
            ORDER BY c.id
        """)
        resumen = cursor.fetchall()

        wb = Workbook()

        header_fill = PatternFill(start_color='1E3A8A', end_color='1E3A8A', fill_type='solid')
        sub_fill = PatternFill(start_color='15803D', end_color='15803D', fill_type='solid')
        total_fill = PatternFill(start_color='E2E8F0', end_color='E2E8F0', fill_type='solid')
        header_font = Font(color='FFFFFF', bold=True, size=11)
        bold_font = Font(bold=True, size=10)
        thin_border = Border(
            left=Side(style='thin', color='CBD5E1'),
            right=Side(style='thin', color='CBD5E1'),
            top=Side(style='thin', color='CBD5E1'),
            bottom=Side(style='thin', color='CBD5E1')
        )

        ws_inv = wb.active
        ws_inv.title = 'Inventario'

        encabezados = [
            'Centro de Cómputo', 'Nombre del Centro', 'Número de Máquina',
            'Código de Inventario', 'Marca / Modelo', 'RAM', 'Estatus'
        ]
        ws_inv.append(encabezados)

        for col_idx in range(1, len(encabezados) + 1):
            cell = ws_inv.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal='center', vertical='center')
            cell.border = thin_border

        for eq in equipos:
            ws_inv.append([
                eq['centro_id'],
                eq['centro_nombre'],
                eq['numero_maquina'],
                eq['codigo_inventario'],
                eq['marca_modelo'],
                eq['ram'],
                eq['estatus']
            ])

        for row in ws_inv.iter_rows(min_row=2, max_row=ws_inv.max_row, min_col=1, max_col=7):
            for cell in row:
                cell.border = thin_border
                if cell.column in (1, 3, 7):
                    cell.alignment = Alignment(horizontal='center')

        anchos_inv = [20, 26, 20, 24, 26, 16, 16]
        for idx, ancho in enumerate(anchos_inv, start=1):
            ws_inv.column_dimensions[ws_inv.cell(row=1, column=idx).column_letter].width = ancho

        ws_res = wb.create_sheet(title='Resumen')
        encabezados_res = [
            'Centro', 'Nombre del Centro', 'Total Equipos',
            'Disponible', 'Ocupada', 'Mantenimiento', 'Baja'
        ]
        ws_res.append(encabezados_res)

        for col_idx in range(1, len(encabezados_res) + 1):
            cell = ws_res.cell(row=1, column=col_idx)
            cell.fill = sub_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal='center', vertical='center')
            cell.border = thin_border

        totales = [0, 0, 0, 0, 0]
        for r in resumen:
            vals = [
                int(r['total'] or 0),
                int(r['disponible'] or 0),
                int(r['ocupada'] or 0),
                int(r['mantenimiento'] or 0),
                int(r['baja'] or 0)
            ]
            for i in range(5):
                totales[i] += vals[i]

            ws_res.append([r['centro_id'], r['centro_nombre'], *vals])

        ws_res.append(['TOTAL', 'Todos los Centros', *totales])

        for row_idx in range(2, ws_res.max_row + 1):
            es_total = (row_idx == ws_res.max_row)
            for col_idx in range(1, 8):
                cell = ws_res.cell(row=row_idx, column=col_idx)
                cell.border = thin_border
                if col_idx != 2:
                    cell.alignment = Alignment(horizontal='center')
                if es_total:
                    cell.fill = total_fill
                    cell.font = bold_font

        anchos_res = [14, 26, 16, 14, 14, 16, 12]
        for idx, ancho in enumerate(anchos_res, start=1):
            ws_res.column_dimensions[ws_res.cell(row=1, column=idx).column_letter].width = ancho

        output = io.BytesIO()
        wb.save(output)
        output.seek(0)

        fecha_str = datetime.now().strftime('%Y%m%d_%H%M')
        filename = f'Inventario_DSS_FCA_UV_{fecha_str}.xlsx'

        return send_file(
            output,
            as_attachment=True,
            download_name=filename,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )

    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 3.5. Reservaciones y Liberación (Transaccional con MySQL)
def obtener_turno_actual():
    return 'Matutino' if datetime.now().hour < 14 else 'Vespertino'


@app.route('/api/reservaciones', methods=['GET'])
def get_reservaciones():
    estatus = request.args.get('estatus', '').strip()
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        query = """
            SELECT
                r.id,
                r.usuario_id,
                u.nombre AS usuario_nombre,
                u.matricula AS usuario_matricula,
                u.rol AS usuario_rol,
                r.equipo_id,
                e.codigo_inventario,
                r.centro_id,
                r.tipo_reserva,
                r.motivo,
                r.turno,
                r.credencial_archivo,
                DATE_FORMAT(r.fecha_inicio, '%Y-%m-%d %H:%i:%s') AS fecha_inicio,
                DATE_FORMAT(r.fecha_liberacion, '%Y-%m-%d %H:%i:%s') AS fecha_liberacion,
                r.liberado_por,
                r.estatus
            FROM reservaciones r
            JOIN usuarios u ON r.usuario_id = u.id
            LEFT JOIN equipos e ON r.equipo_id = e.id
        """
        params = []
        if estatus in ('Activa', 'Finalizada'):
            query += " WHERE r.estatus = %s"
            params.append(estatus)

        query += " ORDER BY r.fecha_inicio DESC LIMIT 200"
        cursor.execute(query, tuple(params))

        return jsonify({'ok': True, 'reservaciones': cursor.fetchall()})
    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/reservaciones', methods=['POST'])
def create_reservacion():
    if request.content_type and 'multipart/form-data' in request.content_type:
        data = request.form
        centros_ids = request.form.getlist('centros_ids')
        credencial_file = request.files.get('credencial')
    else:
        data = request.get_json(silent=True) or {}
        centros_ids = data.get('centros_ids') or []
        credencial_file = None

    usuario_id = normalizar_usuario_id(session.get('usuario_id') or data.get('usuario_id'))
    tipo_reserva = str(data.get('tipo_reserva') or 'Individual').strip()
    motivo = str(data.get('motivo') or '').strip()
    turno = str(data.get('turno') or obtener_turno_actual()).strip()

    if not usuario_id:
        return jsonify({'ok': False, 'error': 'Usuario autenticado no válido.'}), 400
    if tipo_reserva not in ('Individual', 'CentroCompleto'):
        return jsonify({'ok': False, 'error': 'Tipo de reserva no válido.'}), 400
    if not motivo or len(motivo) > 150:
        return jsonify({'ok': False, 'error': 'El motivo es obligatorio (máx. 150 caracteres).'}), 400
    if turno not in ('Matutino', 'Vespertino'):
        turno = obtener_turno_actual()

    credencial_archivo = None
    if credencial_file:
        credencial_archivo, img_err = guardar_credencial_imagen(credencial_file)
        if img_err:
            return jsonify({'ok': False, 'error': img_err}), 400
    else:
        return jsonify({'ok': False, 'error': 'Debes subir una foto o captura de tu credencial UV.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute('SELECT id, rol, nombre FROM usuarios WHERE id = %s AND activo = 1', (usuario_id,))
        usuario = cursor.fetchone()
        if not usuario:
            return jsonify({'ok': False, 'error': 'El usuario no existe o está inactivo.'}), 404

        if usuario['rol'] == 'Estudiante':
            if tipo_reserva != 'Individual':
                return jsonify({'ok': False, 'error': 'Los estudiantes solo pueden solicitar 1 equipo individual.'}), 403

            cursor.execute("""
                SELECT id FROM reservaciones
                WHERE usuario_id = %s AND estatus = 'Activa'
                FOR UPDATE
            """, (usuario_id,))
            if cursor.fetchone():
                conn.rollback()
                return jsonify({
                    'ok': False,
                    'error': 'Ya tienes una máquina reservada activa. Libérala antes de solicitar otra.'
                }), 409

        if tipo_reserva == 'Individual':
            equipo_id = normalizar_usuario_id(data.get('equipo_id'))
            if not equipo_id:
                return jsonify({'ok': False, 'error': 'Debes seleccionar un equipo válido.'}), 400

            cursor.execute("""
                SELECT id, centro_id, codigo_inventario, estatus
                FROM equipos
                WHERE id = %s
                FOR UPDATE
            """, (equipo_id,))
            equipo = cursor.fetchone()

            if not equipo:
                conn.rollback()
                return jsonify({'ok': False, 'error': 'El equipo seleccionado no existe.'}), 404
            if equipo['estatus'] != 'Disponible':
                conn.rollback()
                return jsonify({
                    'ok': False,
                    'error': f"El equipo {equipo['codigo_inventario']} ya no está disponible ({equipo['estatus']})."
                }), 409

            cursor.execute("""
                SELECT id FROM reservaciones
                WHERE equipo_id = %s AND estatus = 'Activa'
                FOR UPDATE
            """, (equipo_id,))
            if cursor.fetchone():
                conn.rollback()
                return jsonify({'ok': False, 'error': 'Ese equipo ya tiene una reservación activa.'}), 409

            cursor.execute("""
                INSERT INTO reservaciones
                    (usuario_id, equipo_id, centro_id, tipo_reserva, motivo, turno, credencial_archivo, estatus)
                VALUES (%s, %s, %s, 'Individual', %s, %s, %s, 'Activa')
            """, (usuario_id, equipo_id, equipo['centro_id'], motivo, turno, credencial_archivo))
            reserva_id = cursor.lastrowid

            cursor.execute("""
                UPDATE equipos
                SET estatus = 'Ocupada'
                WHERE id = %s
            """, (equipo_id,))

            conn.commit()
            return jsonify({
                'ok': True,
                'id': reserva_id,
                'message': f"Equipo {equipo['codigo_inventario']} reservado correctamente."
            }), 201

        if usuario['rol'] not in ('Docente', 'Admin'):
            return jsonify({'ok': False, 'error': 'Solo Docentes o Administradores pueden reservar un centro completo.'}), 403

        if not isinstance(centros_ids, list) or not centros_ids:
            centro_unico = str(data.get('centro_id') or '').strip().upper()
            if centro_unico:
                centros_ids = [centro_unico]
            else:
                return jsonify({'ok': False, 'error': 'Selecciona al menos un Centro de Cómputo.'}), 400

        centros_limpios = list(dict.fromkeys([str(c).strip().upper() for c in centros_ids if str(c).strip()]))
        total_equipos_reservados = 0
        reservas_creadas = []

        for cid in centros_limpios:
            cursor.execute('SELECT id FROM centroscomputo WHERE id = %s', (cid,))
            if not cursor.fetchone():
                conn.rollback()
                return jsonify({'ok': False, 'error': f'El centro {cid} no existe.'}), 404

            cursor.execute("""
                SELECT id FROM reservaciones
                WHERE centro_id = %s AND tipo_reserva = 'CentroCompleto' AND estatus = 'Activa'
                FOR UPDATE
            """, (cid,))
            if cursor.fetchone():
                conn.rollback()
                return jsonify({'ok': False, 'error': f'El centro {cid} ya tiene una reservación de centro completo activa.'}), 409

            cursor.execute("""
                SELECT id FROM equipos
                WHERE centro_id = %s AND estatus = 'Disponible'
                FOR UPDATE
            """, (cid,))
            disponibles = cursor.fetchall()
            if not disponibles:
                conn.rollback()
                return jsonify({'ok': False, 'error': f'No hay equipos disponibles en {cid}.'}), 409

            cursor.execute("""
                INSERT INTO reservaciones
                    (usuario_id, equipo_id, centro_id, tipo_reserva, motivo, turno, credencial_archivo, estatus)
                VALUES (%s, NULL, %s, 'CentroCompleto', %s, %s, %s, 'Activa')
            """, (usuario_id, cid, motivo, turno, credencial_archivo))
            reservas_creadas.append(cursor.lastrowid)

            cursor.execute("""
                UPDATE equipos
                SET estatus = 'Ocupada'
                WHERE centro_id = %s AND estatus = 'Disponible'
            """, (cid,))
            total_equipos_reservados += cursor.rowcount

        conn.commit()
        return jsonify({
            'ok': True,
            'reservas_ids': reservas_creadas,
            'equipos_reservados': total_equipos_reservados,
            'message': f"Se reservaron {total_equipos_reservados} equipos en {', '.join(centros_limpios)}."
        }), 201

    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/reservaciones/<int:reserva_id>/liberar', methods=['PUT'])
def liberar_mi_reservacion(reserva_id):
    data = request.get_json(silent=True) or {}
    usuario_id = normalizar_usuario_id(session.get('usuario_id') or data.get('usuario_id'))

    if not usuario_id:
        return jsonify({'ok': False, 'error': 'Usuario autenticado no válido.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute('SELECT id, rol FROM usuarios WHERE id = %s AND activo = 1', (usuario_id,))
        usuario = cursor.fetchone()
        if not usuario:
            return jsonify({'ok': False, 'error': 'Usuario no encontrado.'}), 404

        cursor.execute("""
            SELECT id, usuario_id, equipo_id, centro_id, tipo_reserva, estatus
            FROM reservaciones
            WHERE id = %s
            FOR UPDATE
        """, (reserva_id,))
        reserva = cursor.fetchone()

        if not reserva:
            conn.rollback()
            return jsonify({'ok': False, 'error': 'Reservación no encontrada.'}), 404
        if reserva['estatus'] != 'Activa':
            conn.rollback()
            return jsonify({'ok': False, 'error': 'Esta reservación ya fue finalizada.'}), 409

        if reserva['usuario_id'] != usuario_id and usuario['rol'] != 'Admin':
            conn.rollback()
            return jsonify({'ok': False, 'error': 'No tienes permiso para liberar la reservación de otro usuario.'}), 403

        cursor.execute("""
            UPDATE reservaciones
            SET estatus = 'Finalizada',
                fecha_liberacion = NOW(),
                liberado_por = %s
            WHERE id = %s
        """, (usuario_id, reserva_id))

        if reserva['tipo_reserva'] == 'Individual' and reserva['equipo_id']:
            cursor.execute("""
                UPDATE equipos
                SET estatus = 'Disponible'
                WHERE id = %s AND estatus = 'Ocupada'
            """, (reserva['equipo_id'],))
            msg = 'Tu equipo fue liberado correctamente.'
        else:
            cursor.execute("""
                UPDATE equipos
                SET estatus = 'Disponible'
                WHERE centro_id = %s AND estatus = 'Ocupada'
            """, (reserva['centro_id'],))
            msg = f"Tu reservación de {reserva['centro_id']} fue liberada correctamente."

        conn.commit()
        return jsonify({'ok': True, 'message': msg})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/reservaciones/liberar-equipo/<int:equipo_id>', methods=['PUT'])
def liberar_equipo(equipo_id):
    data = request.get_json(silent=True) or {}
    liberado_por = normalizar_usuario_id(session.get('usuario_id') or data.get('liberado_por'))

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            SELECT id, centro_id, codigo_inventario, estatus
            FROM equipos
            WHERE id = %s
            FOR UPDATE
        """, (equipo_id,))
        equipo = cursor.fetchone()
        if not equipo:
            conn.rollback()
            return jsonify({'ok': False, 'error': 'El equipo no existe.'}), 404

        if equipo['estatus'] != 'Ocupada':
            conn.rollback()
            return jsonify({'ok': False, 'error': f"El equipo {equipo['codigo_inventario']} no está ocupado."}), 409

        cursor.execute("""
            UPDATE reservaciones
            SET estatus = 'Finalizada',
                fecha_liberacion = NOW(),
                liberado_por = %s
            WHERE equipo_id = %s
              AND tipo_reserva = 'Individual'
              AND estatus = 'Activa'
        """, (liberado_por, equipo_id))

        cursor.execute("""
            UPDATE equipos
            SET estatus = 'Disponible'
            WHERE id = %s
        """, (equipo_id,))

        conn.commit()
        return jsonify({
            'ok': True,
            'message': f"Equipo {equipo['codigo_inventario']} liberado correctamente."
        })
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/reservaciones/liberar-centros', methods=['PUT'])
def liberar_centros():
    data = request.get_json(silent=True) or {}
    centros_ids = data.get('centros_ids') or []
    liberado_por = normalizar_usuario_id(session.get('usuario_id') or data.get('liberado_por'))

    if not isinstance(centros_ids, list) or not centros_ids:
        return jsonify({'ok': False, 'error': 'Selecciona al menos un Centro de Cómputo.'}), 400

    centros_limpios = list(dict.fromkeys([str(c).strip().upper() for c in centros_ids if str(c).strip()]))

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        total_liberados = 0

        for cid in centros_limpios:
            cursor.execute("""
                UPDATE reservaciones
                SET estatus = 'Finalizada',
                    fecha_liberacion = NOW(),
                    liberado_por = %s
                WHERE centro_id = %s
                  AND estatus = 'Activa'
            """, (liberado_por, cid))

            cursor.execute("""
                UPDATE equipos
                SET estatus = 'Disponible'
                WHERE centro_id = %s
                  AND estatus = 'Ocupada'
            """, (cid,))
            total_liberados += cursor.rowcount

        conn.commit()
        return jsonify({
            'ok': True,
            'equipos_liberados': total_liberados,
            'message': f"Se liberaron {total_liberados} equipos en {', '.join(centros_limpios)}."
        })
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 4. Tickets de Incidentes (CRUD Completo conectado a MySQL)
def generar_folio_ticket(cursor):
    cursor.execute("SELECT COALESCE(MAX(id), 0) + 1 AS siguiente FROM tickets")
    row = cursor.fetchone()
    num = 100 + int(row['siguiente'] if isinstance(row, dict) else row[0])
    return f"TKT-{num}"


def construir_fecha_reporte(hora_str):
    hoy = datetime.now().strftime('%Y-%m-%d')
    hora_limpia = str(hora_str or '').strip()
    if len(hora_limpia) == 5 and ':' in hora_limpia:
        return f"{hoy} {hora_limpia}:00"
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')


@app.route('/api/tickets', methods=['GET'])
def get_tickets():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT
                t.id,
                t.folio,
                t.ubicacion,
                t.equipo_id,
                t.categoria,
                t.creado_por_id,
                t.rol_creador,
                t.docente_solicitante,
                t.importancia,
                t.descripcion,
                COALESCE(t.mensaje_admin, '') AS mensaje_admin,
                t.estatus,
                DATE_FORMAT(t.fecha_reporte, '%H:%i') AS hora_reporte,
                DATE_FORMAT(t.fecha_creacion, '%H:%i') AS hora_creacion,
                t.atendido_por_id,
                COALESCE(u.nombre, '') AS atendido_por_nombre,
                DATE_FORMAT(t.fecha_atencion, '%H:%i') AS hora_atencion,
                COALESCE(t.trabajo_realizado, '') AS trabajo_realizado
            FROM tickets t
            LEFT JOIN usuarios u ON t.atendido_por_id = u.id
            ORDER BY FIELD(t.importancia, 'Alta', 'Media', 'Baja'), t.fecha_creacion DESC
        """)
        return jsonify({'ok': True, 'tickets': cursor.fetchall()})
    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/tickets', methods=['POST'])
def create_ticket():
    data = request.get_json(silent=True) or {}
    ubicacion = str(data.get('ubicacion') or '').strip()
    categoria = str(data.get('categoria') or 'General').strip()
    creado_por_id = normalizar_usuario_id(session.get('usuario_id') or data.get('creado_por_id'))
    rol_creador = str(data.get('rol_creador') or 'Admin').strip()
    docente_solicitante = str(data.get('docente_solicitante') or '').strip()
    importancia = str(data.get('importancia') or 'Media').strip()
    descripcion = str(data.get('descripcion') or '').strip()
    mensaje_admin = str(data.get('mensaje_admin') or '').strip() or None
    equipo_id = normalizar_usuario_id(data.get('equipo_id'))
    fecha_reporte = construir_fecha_reporte(data.get('hora_reporte'))

    if not ubicacion or not docente_solicitante or not descripcion:
        return jsonify({'ok': False, 'error': 'Ubicación, solicitante y descripción son obligatorios.'}), 400
    if not creado_por_id:
        return jsonify({'ok': False, 'error': 'Usuario autenticado no válido.'}), 400
    if rol_creador not in ROL_CREADOR_VALIDO:
        return jsonify({'ok': False, 'error': 'Rol creador no válido.'}), 400
    if importancia not in IMPORTANCIA_VALIDA:
        importancia = 'Media'

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        folio = generar_folio_ticket(cursor)

        if equipo_id is not None:
            cursor.execute("SELECT id, estatus FROM equipos WHERE id = %s FOR UPDATE", (equipo_id,))
            eq = cursor.fetchone()
            if not eq:
                conn.rollback()
                return jsonify({'ok': False, 'error': 'El equipo reportado no existe.'}), 404
            if eq['estatus'] == 'Ocupada':
                conn.rollback()
                return jsonify({'ok': False, 'error': 'El equipo está ocupado; libéralo antes de enviarlo a mantenimiento.'}), 409

            cursor.execute("UPDATE equipos SET estatus = 'Mantenimiento' WHERE id = %s", (equipo_id,))

        cursor.execute("""
            INSERT INTO tickets
                (folio, ubicacion, equipo_id, categoria, creado_por_id, rol_creador,
                 docente_solicitante, importancia, descripcion, mensaje_admin,
                 estatus, fecha_reporte)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'Sin atender', %s)
        """, (
            folio, ubicacion[:80], equipo_id, categoria[:50], creado_por_id,
            rol_creador, docente_solicitante[:120], importancia, descripcion,
            mensaje_admin, fecha_reporte
        ))
        nuevo_id = cursor.lastrowid
        conn.commit()

        return jsonify({
            'ok': True,
            'id': nuevo_id,
            'folio': folio,
            'message': f'Ticket {folio} registrado correctamente en MySQL.'
        }), 201
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/tickets/<int:ticket_id>/tomar', methods=['PUT'])
def tomar_ticket(ticket_id):
    data = request.get_json(silent=True) or {}
    atendido_por_id = normalizar_usuario_id(session.get('usuario_id') or data.get('atendido_por_id'))
    if not atendido_por_id:
        return jsonify({'ok': False, 'error': 'Identificador de Servicio Social no válido.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT id, folio, estatus FROM tickets WHERE id = %s FOR UPDATE", (ticket_id,))
        tkt = cursor.fetchone()
        if not tkt:
            conn.rollback()
            return jsonify({'ok': False, 'error': 'Ticket no encontrado.'}), 404
        if tkt['estatus'] != 'Sin atender':
            conn.rollback()
            return jsonify({'ok': False, 'error': f"El ticket {tkt['folio']} ya está en estatus {tkt['estatus']}."}), 409

        cursor.execute("""
            UPDATE tickets
            SET estatus = 'Atendiendo',
                atendido_por_id = %s
            WHERE id = %s
        """, (atendido_por_id, ticket_id))
        conn.commit()

        return jsonify({'ok': True, 'message': f"Has tomado el ticket {tkt['folio']}."})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/tickets/<int:ticket_id>/atender', methods=['PUT'])
def atender_ticket(ticket_id):
    data = request.get_json(silent=True) or {}
    trabajo_realizado = str(data.get('trabajo_realizado') or '').strip()
    atendido_por_id = normalizar_usuario_id(session.get('usuario_id') or data.get('atendido_por_id'))

    if not trabajo_realizado:
        return jsonify({'ok': False, 'error': 'Describe el trabajo realizado antes de reportar.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT id, folio, atendido_por_id FROM tickets WHERE id = %s FOR UPDATE", (ticket_id,))
        tkt = cursor.fetchone()
        if not tkt:
            conn.rollback()
            return jsonify({'ok': False, 'error': 'Ticket no encontrado.'}), 404

        responsable = atendido_por_id or tkt['atendido_por_id']
        cursor.execute("""
            UPDATE tickets
            SET estatus = 'Atendido (Por validar)',
                trabajo_realizado = %s,
                atendido_por_id = %s,
                fecha_atencion = NOW()
            WHERE id = %s
        """, (trabajo_realizado, responsable, ticket_id))
        conn.commit()

        return jsonify({'ok': True, 'message': f"Ticket {tkt['folio']} enviado a validación del Administrador."})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/tickets/<int:ticket_id>/validar', methods=['PUT'])
def validar_ticket(ticket_id):
    data = request.get_json(silent=True) or {}
    accion = str(data.get('accion') or 'finalizar').strip().lower()

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT id, folio, equipo_id FROM tickets WHERE id = %s FOR UPDATE", (ticket_id,))
        tkt = cursor.fetchone()
        if not tkt:
            conn.rollback()
            return jsonify({'ok': False, 'error': 'Ticket no encontrado.'}), 404

        if accion == 'finalizar':
            cursor.execute("UPDATE tickets SET estatus = 'Finalizado' WHERE id = %s", (ticket_id,))
            if tkt['equipo_id']:
                cursor.execute("""
                    UPDATE equipos
                    SET estatus = 'Disponible'
                    WHERE id = %s AND estatus = 'Mantenimiento'
                """, (tkt['equipo_id'],))
            msg = f"Ticket {tkt['folio']} finalizado."
        else:
            cursor.execute("UPDATE tickets SET estatus = 'Atendiendo' WHERE id = %s", (ticket_id,))
            msg = f"Ticket {tkt['folio']} devuelto a Servicio Social."

        conn.commit()
        return jsonify({'ok': True, 'message': msg})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/tickets/<int:ticket_id>/nota', methods=['PUT'])
def guardar_nota_ticket(ticket_id):
    data = request.get_json(silent=True) or {}
    mensaje_admin = str(data.get('mensaje_admin') or '').strip()

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM tickets WHERE id = %s", (ticket_id,))
        if not cursor.fetchone():
            return jsonify({'ok': False, 'error': 'Ticket no encontrado.'}), 404

        cursor.execute("UPDATE tickets SET mensaje_admin = %s WHERE id = %s", (mensaje_admin, ticket_id))
        conn.commit()
        return jsonify({'ok': True, 'message': 'Nota guardada en MySQL.'})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/tickets/<int:ticket_id>', methods=['DELETE'])
def delete_ticket(ticket_id):
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM tickets WHERE id = %s", (ticket_id,))
        if cursor.rowcount == 0:
            return jsonify({'ok': False, 'error': 'Ticket no encontrado.'}), 404
        conn.commit()
        return jsonify({'ok': True, 'message': 'Ticket eliminado de MySQL.'})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 4.5. Reportes Preventivos (reportespreventivos en MySQL)
def generar_folio_preventivo(cursor):
    cursor.execute("SELECT COALESCE(MAX(id), 0) + 1 AS siguiente FROM reportespreventivos")
    row = cursor.fetchone()
    num = int(row['siguiente'] if isinstance(row, dict) else row[0])
    return f"PRV-{num:02d}"


@app.route('/api/preventivos', methods=['GET'])
def get_reportes_preventivos():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT
                rp.id,
                rp.folio,
                rp.ubicacion,
                rp.reportado_por_id,
                COALESCE(u_rep.nombre, 'Usuario UV') AS reportado_por_nombre,
                COALESCE(u_rep.rol, '') AS reportado_por_rol,
                rp.condiciones,
                rp.estatus,
                DATE_FORMAT(rp.fecha_reporte, '%Y-%m-%d %H:%i') AS fecha_hora,
                rp.atendido_por_id,
                COALESCE(u_ate.nombre, '') AS atendido_por_nombre
            FROM reportespreventivos rp
            LEFT JOIN usuarios u_rep ON rp.reportado_por_id = u_rep.id
            LEFT JOIN usuarios u_ate ON rp.atendido_por_id = u_ate.id
            ORDER BY rp.fecha_reporte DESC, rp.id DESC
            LIMIT 150
        """)
        return jsonify({'ok': True, 'reportes_preventivos': cursor.fetchall()})
    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/preventivos', methods=['POST'])
def create_reporte_preventivo():
    data = request.get_json(silent=True) or {}
    ubicacion = str(data.get('ubicacion') or '').strip()
    condiciones = str(data.get('condiciones') or '').strip()
    reportado_por_id = normalizar_usuario_id(session.get('usuario_id') or data.get('reportado_por_id'))

    if not ubicacion or not condiciones:
        return jsonify({'ok': False, 'error': 'Ubicación y condiciones son obligatorias.'}), 400
    if not reportado_por_id:
        return jsonify({'ok': False, 'error': 'Usuario autenticado no válido.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        folio = generar_folio_preventivo(cursor)
        cursor.execute("""
            INSERT INTO reportespreventivos
                (folio, ubicacion, reportado_por_id, condiciones, estatus)
            VALUES (%s, %s, %s, %s, 'Pendiente')
        """, (folio, ubicacion[:80], reportado_por_id, condiciones))
        nuevo_id = cursor.lastrowid
        conn.commit()

        return jsonify({
            'ok': True,
            'id': nuevo_id,
            'folio': folio,
            'message': f'Reporte preventivo {folio} registrado en MySQL.'
        }), 201
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/preventivos/<int:rep_id>/atender', methods=['PUT'])
def atender_reporte_preventivo(rep_id):
    data = request.get_json(silent=True) or {}
    atendido_por_id = normalizar_usuario_id(session.get('usuario_id') or data.get('atendido_por_id'))

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT id, folio FROM reportespreventivos WHERE id = %s", (rep_id,))
        rep = cursor.fetchone()
        if not rep:
            return jsonify({'ok': False, 'error': 'Reporte preventivo no encontrado.'}), 404

        cursor.execute("""
            UPDATE reportespreventivos
            SET estatus = 'Atendido',
                atendido_por_id = %s
            WHERE id = %s
        """, (atendido_por_id, rep_id))
        conn.commit()

        return jsonify({
            'ok': True,
            'message': f"Reporte preventivo {rep['folio']} marcado como atendido."
        })
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 4.6. Histórico de Soluciones / Base de Conocimiento (historicosoluciones en MySQL)
@app.route('/api/historico', methods=['GET'])
def get_historico_soluciones():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT
                id,
                categoria,
                titulo,
                COALESCE(palabras_clave, '') AS palabras_clave,
                ocurrencia_previa,
                solucion_aplicada,
                sugerencias_paso_a_paso,
                creado_por_id,
                DATE_FORMAT(fecha_registro, '%Y-%m-%d %H:%i:%s') AS fecha_registro
            FROM historicosoluciones
            ORDER BY id DESC
        """)
        return jsonify({'ok': True, 'historico_soluciones': cursor.fetchall()})
    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/historico', methods=['POST'])
def create_historico_solucion():
    data = request.get_json(silent=True) or {}
    categoria = str(data.get('categoria') or '').strip()
    titulo = str(data.get('titulo') or '').strip()
    ocurrencia_previa = str(data.get('ocurrencia_previa') or '').strip()
    solucion_aplicada = str(data.get('solucion_aplicada') or '').strip()
    sugerencias = str(data.get('sugerencias_paso_a_paso') or '').strip()
    creado_por_id = normalizar_usuario_id(session.get('usuario_id') or data.get('creado_por_id'))
    palabras_clave = str(data.get('palabras_clave') or f"{categoria} {titulo}").strip().lower()

    if not categoria or not titulo or not ocurrencia_previa or not solucion_aplicada or not sugerencias:
        return jsonify({'ok': False, 'error': 'Todos los campos del histórico son obligatorios.'}), 400
    if not creado_por_id:
        return jsonify({'ok': False, 'error': 'Usuario autenticado no válido.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO historicosoluciones
                (categoria, titulo, palabras_clave, ocurrencia_previa,
                 solucion_aplicada, sugerencias_paso_a_paso, creado_por_id)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            categoria[:50],
            titulo[:160],
            palabras_clave[:255],
            ocurrencia_previa,
            solucion_aplicada,
            sugerencias,
            creado_por_id
        ))
        nuevo_id = cursor.lastrowid
        conn.commit()

        return jsonify({
            'ok': True,
            'id': nuevo_id,
            'message': 'Registro guardado en el histórico de MySQL.'
        }), 201
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/historico/<int:kb_id>', methods=['DELETE'])
def delete_historico_solucion(kb_id):
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM historicosoluciones WHERE id = %s", (kb_id,))
        if cursor.rowcount == 0:
            return jsonify({'ok': False, 'error': 'Registro no encontrado en el histórico.'}), 404
        conn.commit()
        return jsonify({'ok': True, 'message': 'Registro eliminado del histórico.'})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 5. Consultar Vista del Cubo OLAP
@app.route('/api/olap', methods=['GET'])
def get_olap():
    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM Vista_Hechos_OLAP")
        return jsonify({'ok': True, 'facts': cursor.fetchall()})
    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 6. Actualizar Mi Perfil (solo la propia cuenta autenticada en sesión)
@app.route('/api/perfil', methods=['PUT', 'POST'])
@app.route('/api/perfil/<int:target_user_id>', methods=['PUT', 'POST'])
def actualizar_mi_perfil(target_user_id=None):
    usuario_id_sesion = normalizar_usuario_id(session.get('usuario_id'))
    if not usuario_id_sesion:
        return jsonify({'ok': False, 'error': 'Tu sesión expiró. Vuelve a iniciar sesión para modificar tu perfil.'}), 401

    if target_user_id is not None and int(target_user_id) != usuario_id_sesion:
        return jsonify({'ok': False, 'error': 'No tienes permiso para modificar los datos o contraseña de otro perfil.'}), 403

    datos = request.get_json(silent=True) or {}
    seccion = (datos.get('seccion') or '').strip() or None
    nueva_password = (datos.get('password') or '').strip()

    if nueva_password and len(nueva_password) < 8:
        return jsonify({'ok': False, 'error': 'La contraseña debe tener al menos 8 caracteres.'}), 400

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        if nueva_password:
            hashed_pw = generate_password_hash(nueva_password)
            cursor.execute(
                """
                UPDATE Usuarios
                SET seccion = %s, password_hash = %s
                WHERE id = %s
                """,
                (seccion, hashed_pw, usuario_id_sesion)
            )
        else:
            cursor.execute(
                """
                UPDATE Usuarios
                SET seccion = %s
                WHERE id = %s
                """,
                (seccion, usuario_id_sesion)
            )
        conn.commit()
        return jsonify({'ok': True, 'message': 'Tu perfil fue actualizado correctamente en MySQL.'})
    except Error as e:
        if conn and conn.is_connected():
            conn.rollback()
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


# 7. Iniciar y Cerrar Sesión (Login contra MySQL con sesión segura)
@app.route('/api/login', methods=['POST'])
def login():
    data = request.get_json() or {}
    identificador = data.get('identificador', '').strip().lower()
    password = data.get('password', '').strip()

    if not identificador or not password:
        return jsonify({'ok': False, 'error': 'Ingresa tu matrícula/correo y contraseña.'}), 400

    sin_z = identificador[1:] if identificador.startswith('zs') else identificador
    con_z = f"z{identificador}" if identificador.startswith('s') else identificador

    conn = None
    cursor = None
    try:
        conn = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT id, rol, nombre, matricula, genero, programa_educativo,
                   seccion, correo, password_hash, activo
            FROM Usuarios
            WHERE LOWER(TRIM(correo)) = %s
               OR LOWER(TRIM(matricula)) IN (%s, %s, %s)
            LIMIT 1
        """, (identificador, identificador, sin_z, con_z))
        user = cursor.fetchone()

        if not user:
            return jsonify({'ok': False, 'error': 'Usuario no encontrado.'}), 401

        if user.get('activo') == 0:
            return jsonify({'ok': False, 'error': 'Esta cuenta está desactivada. Acude con el Docente Encargado.'}), 403

        stored_pw = (user.get('password_hash') or '').strip()
        if stored_pw.startswith(('scrypt:', 'pbkdf2:')):
            password_ok = check_password_hash(stored_pw, password)
        else:
            password_ok = (stored_pw == password)

        if not password_ok:
            return jsonify({'ok': False, 'error': 'Contraseña incorrecta.'}), 401

        session.clear()
        session['usuario_id'] = int(user['id'])
        session['rol'] = user['rol']

        user.pop('password_hash', None)
        user['horario'] = ''
        return jsonify({'ok': True, 'user': user})
    except Error as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn and conn.is_connected():
            conn.close()


@app.route('/api/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({'ok': True, 'message': 'Sesión cerrada correctamente.'})


if __name__ == '__main__':
    debug_mode = os.getenv('FLASK_DEBUG', '0') == '1'
    port = int(os.getenv('PORT', '5000'))
    print(f"Servidor DSS FCA-UV corriendo en http://localhost:{port}")
    app.run(host='0.0.0.0', debug=debug_mode, port=port)