'use client';

import { useEffect, useState, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useChannelStore } from '@/store/channelStore';
import { useMessageStore, Message } from '@/store/messageStore';
import { useReactionStore } from '@/store/reactionStore';
import { supabase } from '@/lib/supabase';
import { Hash, Lock, Paperclip, Send, ThumbsUp, X, Smile, Pin, Trash2 } from 'lucide-react';
import { useAdminStore } from '@/store/adminStore';
import { useBootcampStore } from '@/store/bootcampStore';
import { format } from 'date-fns';

export default function ChatArea() {
  const { user } = useAuthStore();
  const { activeChannel } = useChannelStore();
  const { messages, fetchMessages, sendMessage, addMessage, updateMessage, deleteMessage, error, clearError } = useMessageStore();
  const { toggleHelpfulVote, toggleReaction } = useReactionStore();
  const { togglePinMessage, deleteUserMessage } = useAdminStore();
  const { members } = useBootcampStore();

  const [newMessage, setNewMessage] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [attachment, setAttachment] = useState<{url: string, type: string, name: string} | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentUserMember = members.find(m => m.user_id === user?.id);
  const canManageMessages = currentUserMember?.role === "trainer" || currentUserMember?.role === "admin" || currentUserMember?.role === "group_leader";

  useEffect(() => {
    if (activeChannel) {
      fetchMessages(activeChannel.id);

      // Subscribe to real-time changes
      const channel = supabase
        .channel(`room_${activeChannel.id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChannel.id}` }, async (payload) => {
          // Fetch the full message with profile info
          const { data } = await supabase
            .from('messages')
            .select('*, profiles(email, username), reactions(*), helpful_votes(*)')
            .eq('id', payload.new.id)
            .single();

          if (data) {
             const newMsg = { ...data, helpful_count: data.helpful_votes?.length || 0 };
             addMessage(newMsg as Message);
          }
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChannel.id}` }, async (payload) => {
           const { data } = await supabase
            .from('messages')
            .select('*, profiles(email, username), reactions(*), helpful_votes(*)')
            .eq('id', payload.new.id)
            .single();
          if (data) {
             const updatedMsg = { ...data, helpful_count: data.helpful_votes?.length || 0 };
             updateMessage(updatedMsg as Message);
          }
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChannel.id}` }, (payload) => {
          deleteMessage(payload.old.id);
        })
        .subscribe((status) => {
          // SUBSCRIBED is acked before the server actually starts matching rows,
          // and anything inserted between the fetch above and that moment is
          // never delivered. Re-fetch once to close the gap.
          if (status === 'SUBSCRIBED') fetchMessages(activeChannel.id);
        });

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [activeChannel, fetchMessages, addMessage, updateMessage, deleteMessage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!newMessage.trim() && !attachment) || !user || !activeChannel) return;

    const content = newMessage.trim();
    const fileUrl = attachment?.url;
    const fileType = attachment?.type;

    setNewMessage('');
    setAttachment(null);

    const sendError = await sendMessage(activeChannel.id, user.id, content, fileUrl, fileType);

    // Put the draft back rather than losing what they typed.
    if (sendError) {
      setNewMessage(content);
      if (attachment) setAttachment(attachment);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setIsUploading(true);
    const fileExt = file.name.split('.').pop();
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const filePath = `${user.id}/${fileName}`;

    try {
      // In a real app we'd have created a bucket named 'attachments'
      // This will fail locally if the bucket doesn't exist or RLS blocks it,
      // but the UI logic holds.
      const { error: uploadError } = await supabase.storage
        .from('attachments')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('attachments').getPublicUrl(filePath);

      setAttachment({
        url: data.publicUrl,
        type: file.type.startsWith('image/') ? 'image' : 'file',
        name: file.name
      });
    } catch (error) {
      console.error('Error uploading file:', error);
      alert('File upload failed. Check bucket permissions or existence.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (!activeChannel) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-700">
        <div className="text-gray-400 text-center">
          <Hash size={48} className="mx-auto mb-4 opacity-50" />
          <p>Select a channel or create a new one to start chatting.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#36393f]">
      {/* Top Header */}
      <div className="h-12 flex items-center justify-between px-4 border-b border-gray-600 bg-gray-700 text-gray-100 flex-shrink-0 z-10">
        <div className="flex items-center">
          {activeChannel.is_private ? (
            <Lock size={20} className="text-gray-400 mr-2" />
          ) : (
            <Hash size={24} className="text-gray-400 mr-2" />
          )}
          <h3 className="font-bold">{activeChannel.name}</h3>
        </div>
      </div>

      {/* Messages List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {messages.length === 0 ? (
          <div className="text-center text-gray-400 mt-10">
            <h1 className="text-3xl font-bold text-gray-200 mb-2">Welcome to #{activeChannel.name}!</h1>
            <p>This is the start of the #{activeChannel.name} channel.</p>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`flex group hover:bg-[#32353b] p-2 -mx-2 rounded transition-colors relative ${msg.is_pinned ? 'bg-[#3c3a2e]' : ''}`}>
              <div className="w-10 h-10 rounded-full bg-indigo-500 flex-shrink-0 mr-4 mt-1 flex items-center justify-center font-bold text-white uppercase">
                {msg.profiles?.email?.charAt(0) || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline">
                  <span className="font-medium text-gray-100 mr-2 truncate">
                    {msg.profiles?.username || msg.profiles?.email?.split('@')[0]}
                  </span>
                  <span className="text-xs text-gray-400">
                    {format(new Date(msg.created_at), 'MM/dd/yyyy h:mm a')}
                  </span>
                </div>

                {msg.content && (
                  <div className="text-gray-200 mt-1 whitespace-pre-wrap break-words">{msg.content}</div>
                )}

                {msg.file_url && (
                  <div className="mt-2 max-w-sm">
                    {msg.file_type === 'image' ? (
                      <img src={msg.file_url} alt="attachment" className="rounded max-h-64 object-contain bg-gray-800" />
                    ) : (
                      <a href={msg.file_url} target="_blank" rel="noopener noreferrer" className="flex items-center p-3 bg-gray-800 rounded border border-gray-700 hover:bg-gray-700 text-blue-400">
                        <Paperclip size={16} className="mr-2" />
                        <span className="truncate">Download Attachment</span>
                      </a>
                    )}
                  </div>
                )}

                {msg.helpful_count !== undefined && msg.helpful_count > 0 && (
                  <div className="mt-2 flex items-center">
                    <div className="flex items-center bg-gray-800 border border-gray-600 rounded px-2 py-0.5 text-xs text-gray-300">
                      <ThumbsUp size={12} className="mr-1 text-blue-400" />
                      <span className="font-bold text-blue-400">{msg.helpful_count}</span>
                    </div>
                  </div>
                )}

                {msg.reactions && msg.reactions.length > 0 && (
                  <div className="mt-2 flex items-center space-x-1">
                    {Object.entries(msg.reactions.reduce((acc: Record<string, number>, r: Record<string, unknown>) => {
                      const emoji = r.emoji as string;
                      acc[emoji] = (acc[emoji] || 0) + 1;
                      return acc;
                    }, {})).map(([emoji, count]) => {
                      return (
                        <button
                          key={emoji}
                          onClick={() => toggleReaction(msg.id, user!.id, emoji)}
                          className="flex items-center bg-gray-800 hover:bg-gray-700 border border-gray-600 rounded px-2 py-0.5 text-xs text-gray-300 transition-colors"
                        >
                          <span className="mr-1">{emoji}</span>
                          <span className="font-medium text-gray-400">{count as number}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="absolute right-4 top-2 hidden group-hover:flex items-center space-x-1 bg-gray-800 border border-gray-600 rounded shadow-sm z-10">
                <button
                  onClick={() => toggleReaction(msg.id, user!.id, '👍')}
                  className="p-1.5 text-gray-400 hover:text-gray-200 hover:bg-gray-700 rounded" title="React 👍"><Smile size={16} /></button>
                <button
                  onClick={() => toggleHelpfulVote(msg.id, user!.id)}
                  className="p-1.5 text-gray-400 hover:text-blue-400 hover:bg-gray-700 rounded" title="Mark as Helpful"><ThumbsUp size={16} /></button>
                {canManageMessages && (
                  <>
                    <button
                      onClick={() => togglePinMessage(msg.id, msg.is_pinned)}
                      className={`p-1.5 hover:bg-gray-700 rounded ${msg.is_pinned ? 'text-yellow-500' : 'text-gray-400 hover:text-gray-200'}`}
                      title={msg.is_pinned ? "Unpin Message" : "Pin Message"}
                    >
                      <Pin size={16} />
                    </button>
                    <button
                      onClick={() => deleteUserMessage(msg.id)}
                      className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-gray-700 rounded"
                      title="Delete Message"
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 bg-[#36393f] flex-shrink-0">
        {error && (
          <div className="mb-2 flex items-start justify-between bg-red-900/40 border border-red-700 rounded px-3 py-2 text-sm text-red-200">
            <span className="break-words min-w-0">{error}</span>
            <button
              onClick={clearError}
              className="ml-3 text-red-300 hover:text-red-100 flex-shrink-0"
              title="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {attachment && (
          <div className="mb-2 p-2 bg-gray-800 rounded flex items-center inline-flex border border-gray-600">
            <span className="text-sm text-gray-300 truncate max-w-[200px] mr-2">{attachment.name}</span>
            <button onClick={() => setAttachment(null)} className="text-gray-400 hover:text-red-400"><X size={16}/></button>
          </div>
        )}

        <form onSubmit={handleSendMessage} className="bg-gray-600 rounded-lg flex items-center px-4 py-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`mr-4 ${isUploading ? 'text-blue-400 animate-pulse' : 'text-gray-400 hover:text-gray-200'}`}
            disabled={isUploading}
          >
            <Paperclip size={20} />
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            className="hidden"
          />
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder={`Message #${activeChannel.name}`}
            className="flex-1 bg-transparent text-gray-100 focus:outline-none placeholder-gray-400"
          />
          <button type="submit" className="text-gray-400 hover:text-blue-400 ml-4">
            <Send size={20} />
          </button>
        </form>
      </div>
    </div>
  );
}
