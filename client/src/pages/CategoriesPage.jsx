import React, { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Tag } from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#ef4444', '#06b6d4', '#6366f1'];

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', type: 'expense', color: '#10b981', icon: 'tag' });
  const [error, setError] = useState('');

  const load = () => api.get('/api/categories').then(setCategories);
  useEffect(() => {
    load();
  }, []);

  const openNew = () => {
    setEditing(null);
    setError('');
    setForm({ name: '', type: 'expense', color: '#10b981', icon: 'tag' });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditing(cat);
    setError('');
    setForm({ name: cat.name, type: cat.type, color: cat.color, icon: cat.icon });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await api.put(`/api/categories/${editing.id}`, form);
      } else {
        await api.post('/api/categories', form);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (cat) => {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    try {
      await api.delete(`/api/categories/${cat.id}`);
      load();
    } catch (err) {
      const other = categories.find((c) => c.id !== cat.id && c.type === cat.type);
      if (other && window.confirm(`${err.message}\n\nReassign linked transactions to "${other.name}" and delete?`)) {
        await api.delete(`/api/categories/${cat.id}?reassign_to=${other.id}`);
        load();
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Categories</h1>
          <p className="text-sm text-slate-500">Organize transactions in a way that makes sense to you.</p>
        </div>
        <button onClick={openNew} className="btn-primary">
          <Plus className="w-4 h-4" /> New category
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => (
          <div key={cat.id} className="card p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
                style={{ backgroundColor: cat.color || '#10b981' }}
              >
                <Tag className="w-5 h-5" />
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => openEdit(cat)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(cat)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">{cat.name}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {cat.transaction_count} transactions · <span className="capitalize">{cat.type}</span>
              </p>
              <span
                className={`inline-block mt-3 px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                  cat.type === 'income'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {cat.type}
              </span>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} title={editing ? 'Edit Category' : 'New Category'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Category Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Fitness, Subscriptions"
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Type</label>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="input"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">Color</label>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm({ ...form, color: c })}
                  className={`w-7 h-7 rounded-full border-2 ${
                    form.color === c ? 'border-slate-900 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Save Changes' : 'Add Category'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
