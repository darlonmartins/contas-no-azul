import api from './api';

export const getBills       = (month) => api.get('/bills', { params: { month } });
export const createBill     = (data)  => api.post('/bills', data);
export const updateBill     = (id, data) => api.put(`/bills/${id}`, data);
export const togglePaid     = (id)    => api.patch(`/bills/${id}/toggle-paid`);
export const payBill        = (id, data) => api.post(`/bills/${id}/pay`, data);
export const unpayBill      = (id)    => api.post(`/bills/${id}/unpay`);
export const deleteBill     = (id)    => api.delete(`/bills/${id}`);
export const copyMonth      = (fromMonth, toMonth) => api.post('/bills/copy-month', { fromMonth, toMonth });
