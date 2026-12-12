import { printRemisionVenta, printEstadoCuenta, descargarEstadoCuentaPdf, printComprobanteAbono } from './printing.js';

let state = {
  clientes: [],
  selectedClienteId: null,
  creditos: [],
  movimientos: [],
  tiposPago: [],
  filtro: 'pendientes',
  clientesPage: 0,
  clientesPageSize: 10,
};

export function init() {
  bindEvents();
  cargarClientesCredito();
  cargarTiposPago();
}

function bindEvents() {
  document.getElementById('searchCreditoCliente')?.addEventListener('input', Utils.debounce(() => { state.clientesPage = 0; cargarClientesCredito(); }, 400));
  document.getElementById('btnLimpiarCreditoCliente')?.addEventListener('click', limpiarBusqueda);
  document.getElementById('creditoPageSize')?.addEventListener('change', e => { state.clientesPageSize = parseInt(e.target.value) || 10; state.clientesPage = 0; renderClientes(); });
  document.querySelectorAll('input[name="filtroCredito"]').forEach(r => {
    r.addEventListener('change', e => {
      state.filtro = e.target.value;
      state.clientesPage = 0;
      cargarClientesCredito();
    });
  });
  document.getElementById('tableCreditosClientesBody')?.addEventListener('click', handleClienteClick);
  document.getElementById('tableCreditosBody')?.addEventListener('click', handleCreditoClick);
  document.getElementById('btnCerrarDetalle')?.addEventListener('click', cerrarDetalle);
  document.getElementById('btnCerrarEstadoCuenta')?.addEventListener('click', cerrarDetalle);
  document.getElementById('creditoDetalleModal')?.addEventListener('hidden.bs.modal', () => {
    state.selectedClienteId = null;
    state.creditos = [];
    state.movimientos = [];
  });
  document.getElementById('estadoCuentaModal')?.addEventListener('hidden.bs.modal', () => {
    state.selectedClienteId = null;
    state.creditos = [];
    state.movimientos = [];
  });
  document.getElementById('btnAbonarTodas')?.addEventListener('click', abonarTodasEnPOS);
  document.getElementById('btnImprimirEstadoCuenta')?.addEventListener('click', imprimirEstadoCuenta);
  document.getElementById('btnDescargarEstadoCuentaPDF')?.addEventListener('click', descargarEstadoCuentaPDF);
  document.getElementById('abonoTipo')?.addEventListener('change', function() {
    const montoInput = document.getElementById('abonoMonto');
    if (this.value === 'LIQUIDACION') {
montoInput.value = (Utils.parseMonto(document.getElementById('abonoSaldoPendiente').textContent) || 0).toFixed(2);
    }
  });
}

