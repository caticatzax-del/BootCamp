'use client';

import { useAuthStore } from '@/store/authStore';
import { useBootcampStore } from '@/store/bootcampStore';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import CreateBootcampModal from '@/components/CreateBootcampModal';
import ChannelsSidebar from '@/components/ChannelsSidebar';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuthStore();
  const { bootcamps, activeBootcamp, setActiveBootcamp, fetchBootcamps, loading: bcLoading } = useBootcampStore();
  const router = useRouter();

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    } else if (user) {
      fetchBootcamps(user.id);
    }
  }, [user, authLoading, router, fetchBootcamps]);

  if (authLoading || (bcLoading && bootcamps.length === 0)) {
    return <div className="flex h-screen items-center justify-center bg-gray-900 text-white">Loading...</div>;
  }

  if (!user) return null;

  return (
    <div className="flex h-screen bg-gray-800 text-white overflow-hidden">
      {/* 1. Bootcamps Sidebar (Server List) */}
      <div className="w-16 bg-gray-900 flex flex-col items-center py-4 space-y-4 flex-shrink-0 z-20 overflow-y-auto hide-scrollbar">
        <Link href="/dashboard" className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center hover:rounded-xl transition-all hover:bg-blue-500 cursor-pointer text-white font-bold text-sm flex-shrink-0">
          HQ
        </Link>
        <div className="w-8 h-[2px] bg-gray-700 rounded-full flex-shrink-0" />

        {bootcamps.map((bc) => (
          <div
            key={bc.id}
            onClick={() => setActiveBootcamp(bc.id)}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer group relative flex-shrink-0 text-lg font-bold
              ${activeBootcamp?.id === bc.id ? 'bg-indigo-500 rounded-2xl' : 'bg-gray-700 hover:rounded-2xl hover:bg-indigo-500'}
            `}
            title={bc.name}
          >
            {bc.name.substring(0, 2).toUpperCase()}
          </div>
        ))}

        <div
          onClick={() => setIsCreateModalOpen(true)}
          className="w-12 h-12 bg-gray-800 text-green-500 rounded-full flex items-center justify-center hover:rounded-2xl transition-all hover:bg-green-500 hover:text-white cursor-pointer group relative flex-shrink-0"
        >
          <Plus size={24} />
        </div>
      </div>

      {/* 2. Channels Sidebar Component */}
      <ChannelsSidebar />

      {/* 3. Main Content Area */}
      <div className="flex-1 flex flex-col bg-gray-700 min-w-0">
        {activeBootcamp ? children : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <h2 className="text-2xl font-bold mb-4">Welcome to BootCamp Chat</h2>
            <p className="text-gray-400 mb-8 max-w-md">Create a new bootcamp or select one from the sidebar to start communicating with your trainers and trainees.</p>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded-lg flex items-center"
            >
              <Plus size={20} className="mr-2" />
              Create a Bootcamp
            </button>
          </div>
        )}
      </div>

      <CreateBootcampModal isOpen={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} />
    </div>
  );
}
