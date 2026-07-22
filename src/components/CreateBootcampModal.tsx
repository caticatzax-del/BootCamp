'use client';

import { useState } from 'react';
import { useBootcampStore } from '@/store/bootcampStore';
import { useAuthStore } from '@/store/authStore';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function CreateBootcampModal({ isOpen, onClose }: Props) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const { createBootcamp, loading, error, clearError } = useBootcampStore();
  const { user } = useAuthStore();

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name) return;

    const created = await createBootcamp(name, description, user.id);

    // Only close on success — closing on failure hides the error and looks
    // exactly like nothing happened.
    if (!created) return;

    setName('');
    setDescription('');
    onClose();
  };

  const handleClose = () => {
    clearError();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-gray-800 p-6 rounded-lg w-full max-w-md">
        <h2 className="text-xl font-bold text-white mb-4">Create Your Bootcamp</h2>
        <p className="text-gray-400 text-sm mb-4">Give your new bootcamp server a name. You will be assigned as the Trainer.</p>

        {error && (
          <div className="mb-4 bg-red-900/40 border border-red-700 rounded px-3 py-2 text-sm text-red-200 break-words">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-gray-300 text-xs font-bold uppercase mb-2">Bootcamp Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-2 bg-gray-900 text-white rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g., Summer Web Dev Bootcamp"
            />
          </div>

          <div className="mb-6">
            <label className="block text-gray-300 text-xs font-bold uppercase mb-2">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-2 bg-gray-900 text-white rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Optional description"
            />
          </div>

          <div className="flex justify-end space-x-3">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-gray-300 hover:underline"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !name}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Creating...' : 'Create Bootcamp'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
