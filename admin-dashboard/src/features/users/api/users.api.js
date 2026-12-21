import apiClient from '@/shared/api/client';
import { cleanParams } from '@/shared/rbac/rbacHelpers';

export const usersApi = {
  async list(params = {}) {
    const { data } = await apiClient.get('/users/', { params: cleanParams(params) });
    return data;
  },

  async getById(userId) {
    const { data } = await apiClient.get(`/users/${userId}/`);
    return data;
  },

  async create(payload) {
    const { data } = await apiClient.post('/users/', payload);
    return data;
  },

  async update(userId, payload) {
    const { data } = await apiClient.patch(`/users/${userId}/`, payload);
    return data;
  },

  async updateStatus(userId, isActive) {
    const { data } = await apiClient.patch(`/users/${userId}/status/`, { is_active: isActive });
    return data;
  },

  async assignRole(userId, roleId) {
    const { data } = await apiClient.patch(`/users/${userId}/role/`, { role_id: roleId });
    return data;
  },

  async remove(userId) {
    await apiClient.delete(`/users/${userId}/`);
  },
};

export default usersApi;
