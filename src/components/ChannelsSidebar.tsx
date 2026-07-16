'use client';

import { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useBootcampStore } from '@/store/bootcampStore';
import { useChannelStore } from '@/store/channelStore';
import { Hash, Plus, Lock, LogOut, Settings } from 'lucide-react';
import CreateChannelModal from './CreateChannelModal';

export default function ChannelsSidebar() {
  const { user, signOut } = useAuthStore();
  const { activeBootcamp, members } = useBootcampStore();
  const { channels, activeChannel, setActiveChannel, fetchChannels } = useChannelStore();

  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    if (activeBootcamp) {
      fetchChannels(activeBootcamp.id);
    }
  }, [activeBootcamp, fetchChannels]);

  const currentUserMember = members.find(m => m.user_id === user?.id);
  const canCreateChannels = currentUserMember?.role === 'trainer' ||
                            currentUserMember?.role === 'admin' ||
                            currentUserMember?.role === 'group_leader';

  return (
    <div className="w-60 bg-gray-800 flex flex-col flex-shrink-0 border-r border-gray-700 h-full">
      <div className="h-12 flex items-center px-4 font-bold border-b border-gray-700 shadow-sm text-gray-100 truncate flex-shrink-0">
        {activeBootcamp ? activeBootcamp.name : 'Welcome'}
      </div>

      <div className="flex-1 overflow-y-auto py-3 px-2 space-y-4">
        {activeBootcamp ? (
          <>
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-gray-400 px-2 uppercase tracking-wider mb-2">
                <span>Text Channels</span>
                {canCreateChannels && (
                  <Plus
                    size={16}
                    className="cursor-pointer hover:text-gray-100"
                    onClick={() => setIsModalOpen(true)}
                  />
                )}
              </div>

              {channels.map((channel) => (
                <div
                  key={channel.id}
                  onClick={() => setActiveChannel(channel.id)}
                  className={`flex items-center px-2 py-1.5 rounded cursor-pointer group mb-0.5
                    ${activeChannel?.id === channel.id ? 'bg-gray-700 text-gray-100' : 'text-gray-400 hover:text-gray-100 hover:bg-gray-700/50'}
                  `}
                >
                  {channel.is_private ? (
                    <Lock size={16} className="mr-2 text-gray-500 group-hover:text-gray-300 flex-shrink-0" />
                  ) : (
                    <Hash size={18} className="mr-2 text-gray-500 group-hover:text-gray-300 flex-shrink-0" />
                  )}
                  <span className="truncate">{channel.name}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="p-4 text-sm text-gray-400 text-center">
            Select or create a Bootcamp to start chatting.
          </div>
        )}
      </div>

      {/* User Profile Area */}
      <div className="h-14 bg-gray-900 flex items-center px-3 space-x-2 flex-shrink-0">
        <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center flex-shrink-0 text-sm font-bold text-white">
          {user?.email?.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold truncate leading-tight text-white">{user?.email?.split('@')[0]}</div>
          <div className="text-xs text-gray-400 truncate">Online</div>
        </div>
        <button className="text-gray-400 hover:text-gray-100 p-1 rounded hover:bg-gray-700 flex-shrink-0">
          <Settings size={18} />
        </button>
        <button onClick={() => signOut()} className="text-gray-400 hover:text-gray-100 p-1 rounded hover:bg-gray-700 flex-shrink-0">
          <LogOut size={18} />
        </button>
      </div>

      <CreateChannelModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </div>
  );
}