async function cargarTiposPago() {
  try {
    state.tiposPago = await API.get('/tipos-pago');
    const optsHtml = state.tiposPago
      .map(t => `<option value="${t.idTipoPago}">${Utils.esc(t.nombre)}</option>`)
      .join('');
    const tipoAbono = document.getElementById('abonoTipoPago');
    const tipoAbonoGeneral = document.getElementById('abonoGeneralTipoPago');
    if (tipoAbono) tipoAbono.innerHTML = optsHtml;
    if (tipoAbonoGeneral) tipoAbonoGeneral.innerHTML = optsHtml;
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

function tipoPagoPorDefecto() {
  if (state.tiposPago.length === 0) return '';
  const porNombre = state.tiposPago.find(t => t.nombre.toUpperCase() === 'EFECTIVO');
  return porNombre ? porNombre.idTipoPago : state.tiposPago[0].idTipoPago;
}

async function cargarClientesCredito() {
  const search = document.getElementById('searchCreditoCliente')?.value?.trim() || '';
  try {
    const result = await API.get('/clientes?search=' + encodeURIComponent(search) + '&page=0&size=200');
    state.clientes = (result.content || []).filter(c => {
      if (!c.tieneCredito) return false;
      if (state.filtro === 'pendientes') return (c.saldoActual || 0) > 0;
      if (state.filtro === 'liquidados') return (c.saldoActual || 0) <= 0;
      return true;
    });
    renderClientes();
    procesarIntentoCreditoCliente();
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

async function procesarIntentoCreditoCliente() {
  const raw = localStorage.getItem('creditosParaCliente');
  if (!raw) return;
  localStorage.removeItem('creditosParaCliente');
  let id = parseInt(raw), vista = 'creditos';
  if (raw.charAt(0) === '{') {
    try {
      const obj = JSON.parse(raw);
      id = parseInt(obj.id);
      vista = obj.vista === 'estado' ? 'estado' : 'creditos';
    } catch (_) {}
  }
  if (!id) return;
  let cliente = state.clientes.find(c => c.idCliente === id);
  if (!cliente) {
    try { cliente = await API.get('/clientes/' + id); } catch (_) { cliente = null; }
  }
  if (cliente) {
    if (!state.clientes.some(c => c.idCliente === id)) {
      state.clientes.unshift(cliente);
      renderClientes();
    }
    seleccionarCliente(id, vista);
  } else {
    Utils.showToast('No se encontr\u00f3 el cliente', 'warning');
  }
}

function handleClienteClick(e) {
  const kebab = e.target.closest('.kebab-trigger');
  if (!kebab) return;
  e.preventDefault();
  abrirAccionesCliente(kebab, parseInt(kebab.dataset.id));
}

function abrirAccionesCliente(anchor, id) {
  const cliente = state.clientes.find(x => x.idCliente === id);
  const items = [
    { icon: 'fa-file-invoice', text: 'Estado de cuenta', color: 'var(--primary)', onClick: () => seleccionarCliente(id, 'estado') },
    { icon: 'fa-list', text: 'Cr\u00e9ditos pendientes', color: 'var(--primary)', onClick: () => seleccionarCliente(id, 'creditos') },
    { icon: 'fa-cash-register', text: 'Abonar', color: 'var(--success)', onClick: () => abonarEnPOS(id, cliente) },
  ];
  Utils.abrirMenuKebab(anchor, items);
}

function abonarEnPOS(id, cliente, idCredito) {
  localStorage.setItem('abonoParaPOS', JSON.stringify({
    idCliente: id,
    idCredito: idCredito || null,
    nombre: (cliente?.nombre || '') + ' ' + (cliente?.apellidoPaterno || ''),
  }));
  Utils.showToast('Abriendo POS para registrar el abono', 'info');
  document.querySelector('[data-view="pages/ventas.html"]')?.click();
}

function abonarTodasEnPOS() {
  if (state.selectedClienteId == null) return;
  const cliente = state.clientes.find(c => c.idCliente === state.selectedClienteId);
  abonarEnPOS(state.selectedClienteId, cliente);
}

function renderClientes() {
  const tbody = document.getElementById('tableCreditosClientesBody');
  if (!tbody) return;

   if (state.clientes.length === 0) {
     tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state"><i class="fas fa-credit-card"></i><p>No hay clientes con cr\u00e9dito</p></div></td></tr>';
     const pagination = document.getElementById('creditosClientesPagination');
     if (pagination) pagination.innerHTML = '';
     return;
  }

   const inicio = state.clientesPage * state.clientesPageSize;
   const visibles = state.clientes.slice(inicio, inicio + state.clientesPageSize);
   tbody.innerHTML = visibles.map(c => {
    const disponible = (c.limiteCredito || 0) - (c.saldoActual || 0);
    const score = c.scoreCredito == null ? 100 : c.scoreCredito;
    return `<tr class="credito-cliente-row" data-id="${c.idCliente}">
      <td><span class="fw-semibold">${Utils.esc(c.nombre)} ${Utils.esc(c.apellidoPaterno || '')}</span></td>
      <td>${Utils.esc(c.telefono) || '-'}</td>
      <td class="text-end">${Utils.formatMonto(c.limiteCredito || 0)}</td>
      <td class="text-end fw-semibold ${(c.saldoActual || 0) > 0 ? 'text-danger' : 'text-success'}">${Utils.formatMonto(c.saldoActual || 0)}</td>
      <td class="text-end">${Utils.formatMonto(Math.max(0, disponible))}</td>
      <td><span class="badge ${score >= 75 ? 'bg-success' : score >= 50 ? 'bg-warning text-dark' : 'bg-danger'}">${score}/100</span></td>
      <td>
        <div class="d-flex justify-content-end">
          <button type="button" class="btn-kebab-toggle kebab-trigger" data-id="${c.idCliente}" title="Acciones"><i class="fas fa-ellipsis-v"></i></button>
        </div>
      </td>
    </tr>`;
   }).join('');
   renderClientesPagination();
}

function renderClientesPagination() {
  const el = document.getElementById('creditosClientesPagination');
  if (!el) return;
  const total = Math.ceil(state.clientes.length / state.clientesPageSize);
  if (total <= 1) { el.innerHTML = ''; return; }
  let html = '<div class="d-flex justify-content-between align-items-center small"><span>Mostrando ' + (state.clientesPage * state.clientesPageSize + 1) + '-' + Math.min((state.clientesPage + 1) * state.clientesPageSize, state.clientes.length) + ' de ' + state.clientes.length + '</span><div class="btn-group btn-group-sm">';
  html += '<button class="btn btn-outline-secondary" data-credit-page="' + (state.clientesPage - 1) + '" ' + (state.clientesPage === 0 ? 'disabled' : '') + '>Anterior</button>';
  html += '<span class="btn btn-light disabled">' + (state.clientesPage + 1) + ' / ' + total + '</span>';
  html += '<button class="btn btn-outline-secondary" data-credit-page="' + (state.clientesPage + 1) + '" ' + (state.clientesPage >= total - 1 ? 'disabled' : '') + '>Siguiente</button></div></div>';
  el.innerHTML = html;
  el.querySelectorAll('[data-credit-page]').forEach(btn => btn.addEventListener('click', () => { state.clientesPage = parseInt(btn.dataset.creditPage); renderClientes(); }));
}

async function seleccionarCliente(id, vista) {
  state.selectedClienteId = id;
  const cliente = state.clientes.find(c => c.idCliente === id);
  if (!cliente) return;

  const nombreCliente = (cliente.nombre || '') + ' ' + (cliente.apellidoPaterno || '');
  document.getElementById('creditoClienteName').textContent = nombreCliente;
  const estadoName = document.getElementById('estadoCuentaClienteName');
  if (estadoName) estadoName.textContent = nombreCliente;
  document.getElementById('abonoGeneralCliente').textContent = nombreCliente;

  const modalEl = vista === 'estado' ? document.getElementById('estadoCuentaModal') : document.getElementById('creditoDetalleModal');
  bootstrap.Modal.getOrCreateInstance(modalEl).show();

  await Promise.all([
    cargarCreditosCliente(id),
    cargarMovimientosCliente(id),
  ]);
}

async function cargarCreditosCliente(id) {
  try {
    state.creditos = await API.get('/creditos/clientes/' + id + '/creditos');
    renderDetalle();
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

function renderDetalle() {
  renderCreditos();
  renderNotas();
  renderMovimientos();
  actualizarDeudaTotal();
}

function actualizarDeudaTotal() {
  const total = (state.creditos || []).reduce((s, c) => s + (c.saldoPendiente || 0), 0);
  const el = document.getElementById('estadoDeudaTotal');
  if (el) el.textContent = Utils.formatMonto(total);
  const el2 = document.getElementById('creditosDeudaTotal');
  if (el2) el2.textContent = Utils.formatMonto(total);
}

function renderCreditos() {
  const tbody = document.getElementById('tableCreditosBody');
  if (!tbody) return;

  if (!state.creditos || state.creditos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8"><div class="empty-state py-2"><i class="fas fa-file-invoice"></i><p>Sin cr\u00e9ditos</p></div></td></tr>';
    return;
  }

  tbody.innerHTML = state.creditos.map(c => {
    const estadoBadge = c.estado === 'ACTIVO' ? 'bg-warning text-dark' :
      c.estado === 'PAGADO' ? 'bg-success' :
      c.estado === 'VENCIDO' ? 'bg-danger' : 'bg-secondary';
    return `<tr>
       <td>${Utils.esc(c.folio || '-')}</td>
      <td>#${c.folioVenta || c.idVenta}</td>
      <td class="text-end">${Utils.formatMonto(c.montoOriginal || 0)}<small class="d-block text-muted">Capital: ${Utils.formatMonto(c.capitalFinanciado != null ? c.capitalFinanciado : c.montoOriginal || 0)}<br>Interés: ${Utils.formatMonto(c.interesTotal || 0)}</small></td>
       <td class="text-end fw-semibold">${Utils.formatMonto(c.saldoPendiente || 0)}</td>
       <td><span class="badge ${((c.scoreCliente == null ? 100 : c.scoreCliente) >= 75) ? 'bg-success' : 'bg-warning text-dark'}">${c.scoreCliente == null ? 100 : c.scoreCliente}/100</span><small class="d-block text-muted">Al crear: ${c.scoreAlCrear == null ? 100 : c.scoreAlCrear}</small></td>
       <td style="font-size:0.85rem">${c.fechaVencimiento ? new Date(c.fechaVencimiento).toLocaleDateString() : '-'}</td>
       <td><span class="badge ${estadoBadge}">${c.estado}</span></td>
       <td><button type="button" class="btn-kebab-toggle kebab-trigger credito-kebab" data-id="${c.idCredito}" title="Acciones"><i class="fas fa-ellipsis-v"></i></button></td>
    </tr>`;
  }).join('');
}

function handleCreditoClick(e) {
  const kebab = e.target.closest('.credito-kebab');
  if (kebab) {
    e.preventDefault();
    const credito = state.creditos.find(c => c.idCredito === parseInt(kebab.dataset.id));
    if (credito) abrirAccionesCredito(kebab, credito);
    return;
  }
  const id = e.target.closest('[data-id]')?.dataset?.id;
  if (!id) return;
  const credito = state.creditos.find(c => c.idCredito === parseInt(id));
  if (!credito) return;

  if (e.target.closest('.abono-btn')) {
    const cliente = state.clientes.find(c => c.idCliente === state.selectedClienteId);
    if (cliente) abonarEnPOS(state.selectedClienteId, cliente, credito.idCredito);
    return;
  }
  const accion = e.target.closest('[data-action]')?.dataset?.action;
  if (accion === 'reprint') reimprimirVenta(credito.idVenta || credito.folioVenta);
  else if (accion === 'parcialidades') verParcialidades(credito);
  else if (accion === 'cobrador') asignarCobrador(credito);
  else if (accion === 'condonar') condonarIntereses(credito);
  else if (accion === 'ver-nota') verNotaVenta(credito);
}

function abrirAccionesCredito(anchor, credito) {
  const items = [];
  if (Utils.hasPermiso('CREDITOS_ASIGNAR')) items.push({
    icon: 'fa-user-tag', text: 'Asignar cobrador', color: 'var(--primary)',
    onClick: () => asignarCobrador(credito)
  });
  items.push(
    { icon: 'fa-print', text: 'Reimprimir venta', color: 'var(--primary)', onClick: () => reimprimirVenta(credito.idVenta || credito.folioVenta) },
    { icon: 'fa-calendar-alt', text: 'Ver parcialidades', color: 'var(--info)', onClick: () => verParcialidades(credito) },
    { icon: 'fa-sticky-note', text: 'Ver nota de la venta', color: 'var(--info)', onClick: () => verNotaVenta(credito) }
  );
  if (credito.estado === 'ACTIVO') items.push({
    icon: 'fa-money-bill-wave', text: 'Abonar en caja', color: 'var(--success)',
    onClick: () => {
      const cliente = state.clientes.find(c => c.idCliente === state.selectedClienteId);
      if (cliente) abonarEnPOS(state.selectedClienteId, cliente, credito.idCredito);
    }
  });
  if (Utils.hasPermiso('CREDITOS_CANCELAR') && (credito.estado === 'ACTIVO' || credito.estado === 'VENCIDO')) items.push({
    icon: 'fa-ban', text: 'Cancelar crédito', color: 'var(--danger)',
    onClick: () => cancelarCredito(credito)
  });
  if (Utils.hasPermiso('CREDITOS_CONDONAR_INTERES') && (credito.saldoInteres || 0) > 0) items.push({
    icon: 'fa-hand-holding-dollar', text: 'Condonar intereses', color: 'var(--warning)',
    onClick: () => condonarIntereses(credito)
  });
  Utils.abrirMenuKebab(anchor, items);
}

async function cancelarCredito(credito) {
  const confirmar = await Utils.confirm(
    'Se cancelará el crédito ' + (credito.folio || '#' + credito.idCredito) + '. Esta acción no se puede deshacer.',
    'Cancelar crédito'
  );
  if (!confirmar) return;
  const motivo = await Utils.promptInput('Motivo de cancelación', 'Indica el motivo de la cancelación', '');
  if (motivo === null || !motivo.trim()) return;
  try {
    await API.post('/creditos/' + credito.idCredito + '/cancelar', { motivo: motivo.trim() });
    Utils.showToast('Crédito cancelado correctamente', 'success');
    await cargarCreditosCliente(state.selectedClienteId);
    await cargarClientesCredito();
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

async function verParcialidades(credito) {
  try {
    const parcialidades = await API.get('/creditos/' + credito.idCredito + '/parcialidades');
    const filas = (parcialidades || []).map(p => {
      const totalProgramado = (p.capitalProgramado || 0) + (p.interesProgramado || 0);
      const totalPagado = (p.capitalPagado || 0) + (p.interesPagado || 0);
      const saldo = Math.max(0, totalProgramado - totalPagado);
      const estadoTexto = p.estado === 'PARCIAL' ? 'PARCIAL (con abonos)' : p.estado;
      const estadoTitulo = p.estado === 'PARCIAL'
        ? 'Tiene pagos aplicados, pero aún tiene saldo pendiente'
        : p.estado === 'PENDIENTE' ? 'No tiene pagos aplicados' : 'Capital e interés cubiertos';
      const estadoClase = p.estado === 'PAGADA' ? 'bg-success' : p.estado === 'PARCIAL' ? 'bg-info text-dark' : 'bg-warning text-dark';
      return '<tr>' +
        '<td>' + p.numero + '</td>' +
        '<td>' + (p.fechaVencimiento ? new Date(p.fechaVencimiento).toLocaleDateString() : '-') + '</td>' +
        '<td class="text-end">' + Utils.formatMonto(p.capitalProgramado || 0) + '</td>' +
        '<td class="text-end">' + Utils.formatMonto(p.interesProgramado || 0) + '</td>' +
        '<td class="text-end">' + Utils.formatMonto(totalProgramado) + '</td>' +
        '<td class="text-end fw-semibold text-success">' + Utils.formatMonto(totalPagado) + '</td>' +
        '<td class="text-end">' + Utils.formatMonto(saldo) + '</td>' +
        '<td><span title="' + estadoTitulo + '" class="badge ' + estadoClase + '">' + estadoTexto + '</span></td>' +
        '</tr>';
    }).join('');
    Utils.showDialog('Parcialidades del crédito #' + credito.idCredito,
      '<div class="small mb-2">Interés mensual: <strong>' + (credito.porcentajeInteres || 0) + '%</strong> | Saldo de interés: <strong>' + Utils.formatMonto(credito.saldoInteres || 0) + '</strong></div>' +
      '<div class="table-responsive"><table class="table table-sm"><thead><tr><th>#</th><th>Fecha</th><th class="text-end">Capital</th><th class="text-end">Interés</th><th class="text-end">Total</th><th class="text-end">Pagado / abonado</th><th class="text-end">Saldo</th><th>Estado</th></tr></thead><tbody>' + (filas || '<tr><td colspan="8">Sin parcialidades</td></tr>') + '</tbody></table></div>');
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

async function asignarCobrador(credito) {
  if (!Utils.hasPermiso('CREDITOS_ASIGNAR')) return;
  try {
    const cobradores = await API.get('/creditos/cobradores') || [];
    const opciones = ['<option value="">Sin asignar</option>'].concat(cobradores.map(p =>
      '<option value="' + p.idPersona + '"' + (String(p.idPersona) === String(credito.idCobrador) ? ' selected' : '') + '>' +
      Utils.esc((p.nombre || '') + ' ' + (p.apellido || '') + ' (' + (p.usuario || '') + ')') + '</option>'
    )).join('');
    const html = '<label class="form-label">Cobrador</label><select id="dialogCobrador" class="form-select">' + opciones + '</select>';
    Utils.showDialog('Asignar cobrador', html + '<div class="text-end mt-3"><button class="btn btn-primary btn-sm" id="btnDialogCobrador">Guardar</button></div>');
    document.getElementById('btnDialogCobrador')?.addEventListener('click', async () => {
      const idPersona = parseInt(document.getElementById('dialogCobrador').value) || null;
      try {
        await API.patch('/creditos/' + credito.idCredito + '/cobrador', { idPersona });
        credito.idCobrador = idPersona;
        credito.cobradorNombre = idPersona ? (cobradores.find(p => p.idPersona === idPersona)?.nombre || '') : null;
        document.getElementById('dynamicDialog')?.remove();
        Utils.showToast('Cobrador actualizado', 'success');
        renderCreditos();
      } catch (err) { Utils.showToast(err.message, 'error'); }
    });
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

async function condonarIntereses(credito) {
  const monto = await Utils.promptInput('Condonar intereses', 'Monto máximo: ' + Utils.formatMonto(credito.saldoInteres || 0), '0');
  if (monto === null) return;
  const motivo = await Utils.promptInput('Motivo de condonación', 'Escribe el motivo', 'Atención al cliente');
  if (motivo === null || !motivo.trim()) return;
  try {
    await API.post('/creditos/' + credito.idCredito + '/condonar-intereses', { monto: parseFloat(monto), motivo: motivo.trim() });
    Utils.showToast('Intereses condonados', 'success');
    await cargarCreditosCliente(state.selectedClienteId);
    await cargarMovimientosCliente(state.selectedClienteId);
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

async function cargarMovimientosCliente(id) {
  try {
    state.movimientos = await API.get('/creditos/clientes/' + id + '/movimientos');
    renderDetalle();
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

function estadoCreditoInfo(c) {
  if (!c) return { text: '-', cls: 'bg-secondary' };
  if (c.estado === 'PAGADO') return { text: 'LIQUIDADA', cls: 'bg-success' };
  if (c.estado === 'CANCELADO') return { text: 'CANCELADO', cls: 'bg-secondary' };
  if (c.estado === 'VENCIDO') return { text: 'EN CURSO / VENCIDO', cls: 'bg-danger' };
  const tieneAbonos = (state.movimientos || []).some(m => m.idCredito === c.idCredito && (m.tipo === 'ABONO' || m.tipo === 'LIQUIDACION'));
  return tieneAbonos
    ? { text: 'EN CURSO', cls: 'bg-info' }
    : { text: 'PENDIENTE', cls: 'bg-warning text-dark' };
}

function renderMovimientos() {
  const tbody = document.getElementById('tableMovimientosBody');
  if (!tbody) return;

  if (!state.movimientos || state.movimientos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state py-2"><i class="fas fa-file-invoice"></i><p>Sin movimientos</p></div></td></tr>';
    return;
  }

  const creditosById = {};
  (state.creditos || []).forEach(c => { creditosById[c.idCredito] = c; });

  const movs = [...state.movimientos].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

  tbody.innerHTML = movs.map(m => {
    const c = creditosById[m.idCredito];
    const estado = estadoCreditoInfo(c);
    const folio = c ? (c.folio || ('#' + c.idCredito)) : '&mdash;';
    const venta = c ? ('#' + (c.folioVenta || c.idVenta || '')) : '&mdash;';
    const tipoClass = m.tipo === 'CARGO' ? 'text-danger' :
      m.tipo === 'ABONO' || m.tipo === 'LIQUIDACION' ? 'text-success' : 'text-muted';
    const tipoLabel = m.tipo === 'CARGO' ? 'Cargo' :
      m.tipo === 'ABONO' ? 'Abono' :
      m.tipo === 'LIQUIDACION' ? 'Liquidaci\u00f3n' : m.tipo;
    return `<tr>
      <td style="font-size:0.8rem">${Utils.esc(folio)}</td>
      <td style="font-size:0.8rem">${Utils.esc(venta)}</td>
      <td style="font-size:0.8rem">${m.fecha ? new Date(m.fecha).toLocaleString() : '-'}</td>
      <td><span class="${tipoClass} fw-semibold">${tipoLabel}</span></td>
       <td class="text-end ${tipoClass}">${Utils.formatMonto(m.monto || 0)}</td>
       <td class="text-end">${Utils.formatMonto(m.interesAplicado || 0)}</td>
       <td class="text-end">${Utils.formatMonto(m.capitalAplicado || 0)}</td>
      <td><span class="badge ${estado.cls}">${estado.text}</span></td>
      <td class="text-end">${Utils.formatMonto(m.saldoNuevo || 0)}</td>
    </tr>`;
  }).join('');
}

function renderNotas() {
  const el = document.getElementById('notasVentasList');
  if (!el) return;

  const notas = (state.creditos || [])
    .map(c => ({ nota: (c.nota || '').trim(), idVenta: c.idVenta || c.folioVenta, fecha: c.fechaCreacion || c.fechaVencimiento }))
    .filter(n => n.nota)
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

  if (notas.length === 0) {
    el.innerHTML = '<p class="text-muted small mb-0">Sin notas de ventas</p>';
    return;
  }

  el.innerHTML = notas.map((n, i) =>
    '<div class="border-bottom py-1 small d-flex align-items-center gap-2">' +
    '<i class="fas fa-sticky-note text-muted"></i><span class="flex-grow-1">' + Utils.esc(n.nota) + '</span>' +
    (n.fecha ? '<span class="text-muted" style="font-size:0.75rem">' + Utils.formatDate(n.fecha) + '</span>' : '') +
    '<button class="btn-action" style="color:var(--primary)" data-nota-index="' + i + '" data-action="reprint-nota" title="Reimprimir venta"><i class="fas fa-print"></i></button>' +
    '</div>'
  ).join('');

  el.querySelectorAll('[data-action="reprint-nota"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const n = notas[parseInt(btn.dataset.notaIndex)];
      if (n && n.idVenta) reimprimirVenta(n.idVenta);
    });
  });
}

function cerrarDetalle() {
  state.selectedClienteId = null;
  state.creditos = [];
  state.movimientos = [];
  const m1 = bootstrap.Modal.getInstance(document.getElementById('creditoDetalleModal'));
  if (m1) m1.hide();
  const m2 = bootstrap.Modal.getInstance(document.getElementById('estadoCuentaModal'));
  if (m2) m2.hide();
}

function limpiarBusqueda() {
  document.getElementById('searchCreditoCliente').value = '';
  state.clientesPage = 0;
  const radio = document.getElementById('filtroCredPendientes');
  if (radio) { radio.checked = true; state.filtro = 'pendientes'; }
  cargarClientesCredito();
}

function abrirAbonoModal(idCredito) {
  const credito = state.creditos.find(c => c.idCredito === idCredito);
  if (!credito) return;

  document.getElementById('abonoCreditoInfo').textContent = 'Cr\u00e9dito #' + credito.idCredito + ' | Venta #' + (credito.folioVenta || credito.idVenta);
  document.getElementById('abonoSaldoPendiente').textContent = Utils.formatMonto(credito.saldoPendiente || 0);
  document.getElementById('abonoMonto').value = '';
  document.getElementById('abonoTipo').value = 'PARCIAL';
  document.getElementById('abonoTipoPago').value = tipoPagoPorDefecto();
  document.getElementById('btnConfirmarAbono').dataset.creditoId = idCredito;
  new bootstrap.Modal(document.getElementById('abonoModal')).show();
}

async function reimprimirVenta(idVenta) {
  if (!idVenta) { Utils.showToast('Venta no disponible', 'warning'); return; }
  try {
    const venta = await API.get('/ventas/' + idVenta);
    imprimirRemision(venta);
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

async function imprimirRemision(venta) {
  let configs = {};
  let clienteInfo = null;
  try {
    const list = await API.get('/configuraciones');
    (list || []).forEach(c => { configs[c.clave] = c.valor; });
  } catch (_) {}
  if (venta.idCliente) {
    try { clienteInfo = await API.get('/clientes/' + venta.idCliente); } catch (_) {}
  }
  printRemisionVenta(venta, { configs, clienteInfo, copies: 1 });
}

function verNotaVenta(credito) {
  const nota = (credito?.nota || '').trim();
  if (!nota) {
    Utils.showToast('La venta #' + (credito?.idVenta || credito?.folioVenta || '') + ' no tiene nota', 'info');
    return;
  }
  Utils.showDialog('Nota de la venta #' + (credito?.idVenta || credito?.folioVenta || ''), '<p class="mb-0">' + Utils.esc(nota) + '</p>');
}

async function armarPayloadEstadoCuenta() {
  if (!state.selectedClienteId) return null;
  const cliente = state.clientes.find(c => c.idCliente === state.selectedClienteId);
  if (!cliente) return null;

  let configs = {};
  let detallesEstado = {};
  try {
    const list = await API.get('/configuraciones');
    (list || []).forEach(c => { configs[c.clave] = c.valor; });
    if (state.creditos.length > 0) {
      const ec = await API.get('/creditos/' + state.creditos[0].idCredito + '/estado-cuenta');
      detallesEstado = ec || {};
    }
  } catch (_) {}

  const totalPendiente = (state.creditos || []).reduce((s, c) => s + (c.saldoPendiente || 0), 0);
  const tasaMora = detallesEstado.tasaInteresMora != null
    ? detallesEstado.tasaInteresMora
    : parseFloat(configs['tasaInteresMoraPagare']);

  const notas = (state.creditos || [])
    .map(c => ({ nota: (c.nota || '').trim(), fecha: c.fechaCreacion }))
    .filter(n => n.nota);

  return {
    cliente,
    configs,
    creditos: state.creditos || [],
    movimientos: state.movimientos || [],
    notas,
    totalPendiente,
    tasaMora,
  };
}

async function imprimirEstadoCuenta() {
  const payload = await armarPayloadEstadoCuenta();
  if (!payload) return;
  printEstadoCuenta(payload);
}

async function descargarEstadoCuentaPDF() {
  const payload = await armarPayloadEstadoCuenta();
  if (!payload) return;
  descargarEstadoCuentaPdf(payload);
}

async function confirmarAbono() {
  const idCredito = parseInt(document.getElementById('btnConfirmarAbono').dataset.creditoId);
  const monto = parseFloat(document.getElementById('abonoMonto').value);
  const tipo = document.getElementById('abonoTipo').value;
  const idTipoPago = parseInt(document.getElementById('abonoTipoPago').value);

  if (!monto || monto <= 0) {
    Utils.showToast('Ingresa un monto v\u00e1lido', 'warning');
    return;
  }
  if (!idTipoPago) {
    Utils.showToast('Selecciona un m\u00e9todo de pago', 'warning');
    return;
  }

  try {
    const abono = await API.post('/creditos/abonos', { idCredito, monto, tipo, idTipoPago });
    Utils.showToast('Abono registrado exitosamente', 'success');
    bootstrap.Modal.getInstance(document.getElementById('abonoModal'))?.hide();
    await Promise.all([
      cargarCreditosCliente(state.selectedClienteId),
      cargarMovimientosCliente(state.selectedClienteId),
    ]);
    cargarClientesCredito();
    const cliente = state.clientes.find(c => c.idCliente === state.selectedClienteId);
    printComprobanteAbono(abono, { clienteNombre: cliente ? [cliente.nombre, cliente.apellidoPaterno].filter(Boolean).join(' ') : null });
  } catch (err) { Utils.showToast(err.message, 'error'); }
}

function abrirAbonoGeneralModal() {
  const cliente = state.clientes.find(c => c.idCliente === state.selectedClienteId);
  if (!cliente) return;

  const deudaTotal = (state.creditos || [])
    .filter(c => c.estado === 'ACTIVO')
    .reduce((sum, c) => sum + (c.saldoPendiente || 0), 0);

  document.getElementById('abonoGeneralDeudaTotal').textContent = Utils.formatMonto(deudaTotal);
  document.getElementById('abonoGeneralMonto').value = '';
  document.getElementById('abonoGeneralTipoPago').value = tipoPagoPorDefecto();
  new bootstrap.Modal(document.getElementById('abonoGeneralModal')).show();
}

async function confirmarAbonoGeneral() {
  const monto = parseFloat(document.getElementById('abonoGeneralMonto').value);
  const idTipoPago = parseInt(document.getElementById('abonoGeneralTipoPago').value);

  if (!monto || monto <= 0) {
    Utils.showToast('Ingresa un monto v\u00e1lido', 'warning');
    return;
  }
  if (!idTipoPago) {
    Utils.showToast('Selecciona un m\u00e9todo de pago', 'warning');
    return;
  }

  try {
    const abonos = await API.post('/creditos/abonos/general', { idCliente: state.selectedClienteId, monto, idTipoPago });
    Utils.showToast('Abono general registrado', 'success');
    bootstrap.Modal.getInstance(document.getElementById('abonoGeneralModal'))?.hide();
    await Promise.all([
      cargarCreditosCliente(state.selectedClienteId),
      cargarMovimientosCliente(state.selectedClienteId),
    ]);
    cargarClientesCredito();
    const cliente = state.clientes.find(c => c.idCliente === state.selectedClienteId);
    printComprobanteAbono(abonos, { clienteNombre: cliente ? [cliente.nombre, cliente.apellidoPaterno].filter(Boolean).join(' ') : null });
  } catch (err) { Utils.showToast(err.message, 'error'); }
}
