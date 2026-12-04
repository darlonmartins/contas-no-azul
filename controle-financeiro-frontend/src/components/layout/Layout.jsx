import React, { useState, useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  CreditCard,
  Landmark,
  ListChecks,
  Flag,
  DollarSign,
  FolderKanban,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  Repeat2,
  ClipboardList,
  Calculator,
} from "lucide-react";
import logo from "@/assets/logo.png";

const sections = [
  {
    title: "Principal",
    items: [
      { path: "/dashboard",  label: "Dashboard",    icon: LayoutDashboard },
      { path: '/contas-a-pagar', label: 'Contas a pagar', icon: ClipboardList },
      { path: "/accounts",   label: "Contas",        icon: Landmark },
      { path: "/cards",      label: "Cartões",       icon: CreditCard },
    ],
  },
  {
    title: "Gestão financeira",
    items: [
      { path: "/registros",   label: "Registros",   icon: ListChecks },
      { path: "/objectives",  label: "Objetivos",   icon: Flag },
      { path: "/metas",       label: "Metas",       icon: DollarSign },
      { path: "/categories",  label: "Categorias",  icon: FolderKanban },
      { path: '/fixed-expenses', label: 'Despesas fixas', icon: Repeat2 },
      { path: '/simulador-divida', label: 'Simulador de dívida', icon: Calculator },
    ],
  },
  {
    title: "Sistema",
    items: [
      { path: "/notifications", label: "Notificações",  icon: Bell },
      { path: "/settings",      label: "Configurações", icon: Settings },
    ],
  },
];

