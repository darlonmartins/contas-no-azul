import React from 'react';
import { Link } from 'react-router-dom';

const NotFound = () => (
  <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 24, background: 'var(--bg-page)' }}>
    <p className="money-hero" style={{ fontSize: 88, color: 'var(--tinta)', margin: 0 }}>404</p>
    <h1 style={{ margin: '8px 0 6px', fontSize: 22, fontWeight: 650, color: 'var(--text-primary)' }}>Esta página não existe</h1>
    <p style={{ margin: '0 0 24px', fontSize: 14, color: 'var(--text-secondary)' }}>O endereço pode ter mudado ou estar digitado errado.</p>
    <Link to="/dashboard" className="btn btn-primary" style={{ textDecoration: 'none' }}>Ir para o Dashboard</Link>
  </main>
);

export default NotFound;
