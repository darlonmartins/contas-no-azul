import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
});

// ── Interceptor de requisição: injeta o token
api.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('token') || localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Interceptor de resposta: trata expiração de sessão globalmente
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // 401 do próprio login (senha errada) não é sessão expirada: deixa a tela mostrar o erro
    const isAuthCall = (error.config?.url || '').includes('/auth/');
    if (error.response?.status === 401 && !isAuthCall) {
      // Token expirado ou inválido — limpa a sessão e redireciona para login
      localStorage.removeItem('token');
      localStorage.removeItem('userName');
      sessionStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