const Layout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [userName, setUserName] = useState(localStorage.getItem("userName") || "Usuário");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setUserName(localStorage.getItem("userName") || "Usuário");
    window.addEventListener("userNameUpdated", handleUpdate);
    return () => window.removeEventListener("userNameUpdated", handleUpdate);
  }, []);

  useEffect(() => {
    const fetchUnread = async () => {
      try {
        const token = sessionStorage.getItem("token") || localStorage.getItem("token");
        if (!token) return;
        const res = await fetch(`${import.meta.env.VITE_API_URL}/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        setUnreadCount(data.filter(n => !n.read).length);
      } catch {}
    };
    fetchUnread();
    const interval = setInterval(fetchUnread, 2 * 60 * 1000);
    return () => clearInterval(interval);
  }, [location.pathname]);

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("userName");
    sessionStorage.removeItem("token");
    navigate("/login");
  };

  const initials = userName
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  const isActive = (path) =>
    location.pathname === path || location.pathname.startsWith(path + "/");

  const SidebarContent = () => (
    <div className="sb">
      <Link to="/dashboard" className="sb-brand" onClick={() => setMobileOpen(false)}>
        <img src={logo} alt="Contas no Azul" />
      </Link>

      <nav className="sb-nav" aria-label="Navegação principal">
        {sections.map((section) => (
          <div key={section.title} className="sb-group">
            <div className="sb-group-title">{section.title}</div>
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileOpen(false)}
                  className={`sb-link${active ? " active" : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
                  <span>{item.label}</span>
                  {item.path === "/notifications" && unreadCount > 0 && (
                    <span className="sb-count">{unreadCount > 99 ? "99+" : unreadCount}</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sb-user">
        <div className="sb-avatar" aria-hidden="true">{initials}</div>
        <div className="sb-user-name" title={userName}>{userName}</div>
        <button className="sb-logout" onClick={handleLogout} title="Sair da conta" aria-label="Sair da conta">
          <LogOut size={16} />
        </button>
      </div>
    </div>
  );

  return (
    <>
      <style>{`
        .layout-root { display: flex; min-height: 100vh; background: var(--bg-page); }

        .layout-sidebar {
          width: 248px; flex-shrink: 0;
          background: var(--bg-sidebar);
          position: fixed; top: 0; left: 0; bottom: 0;
          z-index: 40; display: flex; flex-direction: column; overflow: hidden;
        }
        .sb { display: flex; flex-direction: column; height: 100%; }
        .sb-brand { display: block; padding: 20px 20px 8px; }
        .sb-brand img { display: block; width: 168px; max-width: 100%; height: auto; border-radius: 14px; }

        .sb-nav { flex: 1; padding: 12px 12px 8px; overflow-y: auto; }
        .sb-nav::-webkit-scrollbar { width: 3px; }
        .sb-nav::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 99px; }
        .sb-group { margin-bottom: 18px; }
        .sb-group-title { font-size: 12px; font-weight: 500; color: rgba(220,238,251,0.42); padding: 0 10px; margin-bottom: 4px; }

        .sb-link {
          display: flex; align-items: center; gap: 11px;
          padding: 8px 10px; border-radius: 10px; margin-bottom: 1px;
          text-decoration: none; font-size: 14px; font-weight: 500;
          color: var(--text-sidebar);
          transition: background-color 0.15s, color 0.15s;
        }
        .sb-link:hover { background: rgba(220,238,251,0.08); color: #fff; }
        .sb-link.active { background: var(--ceu); color: var(--tinta); font-weight: 600; }
        html.dark .sb-link.active { background: #dceefb; color: #0c2d52; }
        .sb-link:focus-visible { outline-color: #9cc8f2; }
        .sb-count {
          margin-left: auto; background: #d94444; color: #fff;
          font-size: 11px; font-weight: 600; padding: 0 6px; line-height: 18px;
          border-radius: 999px; min-width: 18px; text-align: center;
          font-variant-numeric: tabular-nums;
        }

        .sb-user {
          display: flex; align-items: center; gap: 10px;
          margin: 8px 12px 14px; padding: 10px 8px 10px 10px; border-radius: 12px;
          background: rgba(220,238,251,0.07);
        }
        .sb-avatar {
          width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;
          background: var(--ceu); color: var(--tinta);
          display: flex; align-items: center; justify-content: center;
          font-size: 12px; font-weight: 700;
        }
        .sb-user-name { flex: 1; min-width: 0; font-size: 13px; font-weight: 500; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sb-logout {
          width: 32px; height: 32px; border-radius: 8px; border: none; flex-shrink: 0;
          background: transparent; color: rgba(220,238,251,0.55); cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          transition: background-color 0.15s, color 0.15s;
        }
        .sb-logout:hover { background: rgba(217,68,68,0.18); color: #fca5a5; }

        .layout-main { margin-left: 248px; flex: 1; display: flex; flex-direction: column; min-height: 100vh; min-width: 0; }

        .layout-topbar {
          background: var(--bg-topbar); border-bottom: 1px solid var(--border-soft);
          padding: 0 32px; height: 56px;
          display: flex; align-items: center; justify-content: space-between;
          position: sticky; top: 0; z-index: 30;
        }
        .layout-topbar-right { display: flex; align-items: center; gap: 6px; margin-left: auto; }
        .layout-greeting { font-size: 14px; color: var(--text-secondary); padding-left: 6px; }
        .layout-bell {
          position: relative; width: 36px; height: 36px; border-radius: 10px;
          display: flex; align-items: center; justify-content: center;
          color: var(--text-secondary); text-decoration: none;
          transition: background-color 0.15s;
        }
        .layout-bell:hover { background: var(--border-soft); color: var(--text-primary); }
        .layout-bell-dot {
          position: absolute; top: 3px; right: 1px;
          background: #d94444; color: #fff; font-size: 10px; font-weight: 600;
          padding: 0 5px; line-height: 16px; border-radius: 999px; min-width: 16px; text-align: center;
          border: 2px solid var(--bg-topbar); font-variant-numeric: tabular-nums;
        }
        .layout-content { flex: 1; padding: 28px 32px 48px; width: 100%; max-width: 1360px; }

        .layout-mobile-toggle {
          display: none; background: none; border: none; cursor: pointer;
          color: var(--text-secondary); padding: 6px; border-radius: 8px;
        }
        .layout-mobile-brand { display: none; font-size: 15px; font-weight: 650; color: var(--text-primary); }
        .layout-mobile-overlay {
          display: none; position: fixed; inset: 0;
          background: rgba(6,18,35,0.5); z-index: 39; backdrop-filter: blur(2px);
        }

        @media (max-width: 768px) {
          .layout-sidebar { transform: translateX(-100%); transition: transform 0.25s; }
          .layout-sidebar.open { transform: translateX(0); }
          .layout-main { margin-left: 0; }
          .layout-mobile-toggle, .layout-mobile-brand { display: flex; }
          .layout-mobile-overlay.open { display: block; }
          .layout-topbar { padding: 0 16px; }
          .layout-content { padding: 20px 16px 40px; }
          .layout-greeting { display: none; }
        }
      `}</style>

      <div className="layout-root">
        <aside className={`layout-sidebar${mobileOpen ? " open" : ""}`}>
          <SidebarContent />
        </aside>

        <div
          className={`layout-mobile-overlay${mobileOpen ? " open" : ""}`}
          onClick={() => setMobileOpen(false)}
        />

        <div className="layout-main">
          <header className="layout-topbar">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button className="layout-mobile-toggle" onClick={() => setMobileOpen(!mobileOpen)} aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}>
                {mobileOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
              <span className="layout-mobile-brand">Contas no Azul</span>
            </div>
            <div className="layout-topbar-right">
              <Link
                to="/notifications"
                className="layout-bell"
                aria-label={unreadCount > 0 ? `${unreadCount} notificações não lidas` : "Notificações"}
              >
                <Bell size={19} />
                {unreadCount > 0 && (
                  <span className="layout-bell-dot">{unreadCount > 99 ? "99+" : unreadCount}</span>
                )}
              </Link>
              <span className="layout-greeting">Olá, {userName.split(" ")[0]}</span>
            </div>
          </header>

          <main className="layout-content">
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
};

export default Layout;
