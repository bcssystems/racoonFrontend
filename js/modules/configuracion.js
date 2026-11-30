const CAMPOS = {
  fondoCajas: 'cfg-fondoCajas',
  tasaInteresMoraPagare: 'cfg-tasaInteresMoraPagare',
  diasListaNegra: 'cfg-diasListaNegra',
  titularPagare: 'cfg-titularPagare',
  descripcionEmpresa: 'cfg-descripcionEmpresa',
  direccionEmpresa: 'cfg-direccionEmpresa',
  pieTicket: 'cfg-footerTicket'
};

let configs = [];

export function init() {
  bindEvents();
  cargar();
}

function bindEvents() {
  if (!Utils.hasPermiso('CONFIGURACION_EDITAR')) {
    const btn = document.getElementById('btnGuardarConfig');
    if (btn) btn.style.display = 'none';
  }
  document.getElementById('btnGuardarConfig')?.addEventListener('click', guardarTodo);
  document.getElementById('btnGuardarComisionesVenta')?.addEventListener('click', guardarComisionesVenta);
  document.querySelectorAll('.form-control').forEach(i => {
    i.addEventListener('keydown', e => { if (e.key === 'Enter') guardarTodo(); });
  });
  cargarComisionesVenta();
}

async function cargarComisionesVenta() {
  try {
    const data = await API.get('/configuraciones/comisiones-venta');
    const porcentaje = document.getElementById('cfg-comisionVentaPorcentaje');
    if (porcentaje) porcentaje.value = data.porcentaje ?? 0;
    const container = document.getElementById('cfg-comisionVentaRoles');
    if (container) container.innerHTML = (data.roles || []).map(r => `<label class="col-md-3 form-check"><input class="form-check-input cfg-comision-rol" type="checkbox" value="${r.idRol}" ${r.seleccionado ? 'checked' : ''}> ${Utils.esc(r.nombre)}</label>`).join('') || '<small class="text-muted">No hay roles activos.</small>';
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

async function guardarComisionesVenta() {
  const porcentaje = Number(document.getElementById('cfg-comisionVentaPorcentaje')?.value);
  const rolIds = [...document.querySelectorAll('.cfg-comision-rol:checked')].map(x => Number(x.value));
  if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) return Utils.showToast('El porcentaje debe estar entre 0 y 100', 'warning');
  try { await API.put('/configuraciones/comisiones-venta', { porcentaje, rolIds }); Utils.showToast('Comisiones por venta guardadas', 'success'); }
  catch (err) { Utils.showToast(err.message, 'error'); }
}

async function cargar() {
  try {
    configs = await API.get('/configuraciones');
    configs.forEach(c => {
      if (c.clave === 'logoTicket' && c.valor) {
        const logo = document.getElementById('cfg-logoActual');
        const logoUrl = /^https?:\/\//i.test(c.valor)
          ? c.valor
          : API.mediaBaseUrl + (c.valor.startsWith('/') ? c.valor : '/' + c.valor);
        if (logo) logo.innerHTML = 'Logo actual:<br><img src="' + Utils.esc(logoUrl) + '" alt="Logo del ticket" style="display:block;max-width:220px;max-height:90px;margin-top:6px;object-fit:contain" onerror="this.remove()"><a href="' + Utils.esc(logoUrl) + '" target="_blank" rel="noopener">ver archivo</a>';
      }
      const id = CAMPOS[c.clave];
      if (!id) return;
      const el = document.getElementById(id);
      if (el && el.type !== 'file') el.value = c.valor;
      const desc = document.getElementById('desc-' + c.clave);
      if (desc) desc.textContent = c.descripcion || '';
    });
  } catch (err) {
    Utils.showToast(err.message, 'error');
  }
}

async function guardarTodo() {
  let ok = true;
  for (const c of configs) {
    const id = CAMPOS[c.clave];
    if (!id) continue;
    const valor = document.getElementById(id)?.value ?? c.valor;
    if (valor === '') { Utils.showToast('El campo ' + c.clave + ' no puede estar vac&iacute;o', 'warning'); ok = false; break; }
    try {
      await API.put('/configuraciones/' + encodeURIComponent(c.clave), { clave: c.clave, valor: String(valor).trim() });
    } catch (err) {
      Utils.showToast(err.message, 'error');
      ok = false;
      break;
    }
  }
  const archivo = document.getElementById('cfg-logoArchivo')?.files?.[0];
  if (ok && archivo) {
    try {
      const form = new FormData();
      form.append('archivo', archivo);
      await API.requestUpload('/configuraciones/logo', form);
    } catch (err) {
      Utils.showToast(err.message, 'error');
      ok = false;
    }
  }
  if (ok) Utils.showToast('Configuraci&oacute;n guardada', 'success');
}
