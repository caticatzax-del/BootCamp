'use client';

import { useState } from 'react';
import { useChannelStore } from '@/store/channelStore';
import { useAuthStore } from '@/store/authStore';
import { useBootcampStore } from '@/store/bootcampStore';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function CreateChannelModal({ isOpen, onClose }: Props) {
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);

  const { createChannel, loading, error, clearError } = useChannelStore();
  const { user } = useAuthStore();
  const { activeBootcamp, members } = useBootcampStore();

  if (!isOpen || !activeBootcamp || !user) return null;

  const currentUserMember = members.find(m => m.user_id === user.id);
  const isGroupLeader = currentUserMember?.role === 'group_leader';
  const isAdminOrTrainer = currentUserMember?.role === 'trainer' || currentUserMember?.role === 'admin';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;

    const createError = await createChannel(activeBootcamp.id, name, isPrivate, user.id);

    // Keep the modal open on failure so the error is visible.
    if (createError) return;

    setName('');
    setIsPrivate(false);
    onClose();
  };

  const handleClose = () => {
    clearError();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-gray-800 p-6 rounded-lg w-full max-w-md">
        <h2 className="text-xl font-bold text-white mb-4">Create Channel</h2>

        {error && (
          <div className="mb-4 bg-red-900/40 border border-red-700 rounded px-3 py-2 text-sm text-red-200 break-words">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-gray-300 text-xs font-bold uppercase mb-2">Channel Name</label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-gray-500">#</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full pl-8 pr-2 py-2 bg-gray-900 text-white rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="new-channel"
              />
            </div>
          </div>

          {(isAdminOrTrainer || isGroupLeader) && (
            <div className="mb-6 flex items-center">
              <input
                type="checkbox"
                id="private-channel"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="mr-2 cursor-pointer"
              />
              <label htmlFor="private-channel" className="text-gray-300 text-sm cursor-pointer">
                Make Private Channel (Sub-Chat)
              </label>
            </div>
          )}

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
              {loading ? 'Creating...' : 'Create Channel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
