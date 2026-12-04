import api from './api';

export const getFixedExpenses = () => api.get('/fixed-expenses');

export const cancelFutureFixed = (fixedGroupId) =>
  api.delete(`/fixed-expenses/${fixedGroupId}/future`);

export const deleteAllFixed = (fixedGroupId) =>
  api.delete(`/fixed-expenses/${fixedGroupId}/all`);

export const updateFixed = (fixedGroupId, data) =>
  api.put(`/fixed-expenses/${fixedGroupId}`, data);
