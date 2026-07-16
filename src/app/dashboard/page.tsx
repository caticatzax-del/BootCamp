'use client';

import ChatArea from '@/components/ChatArea';
import MembersList from '@/components/MembersList';

import { useState } from 'react';
import { Pin } from 'lucide-react';
import HelpfulMessagesSidebar from '@/components/HelpfulMessagesSidebar';

export default function DashboardPage() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="flex h-full w-full relative">
      <ChatArea />

      {/* Toggle button for Highlights */}
      <button
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="absolute top-3 right-[260px] p-1.5 text-gray-400 hover:text-gray-100 bg-gray-700 rounded z-10"
        title="View Highlights"
      >
        <Pin size={20} />
      </button>

      <HelpfulMessagesSidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      <MembersList />
    </div>
  );
}
