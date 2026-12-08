import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Objectives from "./pages/Objectives";
import Notifications from './pages/Notifications';
import Settings from './pages/Settings';
import Cards from './pages/Cards';
import Accounts from './pages/Accounts';
import NotFound from './pages/NotFound';
import Registros from './pages/Registros';
import Categories from './pages/Categories';
import CardDetails from './pages/CardDetails';
import PaymentPage from './pages/PaymentPage';
import HomePage from './pages/HomePage';
import ObjectiveDetails from './pages/ObjectiveDetails';
import Metas from "./pages/MonthlyGoals";
import FixedExpenses from './pages/FixedExpenses';
import ContasAPagar from './pages/ContasAPagar';
import DebtPayoffSimulator from './pages/DebtPayoffSimulator';

import Layout from './components/layout/Layout';
import { useTrial } from './context/TrialContext';

// Sessão válida = existe token e ele ainda não venceu (exp do JWT)
const isAuthenticated = () => {
  const token = sessionStorage.getItem('token') || localStorage.getItem('token');
  if (!token) return false;
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (exp && exp * 1000 <= Date.now()) {
      localStorage.removeItem('token');
      sessionStorage.removeItem('token');
      return false;
    }
  } catch { /* token sem payload legível: deixa o backend decidir */ }
  return true;
};

const PrivateRoute = ({ children }) => {
  return isAuthenticated() ? children : <Navigate to="/login" />;
};

const TrialProtectedRoute = ({ children }) => {
  if (!isAuthenticated()) return <Navigate to="/login" />;

  const { isActive, hasPaid, status } = useTrial();

  if (!isActive && !hasPaid && status === 'expired') {
    return <Navigate to="/payment" />;
  }

  return children;
};

const AppRouter = () => {
  return (
    <Routes>
      <Route
        path="/"
        element={isAuthenticated() ? <Navigate to="/registros" /> : <HomePage />}
      />

      {/* Públicas */}
      {/* Já logado (ex.: "Lembrar-me"): vai direto pro Dashboard */}
      <Route path="/login" element={isAuthenticated() ? <Navigate to="/dashboard" replace /> : <Login />} />
      <Route path="/register" element={<Register />} />

      {/* Página de pagamento */}
      <Route path="/payment" element={<PrivateRoute><PaymentPage /></PrivateRoute>} />

      {/* Fora do layout */}
      <Route path="/home" element={<TrialProtectedRoute><Home /></TrialProtectedRoute>} />

      {/* Rotas com layout principal */}
      <Route
        element={
          <TrialProtectedRoute>
            <Layout />
          </TrialProtectedRoute>
        }
      >
        <Route path="/dashboard"          element={<Dashboard />} />
        <Route path="/cards"              element={<Cards />} />
        <Route path="/cards/:cardId"      element={<CardDetails />} />
        <Route path="/objectives"         element={<Objectives />} />
        <Route path="/objectives/:id"     element={<ObjectiveDetails />} />
        <Route path="/metas"              element={<Metas />} />
        <Route path="/notifications"      element={<Notifications />} />
        <Route path="/settings"           element={<Settings />} />
        <Route path="/accounts"           element={<Accounts />} />
        <Route path="/registros"          element={<Registros />} />
        <Route path="/categories"         element={<Categories />} />
        <Route path="/fixed-expenses"     element={<FixedExpenses />} />
        <Route path="/goals"              element={<Navigate to="/objectives" />} />
        <Route path="/contas-a-pagar" element={<ContasAPagar />} />
        <Route path="/simulador-divida" element={<DebtPayoffSimulator />} />
      </Route>

      {/* 404 */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default AppRouter;
