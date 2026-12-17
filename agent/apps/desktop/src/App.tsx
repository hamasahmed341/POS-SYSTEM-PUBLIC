import { useState } from 'react';

type Section = 'overview' | 'pairing' | 'printers' | 'history' | 'settings';

const nav: { id: Section; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', icon: '◫' },
  { id: 'pairing', label: 'POS connection', icon: '⌁' },
  { id: 'printers', label: 'Printers & drawer', icon: '▤' },
  { id: 'history', label: 'Print history', icon: '◷' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
];

export default function App() {
  const [section, setSection] = useState<Section>('overview');
  const [pairCode, setPairCode] = useState('');
  const [backendUrl, setBackendUrl] = useState('');
  const [printerName, setPrinterName] = useState('No printer configured');
  const title = nav.find(item => item.id === section)?.label ?? 'Overview';

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">P</div><div><strong>POS Agent</strong><span>HARDWARE BRIDGE</span></div></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{nav.map(item => <button key={item.id} className={section === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setSection(item.id)}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}</nav>
      <div className="sidebar-bottom"><span className="status-dot muted" /> Local agent <span className="version">v0.1.0</span></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><div className="eyebrow">DEVICE MANAGEMENT / {title.toUpperCase()}</div><h1>{title}</h1></div><div className="top-status"><span className="status-dot muted" /> Not connected</div></header>
      {section === 'overview' && <>
        <section className="welcome"><div><div className="eyebrow light">LOCAL PRINTING SERVICE</div><h2>Your POS hardware,<br/>connected locally.</h2><p>Connect this Windows device to your POS terminal to handle receipts and cash-drawer commands.</p><button className="primary" onClick={() => setSection('pairing')}>Connect to POS <span>→</span></button></div><div className="receipt-art"><div className="receipt-top">RECEIPT PREVIEW</div><div className="receipt-name">YOUR STORE</div><div className="receipt-line"/><div className="receipt-row"><span>Product item</span><b>1,200.00</b></div><div className="receipt-row"><span>Product item</span><b>450.00</b></div><div className="receipt-line"/><div className="receipt-row total"><span>TOTAL</span><b>1,650.00</b></div><div className="receipt-barcode">▥ ▥ ▥ ▥ ▥ ▥ ▥ ▥</div><div className="receipt-thanks">THANK YOU FOR SHOPPING</div></div></section>
        <div className="section-heading"><div><h3>Agent status</h3><p>Local hardware service overview</p></div><span className="live-label">LOCAL DEVICE</span></div>
        <div className="stats"><article className="stat-card"><span className="stat-icon">⌁</span><span className="stat-label">POS CONNECTION</span><strong>Not paired</strong><small>Pair this device to begin</small></article><article className="stat-card"><span className="stat-icon">▤</span><span className="stat-label">DEFAULT PRINTER</span><strong>{printerName}</strong><small>Configure a receipt printer</small></article><article className="stat-card"><span className="stat-icon">◷</span><span className="stat-label">PRINT JOBS TODAY</span><strong>0</strong><small>No jobs processed yet</small></article></div>
      </>}
      {section === 'pairing' && <section className="panel"><div className="panel-head"><div><h3>Connect to your POS</h3><p>Pair this local agent with a store terminal.</p></div><span className="step-pill">STEP 1 OF 2</span></div><label>POS backend URL</label><input value={backendUrl} onChange={e=>setBackendUrl(e.target.value)} placeholder="https://your-pos-domain.com"/><label>Pairing code</label><input value={pairCode} onChange={e=>setPairCode(e.target.value)} placeholder="Enter the code shown in POS settings" maxLength={12}/><p className="hint">Generate a pairing code from POS → Settings → Hardware Agent. Pairing codes should expire and can only be used once.</p><button className="primary" disabled={!backendUrl.trim() || !pairCode.trim()}>Continue pairing <span>→</span></button><p className="notice">Pairing UI is scaffolded. The secure pairing API will be connected after the POS backend endpoints are implemented.</p></section>}
      {section === 'printers' && <section className="panel"><div className="panel-head"><div><h3>Printers & cash drawer</h3><p>Configure the local receipt printer.</p></div><span className="step-pill">HARDWARE</span></div><div className="empty-hardware"><div className="hardware-icon">▤</div><strong>No printer configured</strong><p>Printer discovery and Windows spooler integration are the next hardware milestone.</p><button className="secondary" disabled>Discover printers</button></div><div className="drawer-info"><strong>Cash drawer</strong><p>Drawer kick will be sent through a compatible printer connection. Direct drawer support is not assumed.</p></div></section>}
      {section === 'history' && <section className="panel"><div className="panel-head"><div><h3>Print history</h3><p>Locally recorded print commands and outcomes.</p></div></div><div className="empty-hardware"><div className="hardware-icon">◷</div><strong>No print jobs yet</strong><p>Completed and failed jobs will appear here after the agent is connected.</p></div></section>}
      {section === 'settings' && <section className="panel"><div className="panel-head"><div><h3>Agent settings</h3><p>Local application configuration.</p></div></div><div className="setting-row"><div><strong>Start with Windows</strong><p>Launch the agent when this computer starts.</p></div><span className="coming-soon">COMING NEXT</span></div><div className="setting-row"><div><strong>Local data</strong><p>SQLite database for settings and print-job deduplication.</p></div><span className="coming-soon">PLANNED</span></div><div className="setting-row"><div><strong>Credential storage</strong><p>Use Windows Credential Manager for the permanent device secret.</p></div><span className="coming-soon">PLANNED</span></div></section>}
      <footer>POS Agent <span>•</span> Runs locally on this computer. POS remains the source of truth.</footer>
    </main>
  </div>;
}
