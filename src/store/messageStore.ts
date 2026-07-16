import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

export interface Message {
  id: string;
  channel_id: string;
  user_id: string;
  content: string | null;
  file_url: string | null;
  file_type: string | null;
  is_pinned: boolean;
  created_at: string;
  profiles?: { email: string; username: string | null };
  reactions?: Record<string, unknown>[];
  helpful_votes?: Record<string, unknown>[];
  helpful_count?: number;
}

interface MessageState {
  messages: Message[];
  loading: boolean;

  fetchMessages: (channelId: string) => Promise<void>;
  sendMessage: (channelId: string, userId: string, content: string, fileUrl?: string, fileType?: string) => Promise<void>;
  addMessage: (message: Message) => void;
  updateMessage: (message: Message) => void;
  deleteMessage: (messageId: string) => void;
}

export const useMessageStore = create<MessageState>((set) => ({
  messages: [],
  loading: false,

  fetchMessages: async (channelId: string) => {
    set({ loading: true });

    const { data, error } = await supabase
      .from('messages')
      .select(`
        *,
        profiles(email, username),
        reactions(*),
        helpful_votes(*)
      `)
      .eq('channel_id', channelId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching messages:', error);
      set({ loading: false });
      return;
    }

    // Process helpful_count locally for prototype
    const processedData = data.map(msg => ({
      ...msg,
      helpful_count: msg.helpful_votes?.length || 0
    }));

    set({ messages: processedData, loading: false });
  },

  sendMessage: async (channelId, userId, content, fileUrl, fileType) => {
    const { error } = await supabase
      .from('messages')
      .insert([{
        channel_id: channelId,
        user_id: userId,
        content: content || null,
        file_url: fileUrl || null,
        file_type: fileType || null
      }]);

    if (error) {
      console.error('Error sending message:', error);
    }
  },

  addMessage: (message) => set((state) => {
    if (state.messages.find(m => m.id === message.id)) return state;
    return { messages: [...state.messages, message] };
  }),

  updateMessage: (message) => set((state) => ({
    messages: state.messages.map(m => m.id === message.id ? message : m)
  })),

  deleteMessage: (messageId) => set((state) => ({
    messages: state.messages.filter(m => m.id !== messageId)
  }))
}));
