import React, { useEffect, useState } from 'react';
import api from '../services/api';
import {
  Bell, CheckCheck, Trash2, Info, AlertTriangle,
  AlertCircle, CheckCircle2, RefreshCw,
} from 'lucide-react';

const typeConfig = {
  info:    { icon: Info,          bg: '#e8f3fd', color: '#1f6fd1', border: '#c4def7', dot: '#1f6fd1' },
  success: { icon: CheckCircle2,  bg: '#eaf7f1', color: '#12805a', border: '#bfe6d4', dot: '#1fa274' },
  warning: { icon: AlertTriangle, bg: '#fdf4e3', color: '#a8650a', border: '#fde68a', dot: '#f59e0b' },
  danger:  { icon: AlertCircle,   bg: '#fcefef', color: '#c43434', border: '#fecaca', dot: '#d94444' },
};

const timeAgo = (date) => {
  const diff = Math.floor((Date.now() - new Date(date)) / 1000);
  if (diff < 60) return 'agora mesmo';
  if (diff < 3600) return `${Math.floor(diff / 60)} min atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d atrás`;
  return new Date(date).toLocaleDateString('pt-BR');
};

const Notifications = () => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all | unread | read

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data);
    } catch (err) {
      console.error('Erro ao buscar notificações:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchNotifications(); }, []);

  const handleMarkAsRead = async (id) => {
    try {
      await api.put(`/notifications/${id}/read`);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    } catch (err) {
      console.error('Erro ao marcar notificação:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await api.put('/notifications/read-all');
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    } catch (err) {
      console.error('Erro ao marcar todas:', err);
    }
  };

  const handleDeleteRead = async () => {
    try {
      await api.delete('/notifications/read');
      setNotifications(prev => prev.filter(n => !n.read));
    } catch (err) {
      console.error('Erro ao limpar notificações:', err);
    }
  };

  const filtered = notifications.filter(n => {
    if (filter === 'unread') return !n.read;
    if (filter === 'read') return n.read;
    return true;
  });

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <>
      <style>{`
        .nf { font-family: inherit; max-width: 680px; }
        .nf-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 24px; flex-wrap: wrap; gap: 12px; }
        .nf-title-wrap { display: flex; align-items: center; gap: 10px; }
        .nf-title { font-size: 22px; font-weight: 600; color: var(--text-primary); letter-spacing: -0.4px; }
        .nf-badge {
          background: #d94444; color: #fff;
          font-size: 11px; font-weight: 700;
          padding: 2px 8px; border-radius: 999px; min-width: 20px; text-align: center;
        }
        .nf-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .nf-btn {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 8px 14px; border-radius: 8px; border: 1.5px solid var(--border);
          font-size: 13px; font-weight: 500; font-family: inherit;
          cursor: pointer; background: var(--bg-card); color: var(--text-primary); transition: all 0.15s;
        }
        .nf-btn:hover { background: var(--bg-hover); border-color: #c6d2e0; }
        .nf-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        .nf-btn-danger { color: #c43434; border-color: #fecaca; background: var(--bg-card); }
        .nf-btn-danger:hover { background: #fcefef; }

        .nf-filters { display: flex; gap: 6px; margin-bottom: 20px; }
        .nf-filter {
          padding: 7px 16px; border-radius: 8px; border: 1.5px solid var(--border);
          font-size: 13px; font-weight: 500; font-family: inherit;
          cursor: pointer; background: var(--bg-card); color: var(--text-secondary); transition: all 0.15s;
        }
        .nf-filter:hover { background: var(--bg-hover); }
        .nf-filter.active { background: var(--tinta); color: #fff; border-color: #0c2d52; }

        .nf-list { display: flex; flex-direction: column; gap: 10px; }

        .nf-item {
          background: var(--bg-card); border: 1.5px solid var(--border-soft);
          border-radius: 14px; padding: 16px 18px;
          display: flex; gap: 14px; align-items: flex-start;
          transition: all 0.15s; position: relative;
        }
        .nf-item.unread { border-left: 3px solid; }
        .nf-item:hover { box-shadow: 0 2px 12px rgba(0,0,0,0.06); }
        .nf-item.read { opacity: 0.65; }

        .nf-icon-wrap {
          width: 38px; height: 38px; border-radius: 10px;
          display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        }
        .nf-content { flex: 1; min-width: 0; }
        .nf-message { font-size: 14px; color: var(--text-primary); line-height: 1.5; margin-bottom: 6px; }
        .nf-meta { display: flex; align-items: center; gap: 10px; }
        .nf-time { font-size: 12px; color: var(--text-muted); }
        .nf-mark-btn {
          font-size: 12px; color: #1f6fd1; background: none; border: none;
          cursor: pointer; padding: 0; font-family: inherit;
          font-weight: 500; transition: color 0.15s;
        }
        .nf-mark-btn:hover { color: #164f9c; }

        .nf-empty {
          text-align: center; padding: 64px 24px;
          background: var(--bg-card); border: 1.5px solid var(--border-soft);
          border-radius: 16px;
        }
        .nf-empty-icon {
          width: 56px; height: 56px; border-radius: 16px;
          background: var(--bg-hover); display: flex; align-items: center;
          justify-content: center; margin: 0 auto 16px;
        }
        .nf-empty p { font-size: 14px; color: var(--text-secondary); margin: 0; }
        .nf-empty h3 { font-size: 16px; font-weight: 600; color: var(--text-primary); margin: 0 0 6px; }

        .nf-loading { display: flex; flex-direction: column; gap: 10px; }
        .nf-skeleton {
          background: var(--bg-hover); border-radius: 14px; height: 76px;
          animation: shimmer 1.5s infinite linear;
          background: linear-gradient(90deg, #f6f9fc 25%, #edf2f7 50%, #f6f9fc 75%);
          background-size: 200% 100%;
        }
        @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
      `}</style>

      <div className="nf">
        <div className="nf-header">
          <div className="nf-title-wrap">
            <span className="nf-title">Notificações</span>
            {unreadCount > 0 && <span className="nf-badge">{unreadCount}</span>}
          </div>
          <div className="nf-actions">
            <button className="nf-btn" onClick={fetchNotifications} title="Atualizar">
              <RefreshCw size={13} />
              Atualizar
            </button>
            {unreadCount > 0 && (
              <button className="nf-btn" onClick={handleMarkAllAsRead}>
                <CheckCheck size={13} />
                Marcar todas como lidas
              </button>
            )}
            {notifications.some(n => n.read) && (
              <button className="nf-btn nf-btn-danger" onClick={handleDeleteRead}>
                <Trash2 size={13} />
                Limpar lidas
              </button>
            )}
          </div>
        </div>

        <div className="nf-filters">
          {[
            { key: 'all',    label: 'Todas' },
            { key: 'unread', label: `Não lidas${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
            { key: 'read',   label: 'Lidas' },
          ].map(f => (
            <button
              key={f.key}
              className={`nf-filter${filter === f.key ? ' active' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="nf-loading">
            {[1,2,3].map(i => <div key={i} className="nf-skeleton" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="nf-empty">
            <div className="nf-empty-icon">
              <Bell size={24} color="#8796ab" />
            </div>
            <h3>Nenhuma notificação</h3>
            <p>
              {filter === 'unread'
                ? 'Você está em dia com tudo!'
                : filter === 'read'
                ? 'Nenhuma notificação lida ainda.'
                : 'Nenhuma notificação por enquanto.'}
            </p>
          </div>
        ) : (
          <div className="nf-list">
            {filtered.map(notif => {
              const cfg = typeConfig[notif.type] || typeConfig.info;
              const Icon = cfg.icon;
              return (
                <div
                  key={notif.id}
                  className={`nf-item${notif.read ? ' read' : ' unread'}`}
                  style={!notif.read ? { borderLeftColor: cfg.dot } : {}}
                >
                  <div className="nf-icon-wrap" style={{ background: cfg.bg }}>
                    <Icon size={18} color={cfg.color} />
                  </div>
                  <div className="nf-content">
                    <p className="nf-message">{notif.message}</p>
                    <div className="nf-meta">
                      <span className="nf-time">{timeAgo(notif.createdAt)}</span>
                      {!notif.read && (
                        <button
                          className="nf-mark-btn"
                          onClick={() => handleMarkAsRead(notif.id)}
                        >
                          Marcar como lida
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};

export default Notifications;
