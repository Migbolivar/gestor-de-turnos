import { useEffect, useState } from 'react';

type View = 'ciudadano' | 'operador' | 'pantalla';
type Service = { id: string; code: string; name: string; avg_service_minutes: number };

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function getViewFromHash(): View {
  const h = window.location.hash.replace('#/', '').replace('#', '');
  if (h === 'operador' || h === 'pantalla') return h;
  return 'ciudadano';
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
    fetch(`${API_BASE}/healthz`)
      .then((r) => r.json())
      .then(() => setApiStatus('API conectada'))
      .catch(() => setApiStatus('API no disponible (inicia el backend)'));

    fetch(`${API_BASE}/api/services`)
      .then((r) => r.json())
      .then((d) => setServices(d.services || []))
      .catch(() => setServices([]));
  }, []);

  return (
    <div className="app">
      <header className="header">
        <div>
          <p className="eyebrow">Fila Cero</p>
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
        <span>MVP en construcción — Paso 1: scaffold + Docker + seed</span>
        <span>API: {API_BASE}</span>
      </footer>
    </div>
  );
}

function Ciudadano({ services }: { services: Service[] }) {
  return (
    <section>
      <h2>Solicitar turno</h2>
      <p className="muted">Selecciona el servicio e ingresa tus datos. (Formulario funcional en el siguiente paso)</p>
      <div className="grid">
        <label>Servicio
          <select defaultValue="">
            <option value="" disabled>Selecciona un servicio</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
          </select>
        </label>
        <label>Cédula<input placeholder="V-12345678" /></label>
        <label>Nombre<input placeholder="Nombre y apellido" /></label>
        <label>Contacto (opcional)<input placeholder="Correo / Telegram" /></label>
      </div>
      <button className="primary" disabled>Generar turno (próximo paso)</button>
      <div className="card info">
        <strong>Estado del turno</strong>
        <p>Al crear tu turno verás aquí: código (ej. A-014), posición, ETA y estado.</p>
      </div>
    </section>
  );
}

function Operador({ services }: { services: Service[] }) {
  return (
    <section>
      <h2>Panel de operador</h2>
      <p className="muted">Gestiona la cola de atención por taquilla.</p>
      <div className="grid">
        <div className="card">
          <strong>Servicios configurados</strong>
          <ul>
            {services.length === 0 && <li>Cargando servicios...</li>}
            {services.map((s) => <li key={s.id}>{s.code} — {s.name} ({s.avg_service_minutes} min prom.)</li>)}
          </ul>
        </div>
        <div className="card">
          <strong>Acciones (próximo paso)</strong>
          <div className="actions">
            <button disabled>Llamar siguiente</button>
            <button disabled>Re-llamar</button>
            <button disabled>Atendido</button>
            <button disabled>Ausente</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Pantalla() {
  return (
    <section className="display">
      <h2>Pantalla pública</h2>
      <p className="muted">Últimos turnos llamados por taquilla.</p>
      <div className="display-board">
        <div className="display-now">
          <span className="label">Turno actual</span>
          <div className="big">A-000</div>
          <span>Taquilla 1</span>
        </div>
        <div className="card">
          <strong>Últimos llamados</strong>
          <p className="muted">Se mostrará el historial reciente en tiempo real.</p>
        </div>
      </div>
    </section>
  );
}
