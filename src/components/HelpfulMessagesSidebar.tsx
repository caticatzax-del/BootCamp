'use client';

import { useState, useMemo } from 'react';
import { useMessageStore } from '@/store/messageStore';
import { ThumbsUp, Pin, X } from 'lucide-react';
import { format } from 'date-fns';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function HelpfulMessagesSidebar({ isOpen, onClose }: Props) {
  const { messages } = useMessageStore();
  const [tab, setTab] = useState<'helpful' | 'pinned'>('helpful');

  // Filter messages based on threshold (e.g., 3 votes) or is_pinned
  const helpfulMessages = useMemo(() => {
    if (!isOpen) return [];
    return messages.filter(m => (m.helpful_count || 0) >= 3);
  }, [messages, isOpen]);

  const pinnedMessages = useMemo(() => {
    if (!isOpen) return [];
    return messages.filter(m => m.is_pinned);
  }, [messages, isOpen]);

  if (!isOpen) return null;

  const displayMessages = tab === 'helpful' ? helpfulMessages : pinnedMessages;

  return (
    <div className="w-80 bg-gray-800 border-l border-gray-700 flex flex-col flex-shrink-0 z-20">
      <div className="h-12 flex items-center justify-between px-4 border-b border-gray-700">
        <h3 className="font-bold text-gray-100">Highlights</h3>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-100">
          <X size={20} />
        </button>
      </div>

      <div className="flex border-b border-gray-700">
        <button
          onClick={() => setTab('helpful')}
          className={`flex-1 py-3 text-sm font-semibold transition-colors ${tab === 'helpful' ? 'text-blue-400 border-b-2 border-blue-400' : 'text-gray-400 hover:text-gray-200'}`}
        >
          <div className="flex items-center justify-center">
            <ThumbsUp size={16} className="mr-2" />
            Helpful ({helpfulMessages.length})
          </div>
        </button>
        <button
          onClick={() => setTab('pinned')}
          className={`flex-1 py-3 text-sm font-semibold transition-colors ${tab === 'pinned' ? 'text-blue-400 border-b-2 border-blue-400' : 'text-gray-400 hover:text-gray-200'}`}
        >
          <div className="flex items-center justify-center">
            <Pin size={16} className="mr-2" />
            Pinned ({pinnedMessages.length})
          </div>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {displayMessages.length === 0 ? (
          <div className="text-center text-gray-400 mt-10 text-sm">
            No {tab} messages yet.
          </div>
        ) : (
          displayMessages.map((msg) => (
            <div key={msg.id} className="bg-gray-900 rounded p-3 border border-gray-700">
              <div className="flex items-center mb-2">
                <div className="w-6 h-6 rounded-full bg-indigo-500 mr-2 flex items-center justify-center font-bold text-white text-xs uppercase">
                  {msg.profiles?.email?.charAt(0) || '?'}
                </div>
                <div className="flex-1 min-w-0 flex items-baseline">
                  <span className="font-medium text-gray-200 text-sm mr-2 truncate">
                    {msg.profiles?.username || msg.profiles?.email?.split('@')[0]}
                  </span>
                  <span className="text-xs text-gray-500">
                    {format(new Date(msg.created_at), 'MMM d')}
                  </span>
                </div>
              </div>
              <div className="text-sm text-gray-300 break-words line-clamp-4">
                {msg.content}
              </div>
              {msg.helpful_count !== undefined && msg.helpful_count > 0 && tab === 'helpful' && (
                 <div className="mt-2 flex items-center">
                   <div className="flex items-center text-xs text-blue-400 font-bold">
                     <ThumbsUp size={12} className="mr-1" />
                     {msg.helpful_count} Votes
                   </div>
                 </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
