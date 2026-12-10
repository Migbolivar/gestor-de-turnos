import { useEffect, useMemo, useState } from 'react';

type View = 'ciudadano' | 'operador' | 'pantalla';
type Service = { id: string; code: string; name: string; avg_service_minutes: number };
type Ticket = {
  ticketNumber: string; status: string;
  service?: { id: string; code: string; name: string } | null;
  counter?: { id: string; name: string } | null;
  position: number | null; peopleAhead: number | null; etaMinutes: number | null;
  citizenName?: string; // only present in operator responses
  citizenIdNumber?: string; // only present in operator responses
  contact?: string; // only present in operator responses
};

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function getViewFromHash(): View {
  const h = window.location.hash.replace('#/', '').replace('#', '');
  if (h === 'operador' || h === 'pantalla') return h;
  return 'ciudadano';
}

async function api(path: string, opts?: RequestInit) {
  const res = await fetch(`${API_BASE}${path}`, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || 'Error de API'), { data, status: res.status });
  return data;
}

export function App() {
  const [view, setView] = useState<View>(getViewFromHash());
  const [services, setServices] = useState<Service[]>([]);
  const [apiStatus, setApiStatus] = useState<string>('comprobando...');

  useEffect(() => {
    const onHash = () => setView(getViewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/healthz`).then(r => r.json()).then(() => setApiStatus('API conectada')).catch(() => setApiStatus('API no disponible'));
    api('/api/services').then(d => setServices(d.services || [])).catch(() => setServices([]));
  }, []);

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>Gestor de Turnos</h1>
          <p className="sub">Sistema digital de gestión de turnos para atención ciudadana</p>
        </div>
        <span className={`badge ${apiStatus.includes('conectada') ? 'ok' : 'warn'}`}>{apiStatus}</span>
      </header>

      <nav className="nav">
        <a className={view === 'ciudadano' ? 'active' : ''} href="#/ciudadano">Ciudadano</a>
        <a className={view === 'operador' ? 'active' : ''} href="#/operador">Operador</a>
        <a className={view === 'pantalla' ? 'active' : ''} href="#/pantalla">Pantalla pública</a>
      </nav>

      <main className="panel">
        {view === 'ciudadano' && <Ciudadano services={services} />}
        {view === 'operador' && <Operador services={services} />}
        {view === 'pantalla' && <Pantalla />}
      </main>

      <footer className="footer">
        <span>MVP funcional — tiempo real + notificaciones</span>
        <span>API: {API_BASE}</span>
      </footer>
    </div>
  );
}

function useSSE(onEvent: (ev: MessageEvent) => void) {
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource(`${API_BASE}/api/events`);
      es.onmessage = onEvent;
      ['queue.updated','ticket.near','ticket.called','ticket.recalled','ticket.served','ticket.missed','ticket.created'].forEach(t => {
        es?.addEventListener(t, onEvent as any);
      });
    } catch {}
    return () => { es?.close(); };
  }, []);
}

function Ciudadano({ services }: { services: Service[] }) {
  const [serviceId, setServiceId] = useState('');
  const [cedula, setCedula] = useState('');
  const [nombre, setNombre] = useState('');
  const [contacto, setContacto] = useState('');
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [lookup, setLookup] = useState('');
  const [lookupPin, setLookupPin] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function refreshTicket(code: string, pin?: string) {
    const url = pin ? `/api/tickets/${encodeURIComponent(code)}?pin=${encodeURIComponent(pin)}` : `/api/tickets/${encodeURIComponent(code)}`;
    try { const t = await api(url); setTicket(t); } catch {}
  }

  useSSE((e) => {
    if (!ticket) return;
    // refresh on any relevant event, include PIN if we have it
    refreshTicket(ticket.ticketNumber, lookupPin || undefined);
  });

  useEffect(() => {
    if (!ticket) return;
    const id = setInterval(() => refreshTicket(ticket.ticketNumber, lookupPin || undefined), 10000); // fallback polling
    return () => clearInterval(id);
  }, [ticket?.ticketNumber, lookupPin]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const res = await api('/api/tickets', { method: 'POST', body: JSON.stringify({ serviceId, citizenIdNumber: cedula, citizenName: nombre, contact: contacto || undefined }) });
      // New response format: { ticket, lookupPin }
      setTicket(res.ticket);
      if (res.lookupPin) { setLookupPin(res.lookupPin); setMsg(`Turno creado: ${res.ticket.ticketNumber} — PIN: ${res.lookupPin} (guárdalo para consultar)`); }
      else { setMsg(`Turno creado: ${res.ticket.ticketNumber}`); }
    } catch (e: any) {
      setErr(e.message);
      if (e?.data?.error?.ticket) setTicket(e.data.error.ticket);
    }
  }

  async function buscar() {
    setErr(''); setMsg('');
    const code = lookup.trim();
    if (!code) { setErr('Introduce un código de turno'); return; }
    if (!lookupPin) { setErr('Introduce el PIN de verificación'); return; }
    try { const t = await api(`/api/tickets/${encodeURIComponent(code)}?pin=${encodeURIComponent(lookupPin)}`); setTicket(t); setMsg('Turno encontrado'); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <section>
      <h2>Solicitar turno</h2>
      <form onSubmit={submit} className="grid">
        <label>Servicio
          <select value={serviceId} onChange={e => setServiceId(e.target.value)} required>
            <option value="">Selecciona un servicio</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
          </select>
        </label>
        <label>Cédula<input value={cedula} onChange={e=>setCedula(e.target.value)} placeholder="V-12345678" required /></label>
        <label>Nombre<input value={nombre} onChange={e=>setNombre(e.target.value)} placeholder="Nombre y apellido" required /></label>
        <label>Contacto (opcional)<input value={contacto} onChange={e=>setContacto(e.target.value)} placeholder="Correo / Telegram" /></label>
        <div style={{display:'flex',alignItems:'end'}}><button className="primary" type="submit">Generar turno</button></div>
      </form>

      <div className="card" style={{marginBottom:12}}>
        <strong>Consultar turno por código</strong>
        <div className="actions">
          <input value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="Ej: A-X7K-042" />
          <input value={lookupPin} onChange={e=>setLookupPin(e.target.value)} placeholder="PIN (6 dígitos)" maxLength={6} />
          <button onClick={buscar} type="button">Consultar</button>
        </div>
      </div>

      {msg && <p style={{color:'#0b6e4f', fontWeight:600}}>{msg}</p>}
      {err && <p style={{color:'#b42318', fontWeight:600}}>{err}</p>}

      {ticket && (
        <div className="card info">
          <strong>Tu turno: {ticket.ticketNumber}</strong>
          <p>Estado: <b>{statusLabel(ticket.status)}</b></p>
          <p>Servicio: {ticket.service?.name || '-'}</p>
          <p>Personas delante: {ticket.peopleAhead ?? '-'}</p>
          <p>ETA estimado: {ticket.etaMinutes ?? '-'} min</p>
          <p>Taquilla: {ticket.counter?.name || 'Por asignar'}</p>
          <small className="muted">Se actualiza en tiempo real (SSE) y por polling cada 10s.</small>
        </div>
      )}
    </section>
  );
}

function Operador({ services }: { services: Service[] }) {
  const [serviceId, setServiceId] = useState('');
  const [counterId, setCounterId] = useState('ctr_1');
  const [queue, setQueue] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  // The operator token lives only in this tab (sessionStorage), never in
  // localStorage and never in the bundle. It is sent as a Bearer header.
  const [token, setToken] = useState<string>(() => sessionStorage.getItem('operator_token') || '');
  const [tokenInput, setTokenInput] = useState('');

  useEffect(() => { if (services[0] && !serviceId) setServiceId(services[0].id); }, [services]);
  useEffect(() => {
    if (serviceId === 'svc_info') setCounterId('ctr_1');
    if (serviceId === 'svc_docs') setCounterId('ctr_2');
  }, [serviceId]);

  async function load() {
    if (!serviceId) return;
    try { setQueue(await operatorApi(`/api/operator/queue?serviceId=${encodeURIComponent(serviceId)}`)); } catch {}
  }
  useEffect(() => { load(); }, [serviceId]);
  useSSE(() => { load(); });
  useEffect(() => { const id = setInterval(load, 10000); return () => clearInterval(id); }, [serviceId]);

  async function action(fn: () => Promise<any>) {
    setErr(''); setMsg('');
    if (!token) { setErr('Introduce la clave de operador para gestionar la cola.'); return; }
    try { const r = await fn(); setMsg(`OK: ${r?.ticket?.ticketNumber || 'acción realizada'}`); await load(); }
    catch(e:any){
      setErr(e.status === 401 ? 'Clave de operador incorrecta o no configurada en el servidor (401).' : e.message);
      await load();
    }
  }

  function saveToken(e: React.FormEvent) {
    e.preventDefault();
    const value = tokenInput.trim();
    if (!value) return;
    sessionStorage.setItem('operator_token', value);
    setToken(value);
    setTokenInput('');
    setErr('');
    setMsg('Clave de operador guardada para esta pestaña.');
  }

  function forgetToken() {
    sessionStorage.removeItem('operator_token');
    setToken('');
    setErr('');
    setMsg('Clave de operador eliminada de esta pestaña.');
  }

  function operatorApi(path: string, opts?: RequestInit) {
    return api(path, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  }

  const current = queue?.current;
  return (
    <section>
      <h2>Panel de operador</h2>

      <form className="card" onSubmit={saveToken} style={{marginBottom:12}}>
        <strong>Acceso de operador</strong>
        <div className="actions" style={{marginTop:8}}>
          <input
            type="password"
            value={tokenInput}
            onChange={e => setTokenInput(e.target.value)}
            placeholder="Clave de operador"
            autoComplete="current-password"
          />
          <button type="submit" disabled={!tokenInput.trim()}>Guardar clave</button>
          {token && <button type="button" onClick={forgetToken}>Quitar clave</button>}
        </div>
        <small className="muted">
          {token
            ? 'Clave guardada solo en esta pestaña (sessionStorage).'
            : 'Sin clave, el servidor rechaza las acciones de operador con 401.'}
        </small>
      </form>

      <div className="grid">
        <label>Servicio
          <select value={serviceId} onChange={e=>setServiceId(e.target.value)}>
            {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Taquilla
          <select value={counterId} onChange={e=>setCounterId(e.target.value)}>
            <option value="ctr_1">Taquilla 1</option>
            <option value="ctr_2">Taquilla 2</option>
          </select>
        </label>
      </div>

      <div className="actions">
        <button className="primary" onClick={() => action(() => operatorApi(`/api/operator/counters/${counterId}/call-next`, {method:'POST'}))}>Llamar siguiente</button>
        <button onClick={() => current && action(() => operatorApi(`/api/operator/tickets/${current.ticketNumber}/recall`, {method:'POST'}))} disabled={!current}>Re-llamar</button>
        <button onClick={() => current && action(() => operatorApi(`/api/operator/tickets/${current.ticketNumber}/serve`, {method:'POST'}))} disabled={!current}>Atendido</button>
        <button onClick={() => current && action(() => operatorApi(`/api/operator/tickets/${current.ticketNumber}/miss`, {method:'POST'}))} disabled={!current}>Ausente</button>
      </div>

      {msg && <p style={{color:'#0b6e4f', fontWeight:600}}>{msg}</p>}
      {err && <p style={{color:'#b42318', fontWeight:600}}>{err}</p>}

      <div className="grid">
        <div className="card">
          <strong>En atención</strong>
          <p style={{fontSize:28, margin:'8px 0'}}>{current?.ticketNumber || '—'}</p>
          <p className="muted">{current?.citizenName || 'Sin turno llamado'} {current?.counter?.name ? `(${current.counter.name})` : ''}</p>
        </div>
        <div className="card">
          <strong>Cola en espera ({queue?.waiting?.length || 0})</strong>
          <ul>
            {(queue?.waiting || []).map((t:any) => <li key={t.ticketNumber}>{t.ticketNumber} — {t.citizenName} <span className="muted">({statusLabel(t.status)})</span></li>)}
            {!queue?.waiting?.length && <li className="muted">No hay turnos en espera.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Pantalla() {
  const [display, setDisplay] = useState<any>({ recent: [] });
  async function load() { try { setDisplay(await api('/api/display')); } catch {} }
  useEffect(() => { load(); }, []);
  useSSE(() => { load(); });
  useEffect(() => { const id = setInterval(load, 10000); return () => clearInterval(id); }, []);
  const current = (display.recent || []).find((r:any) => r.status === 'CALLED');
  return (
    <section className="display">
      <h2>Pantalla pública</h2>
      <div className="display-board">
        <div className="display-now">
          <span className="label">Turno actual</span>
          <div className="big">{current?.ticket_number || '—'}</div>
          <span>{current?.counter_name || 'Taquilla por asignar'}</span>
        </div>
        <div className="card">
          <strong>Últimos llamados</strong>
          <ul>
            {(display.recent || []).slice(0,8).map((r:any, i:number) => (
              <li key={i}><b>{r.ticket_number}</b> — {r.counter_name || 'Taquilla'} <span className="muted">({statusLabel(r.status)})</span></li>
            ))}
            {!display.recent?.length && <li className="muted">Sin llamados aún.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}

function statusLabel(s: string) {
  const map: Record<string,string> = { WAITING:'En espera', NEAR:'Próximo', CALLED:'En atención', SERVED:'Atendido', ABSENT:'Ausente', CANCELLED:'Cancelado' };
  return map[s] || s;
}
